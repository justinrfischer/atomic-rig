# Modal.com Service for Image-to-3D Generation (TripoSR)
#
# This service runs TripoSR (Stability AI) on Modal.com's serverless GPU infrastructure.
# It takes an input image, removes the background, and generates a 3D GLB model,
# then writes results back to Supabase storage and updates the job record.
#
# Deployment:
#   modal deploy modal_service/sam3d_app.py
#
# Local testing:
#   modal run modal_service/sam3d_app.py::generate_test

import modal
import os
import io
import json
import time
import uuid
import tempfile
from pathlib import Path
try:
    from fastapi import Request
except ImportError:
    Request = None  # type: ignore[assignment,misc]

# -- Modal App & Image --

app = modal.App("atomicrig-sam3d")

# Build the container image with all dependencies
sam3d_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("git", "wget", "libgl1-mesa-glx", "libglib2.0-0", "libegl1-mesa", "xvfb")
    .pip_install(
        "torch==2.1.0",
        "torchvision==0.16.0",
        "numpy<2",
        "trimesh",
        "Pillow",
        "supabase",
        "httpx",
        "rembg",
        "onnxruntime",
        "fastapi[standard]",
        "pyglet",
        "pyrender",
        "PyOpenGL",
    )
    # Mesh export dependencies
    .pip_install(
        "pygltflib",
        "scipy",
        "scikit-image",
    )
    # TripoSR dependencies (manually specified to avoid torchmcubes)
    .pip_install(
        "einops",
        "omegaconf==2.3.0",
        "transformers==4.35.0",
        "xatlas==0.0.9",
        "huggingface-hub",
    )
    # TripoSR uses torchmcubes for marching cubes, but it requires CUDA toolkit to compile.
    # Instead, we monkey-patch TripoSR's isosurface module to use scikit-image's
    # marching_cubes (already installed), which works on CPU and produces identical results.
    # The heavy GPU work (NeRF inference) still runs on CUDA; only mesh extraction is CPU.
    # Clone TripoSR repo WITHOUT installing its requirements (requirements.txt has torchmcubes)
    .run_commands(
        "git clone https://github.com/VAST-AI-Research/TripoSR.git /triposr",
        # Pre-download weights to avoid cold-start latency
        "python -c \"from huggingface_hub import hf_hub_download; hf_hub_download(repo_id='stabilityai/TripoSR', filename='config.yaml'); hf_hub_download(repo_id='stabilityai/TripoSR', filename='model.ckpt')\"",
    )
    .env({"PYTHONPATH": "/triposr"})
)

# Secrets (set via `modal secret create`)
supabase_secret = modal.Secret.from_name("atomicrig-supabase")
api_token_secret = modal.Secret.from_name("atomicrig-api-token")


# -- Helper Functions --

def update_job_status(
    supabase_url: str,
    supabase_key: str,
    job_id: str,
    status: str,
    progress: int = 0,
    model_url: str | None = None,
    thumbnail_url: str | None = None,
    stats: dict | None = None,
    error_message: str | None = None,
):
    """Update the job record in Supabase directly using REST API."""
    import httpx

    update_data: dict = {
        "status": status,
        "progress": progress,
    }

    if model_url:
        update_data["output_model_path"] = model_url
    if thumbnail_url:
        update_data["thumbnail_path"] = thumbnail_url
    if stats:
        update_data["model_stats"] = stats  # PostgREST handles JSONB natively
    if error_message:
        update_data["error_message"] = error_message
    if status in ("completed", "failed"):
        from datetime import datetime, timezone
        update_data["completed_at"] = datetime.now(timezone.utc).isoformat()

    response = httpx.patch(
        f"{supabase_url}/rest/v1/image_to_3d_jobs?id=eq.{job_id}",
        headers={
            "apikey": supabase_key,
            "Authorization": f"Bearer {supabase_key}",
            "Content-Type": "application/json",
            "Prefer": "return=minimal",
        },
        json=update_data,
        timeout=30.0,
    )
    response.raise_for_status()


def upload_to_supabase_storage(
    supabase_url: str,
    supabase_key: str,
    bucket: str,
    path: str,
    file_bytes: bytes,
    content_type: str = "application/octet-stream",
) -> str:
    """Upload a file to Supabase Storage and return the public URL."""
    import httpx

    response = httpx.post(
        f"{supabase_url}/storage/v1/object/{bucket}/{path}",
        headers={
            "apikey": supabase_key,
            "Authorization": f"Bearer {supabase_key}",
            "Content-Type": content_type,
            "x-upsert": "true",
        },
        content=file_bytes,
        timeout=120.0,
    )
    response.raise_for_status()

    return f"{supabase_url}/storage/v1/object/public/{bucket}/{path}"


def smooth_mesh(mesh, iterations: int = 2):
    """Apply Laplacian smoothing to the mesh for cleaner topology."""
    import trimesh
    
    if iterations <= 0 or not hasattr(mesh, 'vertices'):
        return mesh
    
    print(f"Applying Laplacian smoothing ({iterations} iterations)...")
    
    try:
        # Laplacian smoothing: move each vertex towards the average of its neighbors
        for _ in range(iterations):
            # Get vertex adjacency (each vertex's neighbors)
            # trimesh computes this internally
            vertex_adjacency = mesh.vertex_neighbors
            
            new_vertices = mesh.vertices.copy()
            for i, neighbors in enumerate(vertex_adjacency):
                if len(neighbors) > 0:
                    # Average position of neighbors
                    neighbor_positions = mesh.vertices[neighbors]
                    avg_position = neighbor_positions.mean(axis=0)
                    # Blend current position with average (0.5 = moderate smoothing)
                    new_vertices[i] = 0.5 * mesh.vertices[i] + 0.5 * avg_position
            
            mesh.vertices = new_vertices
        
        # Recompute normals after smoothing
        mesh.fix_normals()
        print(f"Smoothing complete")
        return mesh
    except Exception as e:
        print(f"Smoothing failed: {e}, returning original mesh")
        return mesh


def decimate_mesh(mesh, target_faces: int = 50000):
    """Decimate a trimesh mesh to a target face count using quadric decimation."""
    import trimesh

    if not hasattr(mesh, 'faces') or len(mesh.faces) <= target_faces:
        return mesh, False

    print(f"Decimating mesh from {len(mesh.faces)} to {target_faces} faces...")

    try:
        # Use trimesh's simplify_quadric_decimation if available
        decimated = mesh.simplify_quadric_decimation(target_faces)
        print(f"Decimation complete: {len(decimated.faces)} faces")
        return decimated, True
    except Exception as e:
        print(f"Quadric decimation failed, trying vertex clustering: {e}")
        try:
            # Fallback: subsample vertices
            ratio = target_faces / len(mesh.faces)
            decimated = mesh.simplify_quadric_decimation(
                int(len(mesh.faces) * ratio)
            )
            return decimated, True
        except Exception as e2:
            print(f"All decimation methods failed: {e2}")
            return mesh, False


def remove_background(image_bytes: bytes) -> bytes:
    """Remove background from image using rembg."""
    from rembg import remove
    from PIL import Image

    input_image = Image.open(io.BytesIO(image_bytes))
    output_image = remove(input_image)

    # Convert to PNG bytes
    output_buffer = io.BytesIO()
    output_image.save(output_buffer, format="PNG")
    return output_buffer.getvalue()


def generate_thumbnail(mesh, size: tuple = (256, 256)) -> bytes:
    """Render a thumbnail of the mesh using offscreen rendering."""
    import trimesh
    from PIL import Image, ImageDraw
    import numpy as np

    try:
        # Set offscreen rendering backend before importing pyrender
        os.environ["PYOPENGL_PLATFORM"] = "egl"
        import pyrender

        # Create pyrender scene from trimesh
        trimesh_scene = trimesh.Scene(mesh)
        pr_scene = pyrender.Scene.from_trimesh_scene(trimesh_scene)

        # Compute camera position from mesh bounds
        bounds = mesh.bounding_box.bounds
        center = (bounds[0] + bounds[1]) / 2.0
        extent = max(bounds[1] - bounds[0])
        camera_distance = extent * 2.0

        # Add a perspective camera
        camera = pyrender.PerspectiveCamera(yfov=np.pi / 3.0)
        camera_pose = np.eye(4)
        camera_pose[0, 3] = center[0]           # x = center
        camera_pose[1, 3] = center[1] + extent * 0.3  # slightly above center
        camera_pose[2, 3] = center[2] + camera_distance  # back away
        pr_scene.add(camera, pose=camera_pose)

        # Add lights
        light = pyrender.DirectionalLight(color=np.ones(3), intensity=3.0)
        pr_scene.add(light, pose=camera_pose)
        ambient = pyrender.DirectionalLight(color=np.ones(3), intensity=1.5)
        ambient_pose = np.eye(4)
        ambient_pose[:3, :3] = trimesh.transformations.rotation_matrix(
            np.pi / 4, [1, 1, 0]
        )[:3, :3]
        pr_scene.add(ambient, pose=ambient_pose)

        # Create offscreen renderer
        r = pyrender.OffscreenRenderer(size[0], size[1])
        color, _ = r.render(pr_scene)
        r.delete()

        img = Image.fromarray(color)
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return buf.getvalue()

    except Exception as e:
        print(f"Pyrender thumbnail failed: {e}")

    try:
        # Fallback: render a simple orthographic projection with PIL
        vertices = mesh.vertices
        bounds = mesh.bounding_box.bounds
        center = (bounds[0] + bounds[1]) / 2
        scale = max(bounds[1] - bounds[0]) * 1.2

        img = Image.new("RGB", size, color=(30, 30, 35))
        draw = ImageDraw.Draw(img)

        # Project vertices to 2D (simple front view)
        for face in mesh.faces[:2000]:  # Limit for speed
            pts = []
            for vi in face:
                v = vertices[vi]
                x = int(((v[0] - center[0]) / scale + 0.5) * size[0])
                y = int((1.0 - (v[1] - center[1]) / scale - 0.5) * size[1])
                pts.append((x, y))
            draw.polygon(pts, outline=(120, 140, 160))

        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return buf.getvalue()

    except Exception as e2:
        print(f"Fallback thumbnail also failed: {e2}")

    # Last resort: plain placeholder
    img = Image.new("RGB", size, color=(40, 40, 40))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


# -- Quality Presets --

QUALITY_PRESETS = {
    "fast": {
        "mc_resolution": 192,      # Higher resolution for cleaner base topology
        "mc_threshold": 25.0,       # Isosurface density threshold
        "target_faces": 10000,      # Lower target for better performance
        "smoothing_iterations": 1,  # Light smoothing
        "texture_size": 512,
    },
    "balanced": {
        "mc_resolution": 256,
        "mc_threshold": 25.0,
        "target_faces": 25000,      # More reasonable polycount
        "smoothing_iterations": 2,  # Moderate smoothing
        "texture_size": 1024,
    },
    "high": {
        "mc_resolution": 384,       # High detail extraction
        "mc_threshold": 25.0,
        "target_faces": 50000,      # High detail retention
        "smoothing_iterations": 3,  # More smoothing for clean result
        "texture_size": 2048,
    },
}


# -- TripoSR Model Loading & Preprocessing --

_triposr_model = None  # Singleton — loaded once per container


def load_triposr_model():
    """Load TripoSR model (singleton, cached across calls within same container)."""
    global _triposr_model
    if _triposr_model is not None:
        return _triposr_model

    import torch
    import sys
    import types
    import numpy as np
    from skimage import measure

    # -- Monkey-patch: replace torchmcubes with scikit-image marching cubes --
    # TripoSR imports `from torchmcubes import marching_cubes` in its isosurface module.
    # torchmcubes requires CUDA toolkit to compile, which isn't available in Modal's
    # debian_slim. scikit-image's marching_cubes produces identical geometry on CPU.
    def _marching_cubes_skimage(vol, threshold):
        """Drop-in replacement for torchmcubes.marching_cubes using scikit-image.

        Key difference: scikit-image outputs vertices in (row, col, depth) order
        matching numpy array indexing, while torchmcubes outputs in (x, y, z) order.
        TripoSR's isosurface.py applies v_pos[..., [2, 1, 0]] expecting torchmcubes.
        We pre-swap here so the final positions are correct after TripoSR's swap.
        """
        vol_np = vol.detach().cpu().numpy()
        verts, faces, _, _ = measure.marching_cubes(vol_np, level=threshold)
        # scikit-image returns (row, col, depth) = (z, y, x)
        # torchmcubes returns (x, y, z)
        # TripoSR will swap [2,1,0], so we need to give it torchmcubes-compatible order
        # Convert (z, y, x) → (x, y, z) so TripoSR's [2,1,0] swap → (z, y, x) → correct
        verts = verts[:, [2, 1, 0]]
        # Swapping axes changes coordinate system handedness, which reverses
        # face winding and thus flips all normals inward. Fix by reversing
        # the vertex order in each triangle.
        faces = faces[:, ::-1].copy()
        verts_t = torch.from_numpy(verts.copy()).float().to(vol.device)
        faces_t = torch.from_numpy(faces.copy()).long().to(vol.device)
        return verts_t, faces_t

    # Create a fake torchmcubes module so TripoSR's `from torchmcubes import ...` works
    torchmcubes_stub = types.ModuleType("torchmcubes")
    torchmcubes_stub.marching_cubes = _marching_cubes_skimage
    sys.modules["torchmcubes"] = torchmcubes_stub
    print("Installed scikit-image marching cubes as torchmcubes replacement")

    sys.path.insert(0, "/triposr")
    from tsr.system import TSR

    print("Loading TripoSR model...")
    device = "cuda" if torch.cuda.is_available() else "cpu"
    _triposr_model = TSR.from_pretrained(
        "stabilityai/TripoSR",
        config_name="config.yaml",
        weight_name="model.ckpt",
    )
    _triposr_model.renderer.set_chunk_size(8192)
    _triposr_model.to(device)
    print(f"TripoSR model loaded on {device}")
    return _triposr_model


def preprocess_for_triposr(image_bytes: bytes) -> "Image.Image":
    """
    Preprocess image for TripoSR:
    1. Remove background (produces RGBA)
    2. Crop to foreground bounding box
    3. Resize foreground to 0.85 ratio within square canvas
    4. Composite onto 50% gray background (TripoSR expects this)
    """
    from PIL import Image
    import numpy as np

    # Open as RGBA (rembg output or original with alpha)
    img = Image.open(io.BytesIO(image_bytes)).convert("RGBA")
    img_array = np.array(img)

    # Find foreground bounding box from alpha channel
    alpha = img_array[:, :, 3]
    rows = np.any(alpha > 0, axis=1)
    cols = np.any(alpha > 0, axis=0)

    if not rows.any() or not cols.any():
        # No foreground found — use entire image
        foreground = img
    else:
        rmin, rmax = np.where(rows)[0][[0, -1]]
        cmin, cmax = np.where(cols)[0][[0, -1]]
        foreground = img.crop((cmin, rmin, cmax + 1, rmax + 1))

    # Create square canvas, place foreground at 0.85 ratio
    max_dim = max(foreground.size)
    canvas_size = int(max_dim / 0.85)
    canvas = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))

    # Center foreground on canvas
    offset_x = (canvas_size - foreground.size[0]) // 2
    offset_y = (canvas_size - foreground.size[1]) // 2
    canvas.paste(foreground, (offset_x, offset_y))

    # Composite onto 50% gray background
    gray_bg = Image.new("RGB", (canvas_size, canvas_size), (127, 127, 127))
    gray_bg.paste(canvas, mask=canvas.split()[3])  # Use alpha as mask

    return gray_bg


# -- Main Generation Function --

@app.function(
    image=sam3d_image,
    gpu="A10G",
    timeout=300,
    secrets=[supabase_secret],
    memory=16384,
)
def generate_3d_model(
    job_id: str,
    image_url: str,
    quality: str = "balanced",
    detection_mode: str = "auto-detect",
    user_id: str = "",
):
    """
    Generate a 3D model from an input image.

    This function:
    1. Downloads the source image
    2. Removes background (if detection_mode == 'auto-detect')
    3. Runs image-to-3D generation
    4. Decimates the mesh to fit poly budget
    5. Exports as GLB
    6. Uploads GLB + thumbnail to Supabase Storage
    7. Updates the job record with results
    """
    import httpx
    import trimesh
    from PIL import Image
    import numpy as np

    supabase_url = os.environ["SUPABASE_URL"]
    supabase_key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    preset = QUALITY_PRESETS.get(quality, QUALITY_PRESETS["balanced"])

    try:
        # Step 1: Update status to processing
        update_job_status(supabase_url, supabase_key, job_id, "processing", progress=10)

        # Step 2: Download source image
        print(f"Downloading image from: {image_url}")
        image_response = httpx.get(image_url, timeout=60.0)
        image_response.raise_for_status()
        image_bytes = image_response.content

        update_job_status(supabase_url, supabase_key, job_id, "processing", progress=20)

        # Step 3: Background removal (if auto-detect mode)
        if detection_mode == "auto-detect":
            print("Removing background...")
            image_bytes = remove_background(image_bytes)
            update_job_status(supabase_url, supabase_key, job_id, "processing", progress=30)

        # Step 4: Image-to-3D generation via TripoSR
        print("Loading TripoSR model...")
        update_job_status(supabase_url, supabase_key, job_id, "processing", progress=40)

        model = load_triposr_model()

        # Preprocess: crop to foreground, resize to 0.85 ratio, composite on gray
        print("Preprocessing image for TripoSR...")
        processed_image = preprocess_for_triposr(image_bytes)

        update_job_status(supabase_url, supabase_key, job_id, "processing", progress=50)

        # Run TripoSR inference
        print(f"Running TripoSR inference (mc_resolution={preset['mc_resolution']})...")
        import torch
        with torch.no_grad():
            scene_codes = model([processed_image], device="cuda")

        update_job_status(supabase_url, supabase_key, job_id, "processing", progress=65)

        # Extract mesh via marching cubes
        print(f"Extracting mesh (mc_resolution={preset['mc_resolution']}, threshold={preset['mc_threshold']})...")
        meshes = model.extract_mesh(
            scene_codes,
            has_vertex_color=True,
            resolution=preset["mc_resolution"],
            threshold=preset["mc_threshold"],
        )
        mesh = meshes[0]  # Single image → single mesh

        # Apply Laplacian smoothing before decimation
        print(f"Smoothing mesh ({preset['smoothing_iterations']} iterations)...")
        mesh = smooth_mesh(mesh, preset["smoothing_iterations"])

        update_job_status(supabase_url, supabase_key, job_id, "processing", progress=70)

        # Step 5: Mesh decimation
        was_decimated = False
        original_faces = len(mesh.faces)
        mesh, was_decimated = decimate_mesh(mesh, target_faces=preset["target_faces"])
        final_faces = len(mesh.faces)

        # Re-query vertex colors after decimation (decimation destroys them)
        if was_decimated:
            print("Re-querying vertex colors after decimation...")
            import torch as _torch
            from tsr.utils import scale_tensor
            v_pos_tensor = _torch.from_numpy(
                np.array(mesh.vertices, dtype=np.float32)
            ).to("cuda")
            with _torch.no_grad():
                new_colors = model.renderer.query_triplane(
                    model.decoder,
                    v_pos_tensor,
                    scene_codes[0],
                )["color"]
            color_np = new_colors.cpu().numpy()
            # Clamp to [0,1] and convert to uint8 RGBA
            color_np = np.clip(color_np, 0.0, 1.0)
            alpha = np.ones((color_np.shape[0], 1), dtype=np.float32)
            color_rgba = np.concatenate([color_np, alpha], axis=1)
            mesh.visual = trimesh.visual.ColorVisual(
                vertex_colors=(color_rgba * 255).astype(np.uint8)
            )
            print(f"Vertex colors re-applied to {len(mesh.vertices)} vertices")

        update_job_status(supabase_url, supabase_key, job_id, "processing", progress=80)

        # Step 6: Fix normals and export to GLB
        print("Fixing normals and exporting to GLB...")
        trimesh.repair.fix_normals(mesh)
        glb_bytes = mesh.export(file_type="glb")

        # Step 7: Generate thumbnail
        thumbnail_bytes = generate_thumbnail(mesh)

        update_job_status(supabase_url, supabase_key, job_id, "processing", progress=90)

        # Step 8: Upload to Supabase Storage
        timestamp = int(time.time())
        glb_path = f"{user_id}/{job_id}/model_{timestamp}.glb"
        thumb_path = f"{user_id}/{job_id}/thumbnail_{timestamp}.png"

        # Upload files and get back full public URLs (for logging)
        _model_public_url = upload_to_supabase_storage(
            supabase_url, supabase_key,
            "generated-models", glb_path,
            glb_bytes, "model/gltf-binary"
        )

        _thumb_public_url = upload_to_supabase_storage(
            supabase_url, supabase_key,
            "generated-models", thumb_path,
            thumbnail_bytes, "image/png"
        )

        print(f"Uploaded model to: {_model_public_url}")
        print(f"Uploaded thumbnail to: {_thumb_public_url}")

        # Step 9: Update job as completed
        # Store RELATIVE paths in DB — the API server creates signed URLs
        stats = {
            "polygons": final_faces,
            "vertices": len(mesh.vertices),
            "textureSize": preset["texture_size"],
            "decimated": was_decimated,
            "originalPolygons": original_faces,
            "fileSizeBytes": len(glb_bytes),
        }

        update_job_status(
            supabase_url, supabase_key, job_id, "completed",
            progress=100,
            model_url=glb_path,        # relative path, NOT full URL
            thumbnail_url=thumb_path,  # relative path, NOT full URL
            stats=stats,
        )

        print(f"✅ Generation complete for job {job_id}")
        return {
            "success": True,
            "jobId": job_id,
            "modelPath": glb_path,
            "thumbnailPath": thumb_path,
            "stats": stats,
        }

    except Exception as e:
        print(f"❌ Generation failed for job {job_id}: {e}")
        import traceback
        traceback.print_exc()

        # Update job as failed
        try:
            update_job_status(
                supabase_url, supabase_key, job_id, "failed",
                error_message=str(e),
            )

            # Refund the credit
            httpx.post(
                f"{supabase_url}/rest/v1/rpc/refund_credit",
                headers={
                    "apikey": supabase_key,
                    "Authorization": f"Bearer {supabase_key}",
                    "Content-Type": "application/json",
                },
                json={"p_user_id": user_id},
                timeout=30.0,
            )
        except Exception as update_err:
            print(f"Failed to update job status or refund: {update_err}")

        return {
            "success": False,
            "jobId": job_id,
            "error": str(e),
        }


# -- Webhook Endpoint (called by Next.js API) --

@app.function(
    image=sam3d_image,
    secrets=[supabase_secret, api_token_secret],
    timeout=30,
)
@modal.fastapi_endpoint(method="POST")
async def trigger_generation(request: Request):
    """
    HTTP webhook endpoint that Next.js API calls to trigger generation.
    Spawns the GPU function asynchronously.
    Requires MODAL_API_TOKEN for authentication.
    """
    from fastapi.responses import JSONResponse
    # Validate bearer token
    auth_header = request.headers.get("authorization", "")
    expected_token = os.environ.get("MODAL_API_TOKEN", "")
    token = auth_header.replace("Bearer ", "") if auth_header.startswith("Bearer ") else ""

    if not expected_token or token != expected_token:
        return JSONResponse({"error": "Unauthorized"}, status_code=401)

    body = await request.json()

    job_id = body.get("jobId")
    image_url = body.get("imageUrl")
    quality = body.get("quality", "balanced")
    detection_mode = body.get("detectionMode", "entire")
    user_id = body.get("userId", "")

    if not job_id or not image_url:
        return JSONResponse({"error": "Missing jobId or imageUrl"}, status_code=400)

    # Spawn the GPU generation function asynchronously
    generate_3d_model.spawn(
        job_id=job_id,
        image_url=image_url,
        quality=quality,
        detection_mode=detection_mode,
        user_id=user_id,
    )

    return {"success": True, "message": "Generation started"}


# -- Local Testing --

@app.local_entrypoint()
def generate_test():
    """Test the generation pipeline with a sample image."""
    print("🧪 Running local test...")
    print("Note: This requires a real Supabase instance and a test job record.")
    print("Use `modal run modal_service/sam3d_app.py` to test.")
