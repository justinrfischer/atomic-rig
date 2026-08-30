# Modal.com Service for Image-to-3D Generation (TRELLIS.2)
#
# Replaces TripoSR with Microsoft's TRELLIS.2-4B model.
# Key improvements over the previous TripoSR implementation:
#   - O-Voxel representation instead of marching cubes — no more triangle soup
#   - Full PBR materials (base color, roughness, metallic, opacity/transparency)
#   - CUDA-accelerated CuMesh simplification (replaces trimesh Laplacian smoothing)
#   - Native GLB export with proper UV-mapped PBR textures
#
# TRELLIS.2 requires CUDA 12.4 and several compiled extensions that cannot be
# pip-installed. We bake them into the Modal image by running setup.sh at
# build time inside the container.
#
# GPU requirement: A100-40GB or L40S (24GB minimum — A10G is borderline).
#
# Deployment:
#   modal deploy services/trellis-modal/trellis_app.py
#
# Local testing:
#   modal run services/trellis-modal/trellis_app.py::generate_test

import modal
import os
import io
import time
import uuid
try:
    from fastapi import Request
except ImportError:
    Request = None  # type: ignore[assignment,misc]

# ---------------------------------------------------------------------------
# Modal App & Image
# ---------------------------------------------------------------------------

app = modal.App("atomicrig-trellis2")


# ---------------------------------------------------------------------------
# Build helpers (must be defined before the image, since run_function takes
# a top-level callable reference for cache-key hashing purposes)
# ---------------------------------------------------------------------------

def _build_cumesh():
    """Build cumesh inside the image using run_function (1-hour timeout).

    CuMesh has two heavy submodules (CuBVH + Eigen) and its CUDA kernels take
    ~20-25 min to compile.  run_commands has a shorter effective timeout in
    Modal build containers; run_function allows up to 3600 s.
    """
    import subprocess
    subprocess.run(
        ["bash", "setup.sh", "--cumesh"],
        cwd="/trellis2",
        check=True,
        text=True,
    )


def _download_weights():
    """Pre-download all weights needed by TRELLIS.2 into the image.

    Must be a run_function (not run_commands) so Modal can inject the
    'AtomicRigDinoV3' secret and expose HF_TOKEN as an environment variable.

    Models downloaded here:
      1. microsoft/TRELLIS.2-4B          — main pipeline weights (public)
      2. facebook/dinov3-vitl16-pretrain-lvd1689m — vision encoder (GATED)
         Accept terms at: https://huggingface.co/facebook/dinov3-vitl16-pretrain-lvd1689m
      3. ZhengPeng7/BiRefNet             — background segmentation (public)

    Also patches /trellis2-weights/pipeline.json to replace briaai/RMBG-2.0
    (gated model requiring manual owner approval — cannot be unlocked) with
    ZhengPeng7/BiRefNet (the public default for BiRefNet). TRELLIS.2's
    Trellis2ImageTo3DPipeline.from_pretrained() eagerly instantiates the rembg
    model via trust_remote_code=True, which bypasses TRANSFORMERS_OFFLINE and
    hits HF Hub even when weights are baked — so we replace it at build time.
    """
    import os
    import json
    from huggingface_hub import snapshot_download

    token = os.environ.get("HF_TOKEN")
    if not token:
        raise RuntimeError(
            "HF_TOKEN not set. Create a Modal secret named 'AtomicRigDinoV3' "
            "with key HF_TOKEN set to your HuggingFace Read token. You also need "
            "to accept the gated model terms at: "
            "https://huggingface.co/facebook/dinov3-vitl16-pretrain-lvd1689m"
        )

    print("Downloading microsoft/TRELLIS.2-4B weights...")
    snapshot_download(
        "microsoft/TRELLIS.2-4B",
        local_dir="/trellis2-weights",
        token=token,
    )

    # Patch pipeline.json: replace briaai/RMBG-2.0 (gated, manual owner approval
    # required — not unlockable via HF account settings) with ZhengPeng7/BiRefNet
    # (the public default). Both use the same BiRefNet class and interface.
    # Use a raw string replace so we catch the model ID regardless of JSON key name.
    pipeline_json = "/trellis2-weights/pipeline.json"
    with open(pipeline_json) as f:
        raw = f.read()
    if "briaai/RMBG-2.0" in raw:
        patched = raw.replace("briaai/RMBG-2.0", "ZhengPeng7/BiRefNet")
        with open(pipeline_json, "w") as f:
            f.write(patched)
        print("Patched pipeline.json: briaai/RMBG-2.0 → ZhengPeng7/BiRefNet")
    else:
        print(f"pipeline.json rembg config: {json.loads(raw).get('rembg_model')}")

    print("Downloading facebook/dinov3-vitl16-pretrain-lvd1689m (gated)...")
    # Downloaded to the default HF cache so from_pretrained() finds it automatically.
    snapshot_download(
        "facebook/dinov3-vitl16-pretrain-lvd1689m",
        token=token,
    )

    print("Downloading ZhengPeng7/BiRefNet (public, used by TRELLIS.2 rembg)...")
    # Pre-bake into HF cache so from_pretrained() loads it offline (no hub call).
    snapshot_download(
        "ZhengPeng7/BiRefNet",
        token=token,
    )

    # TRELLIS.2's pipeline.json references sub-models by HF repo ID
    # (e.g. "microsoft/TRELLIS-image-large") for their config JSON files.
    # base.py calls hf_hub_download(repo_id, "ckpts/xxx.json") which hits the
    # Hub at runtime — blocked by HF_HUB_OFFLINE=1. Pre-download the base
    # TRELLIS model so those config files are in the HF cache.
    print("Downloading microsoft/TRELLIS-image-large (base model configs for TRELLIS.2)...")
    snapshot_download(
        "microsoft/TRELLIS-image-large",
        token=token,
    )

    print("All weights downloaded.")


# TRELLIS.2 has complex compiled CUDA dependencies that need setup.sh.
# Strategy: start from an nvidia/cuda base (gives us CUDA toolkit + nvcc),
# install conda, clone TRELLIS.2, run setup.sh to compile all extensions,
# then pre-download model weights to the image layer so cold starts are fast.
trellis2_image = (
    modal.Image.from_registry(
        "nvidia/cuda:12.4.1-devel-ubuntu22.04",
        add_python="3.10",
    )
    # System deps
    .apt_install(
        "git", "wget", "curl", "libgl1-mesa-glx", "libglib2.0-0",
        "libegl1-mesa", "libgomp1", "build-essential",
        # OpenEXR support (required by TRELLIS.2 for HDRI env maps)
        "libopenexr-dev", "openexr",
    )
    # Install miniforge (conda with conda-forge default channel, no ToS restrictions)
    # Prefer miniforge over miniconda: conda-forge has no Anaconda ToS/licensing
    # constraints that trigger interactive prompts in headless build containers.
    .run_commands(
        "wget -q https://github.com/conda-forge/miniforge/releases/latest/download/Miniforge3-Linux-x86_64.sh -O /tmp/miniforge.sh",
        "bash /tmp/miniforge.sh -b -p /opt/conda",
        "rm /tmp/miniforge.sh",
        # Pre-create the trellis2 env with Python 3.10 explicitly.
        # TRELLIS.2's CUDA extensions (o_voxel, cumesh, etc.) don't reliably
        # compile against Python 3.13 (miniforge's current default).
        "/opt/conda/bin/conda create -n trellis2 python=3.10 -y",
    )
    .env({
        "CONDA_DEFAULT_ENV": "trellis2",
        # Required by TRELLIS.2 for OpenEXR
        "OPENCV_IO_ENABLE_OPENEXR": "1",
        # Reduces GPU memory fragmentation during inference
        "PYTORCH_CUDA_ALLOC_CONF": "expandable_segments:True",
        # Use native spconv algo (faster for single-inference, no benchmarking overhead)
        "SPCONV_ALGO": "native",
        # Use flash-attn backend (A100/H100 support it; for L4/T4 switch to xformers)
        # NOTE: Overridden to xformers at runtime in load_trellis_pipeline() to avoid
        # the CXX ABI mismatch crash (flash_attn_2_cuda.so: undefined symbol).
        "ATTN_BACKEND": "flash-attn",
        "PYTHONPATH": "/trellis2",
        # Must be set at build time so CUDA extension compilation knows which GPU
        # architectures to target. Modal image builders have no physical GPU, so
        # PyTorch can't auto-detect. Target A100 (sm_80) only at build time;
        # A10G (sm_86) and H100 (sm_90) are backward compatible with sm_80 code.
        "TORCH_CUDA_ARCH_LIST": "8.0",
        # Ensure the trellis2 conda env's Python 3.10 is found before system Python
        "PATH": "/opt/conda/envs/trellis2/bin:/opt/conda/bin:$PATH",
    })
    # Clone TRELLIS.2 repo
    .run_commands(
        "git clone https://github.com/microsoft/TRELLIS.2 /trellis2",
    )
    # Run TRELLIS.2's setup.sh to compile all extensions.
    # Split into separate run_commands so Modal caches each layer independently.
    # If cumesh or o_voxel time out, the next retry picks up from the last
    # successful cached step rather than rebuilding from scratch.
    #
    # Modal image builders are CPU-only. TRELLIS.2's setup.sh calls nvidia-smi
    # to verify GPU presence. We stub it so nvcc can proceed — nvcc compilation
    # does NOT need a physical GPU; the real GPU is present at inference runtime.
    .run_commands(
        "printf '#!/bin/bash\\nexit 0\\n' > /usr/local/bin/nvidia-smi && chmod +x /usr/local/bin/nvidia-smi",
        # Pin torch to 2.6 before setup.sh --basic runs.
        # torch 2.6 + CUDA 12.4 is the sweet spot for TRELLIS.2 + xformers.
        "/opt/conda/envs/trellis2/bin/pip install 'torch==2.6.0+cu124' torchvision==0.21.0 --extra-index-url https://download.pytorch.org/whl/cu124",
        # --basic: installs remaining TRELLIS.2 Python deps (torch already pinned above).
        # No --new-env: conda env already pre-created with Python 3.10 above.
        "cd /trellis2 && bash setup.sh --basic",
        # Force-pin torch again after --basic in case any dep tried to upgrade it.
        "/opt/conda/envs/trellis2/bin/pip install 'torch==2.6.0+cu124' torchvision==0.21.0 --extra-index-url https://download.pytorch.org/whl/cu124 --force-reinstall",
    )
    # flash-attn: install here to preserve layer-cache ordering for the
    # cumesh/o_voxel CUDA builds that follow. It is UNINSTALLED in the pip step
    # below after xformers is installed — kornia imports flash_attn unconditionally
    # in lightglue.py and the pre-built wheel has a CXX ABI mismatch with torch 2.6.
    .run_commands(
        "/opt/conda/envs/trellis2/bin/pip install "
        "https://github.com/Dao-AILab/flash-attention/releases/download/v2.8.3/"
        "flash_attn-2.8.3%2Bcu12torch2.6cxx11abiTRUE-cp310-cp310-linux_x86_64.whl",
    )
    # nvdiffrast + nvdiffrec: differentiable rasterization + PBR renderer (~3 min).
    .run_commands(
        "cd /trellis2 && bash setup.sh --nvdiffrast --nvdiffrec",
    )
    # cumesh: CUDA mesh utilities — slowest step due to CuBVH + Eigen submodules
    # (~20-25 min to compile). Use run_function with extended timeout instead of
    # run_commands to avoid Modal's build container step timeout.
    .run_function(_build_cumesh, timeout=3600)
    # o_voxel: O-Voxel CUDA kernels — core TRELLIS.2 representation.
    # The o-voxel directory uses Eigen (header-only C++ math library) which lives
    # in a git submodule (o-voxel/third_party/eigen) that is NOT initialized by a
    # plain `git clone` (without --recursive).  Install libeigen3-dev from apt and
    # copy the headers to the expected submodule path so setup.py finds them.
    .run_commands(
        "apt-get install -y libeigen3-dev",
        "mkdir -p /trellis2/o-voxel/third_party/eigen",
        "cp -a /usr/include/eigen3/. /trellis2/o-voxel/third_party/eigen/",
        "cd /trellis2 && bash setup.sh --o-voxel",
    )
    # flexgemm: fast GEMM + sparse convolution kernels.
    # (also installed as a dependency of o-voxel above, but re-running is idempotent)
    .run_commands(
        "cd /trellis2 && bash setup.sh --flexgemm",
    )
    # Additional pip packages needed for our Modal service.
    # xformers is included here (not at the flash-attn position above) so the
    # expensive cumesh/o_voxel CUDA build layers stay cached when only attention
    # backend changes.
    #
    # flash-attn is UNINSTALLED here after xformers is in place. It must be
    # removed because kornia (imported by BiRefNet via transformers trust_remote_code)
    # unconditionally imports flash_attn in lightglue.py regardless of ATTN_BACKEND.
    # The pre-built flash_attn wheel has a CXX ABI mismatch with torch 2.6 so that
    # import crashes the process. Removing flash_attn breaks the import chain cleanly;
    # xformers handles all attention operations instead.
    .run_commands(
        "/opt/conda/envs/trellis2/bin/pip install "
        "supabase httpx rembg onnxruntime fastapi[standard] pillow "
        "opencv-python-headless pyrender PyOpenGL "
        "'xformers==0.0.29.post3' --extra-index-url https://download.pytorch.org/whl/cu124 && "
        "/opt/conda/envs/trellis2/bin/pip uninstall flash-attn -y",
    )
    # Pre-download u2net background-removal model into the image layer so it is
    # available on cold starts without a 176MB runtime download.
    # rembg >= 2.0.x changed its default to briaai/RMBG-2.0 (gated HF model),
    # so we explicitly use u2net everywhere.
    .run_commands(
        "/opt/conda/envs/trellis2/bin/python -c \""
        "from rembg import new_session; new_session('u2net'); print('u2net ready')"
        "\""
    )
    # Pre-download TRELLIS.2-4B weights into the image layer.
    # Uses run_function so the 'huggingface' Modal secret (HF_TOKEN) is
    # available — required because dinov3-vitl16-pretrain-lvd1689m is gated.
    # Steps to set this up:
    #   1. Accept the model terms: https://huggingface.co/facebook/dinov3-vitl16-pretrain-lvd1689m
    #   2. Create a HF Read token: https://huggingface.co/settings/tokens
    #   3. modal secret create huggingface HF_TOKEN=hf_xxx...
    # Cache-bust: bump this string when _download_weights changes to force rebuild.
    .run_commands("echo 'weights-v4-trellis-base'")
    .run_function(
        _download_weights,
        secrets=[modal.Secret.from_name("AtomicRigDinoV3")],
    )
)

# Secrets
supabase_secret = modal.Secret.from_name("atomicrig-supabase")
api_token_secret = modal.Secret.from_name("atomicrig-api-token")
# HuggingFace token — needed at runtime because transformers tries to validate
# gated models (e.g. dinov3-vitl16-pretrain-lvd1689m) against the Hub even
# when loading from a local /trellis2-weights path.
hf_secret = modal.Secret.from_name("AtomicRigDinoV3")


# ---------------------------------------------------------------------------
# Supabase Helpers (unchanged from TripoSR implementation)
# ---------------------------------------------------------------------------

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

    update_data: dict = {"status": status, "progress": progress}

    if model_url:
        update_data["output_model_path"] = model_url
    if thumbnail_url:
        update_data["thumbnail_path"] = thumbnail_url
    if stats:
        update_data["model_stats"] = stats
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


# ---------------------------------------------------------------------------
# Background Removal (unchanged)
# ---------------------------------------------------------------------------

def remove_background(image_bytes: bytes) -> bytes:
    """Remove background from image using rembg with the u2net model.

    Explicitly use u2net rather than the default model — rembg >= 2.0.x changed
    the default to briaai/RMBG-2.0 which is a gated HuggingFace model requiring
    manual approval from the model owner. u2net is fully open and downloaded
    from GitHub releases (no HF Hub auth required).
    """
    from rembg import remove, new_session
    from PIL import Image

    session = new_session("u2net")
    input_image = Image.open(io.BytesIO(image_bytes))
    output_image = remove(input_image, session=session)
    output_buffer = io.BytesIO()
    output_image.save(output_buffer, format="PNG")
    return output_buffer.getvalue()


# ---------------------------------------------------------------------------
# Thumbnail Generation (unchanged — pyrender approach works fine on GLB output)
# ---------------------------------------------------------------------------

def generate_thumbnail(glb_bytes: bytes, size: tuple = (256, 256)) -> bytes:
    """Render a thumbnail from GLB bytes using trimesh + pyrender."""
    import trimesh
    import numpy as np
    from PIL import Image, ImageDraw

    try:
        # Load the GLB back into trimesh for rendering
        scene = trimesh.load(io.BytesIO(glb_bytes), file_type="glb")

        # If it's a scene (multiple meshes), merge into one for thumbnail
        if isinstance(scene, trimesh.Scene):
            mesh = trimesh.util.concatenate(
                [g for g in scene.geometry.values() if isinstance(g, trimesh.Trimesh)]
            )
        else:
            mesh = scene

        os.environ["PYOPENGL_PLATFORM"] = "egl"
        import pyrender

        trimesh_scene = trimesh.Scene(mesh)
        pr_scene = pyrender.Scene.from_trimesh_scene(trimesh_scene)

        bounds = mesh.bounding_box.bounds
        center = (bounds[0] + bounds[1]) / 2.0
        extent = max(bounds[1] - bounds[0])
        camera_distance = extent * 2.0

        camera = pyrender.PerspectiveCamera(yfov=np.pi / 3.0)
        camera_pose = np.eye(4)
        camera_pose[0, 3] = center[0]
        camera_pose[1, 3] = center[1] + extent * 0.3
        camera_pose[2, 3] = center[2] + camera_distance
        pr_scene.add(camera, pose=camera_pose)

        light = pyrender.DirectionalLight(color=np.ones(3), intensity=3.0)
        pr_scene.add(light, pose=camera_pose)

        r = pyrender.OffscreenRenderer(size[0], size[1])
        color, _ = r.render(pr_scene)
        r.delete()

        img = Image.fromarray(color)
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return buf.getvalue()

    except Exception as e:
        print(f"Thumbnail generation failed: {e}")

    # Fallback: plain placeholder
    img = Image.new("RGB", size, color=(40, 40, 40))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Quality Presets
#
# TRELLIS.2's resolution parameter controls the O-Voxel grid resolution.
# Unlike TripoSR's marching cubes resolution, higher values here give
# genuinely better sharp-edge detail — not just smoother noise.
#
# simplify_target: passed to mesh.simplify() — CUDA CuMesh decimation.
#   Set to None to skip simplification (keep full detail).
#   16_777_216 is the nvdiffrast hard limit; stay well below it for GLB bits.
#
# sampler_steps: diffusion steps for the flow-matching transformer.
#   More steps = higher quality, slower generation.
# ---------------------------------------------------------------------------

QUALITY_PRESETS = {
    # pipeline_type controls the O-Voxel grid resolution inside TRELLIS.2:
    #   "512"           → 512 resolution  (fastest)
    #   "1024_cascade"  → 1024 resolution via cascaded generation (recommended)
    #   "1536_cascade"  → 1536 resolution (best quality, slower)
    # decimation_target: face count handed to o_voxel.postprocess.to_glb().
    # texture_size: UV-baked PBR texture resolution.
    "fast": {
        "pipeline_type": "512",
        "sampler_steps": 12,
        "decimation_target": 100000,
        "texture_size": 512,
    },
    "balanced": {
        "pipeline_type": "1024_cascade",
        "sampler_steps": 12,
        "decimation_target": 300000,
        "texture_size": 1024,
    },
    "high": {
        "pipeline_type": "1024_cascade",
        "sampler_steps": 20,
        "decimation_target": 500000,
        "texture_size": 2048,
    },
}


# ---------------------------------------------------------------------------
# Model Loading — TRELLIS.2 Pipeline (singleton per container)
# ---------------------------------------------------------------------------

_trellis_pipeline = None


def load_trellis_pipeline():
    """Load TRELLIS.2 pipeline once per container. Weights baked into image."""
    global _trellis_pipeline
    if _trellis_pipeline is not None:
        return _trellis_pipeline

    import torch
    import sys
    sys.path.insert(0, "/trellis2")

    # Weights are baked into the image at /trellis2-weights — no hub calls needed.
    # Set offline mode so transformers/huggingface_hub never attempts to reach the
    # HuggingFace API at runtime (which would 401 on gated models without this).
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"

    # Switch attention backend to xformers BEFORE importing trellis2 — modules
    # read ATTN_BACKEND at import time. flash-attn's pre-built wheel has a CXX ABI
    # mismatch with the installed torch, causing:
    #   flash_attn_2_cuda.so: undefined symbol: _ZN3c105Error...
    # xformers (also installed in the image) has no such issue.
    os.environ["ATTN_BACKEND"] = "xformers"

    from trellis2.pipelines import Trellis2ImageTo3DPipeline

    # Runtime safety patch: ensure briaai/RMBG-2.0 (gated, manual approval required)
    # is not referenced in pipeline.json. Build-time patch in _download_weights should
    # have already done this, but patch here defensively in case of cache reuse.
    import json as _json
    _pipeline_json = "/trellis2-weights/pipeline.json"
    with open(_pipeline_json) as _f:
        _raw = _f.read()
    if "briaai/RMBG-2.0" in _raw:
        print("Runtime patch: replacing briaai/RMBG-2.0 with ZhengPeng7/BiRefNet in pipeline.json")
        with open(_pipeline_json, "w") as _f:
            _f.write(_raw.replace("briaai/RMBG-2.0", "ZhengPeng7/BiRefNet"))

    print("Loading TRELLIS.2-4B pipeline from baked weights...")
    _trellis_pipeline = Trellis2ImageTo3DPipeline.from_pretrained("/trellis2-weights")
    _trellis_pipeline.cuda()

    print("TRELLIS.2 pipeline loaded.")
    return _trellis_pipeline


# ---------------------------------------------------------------------------
# Image Preprocessing
#
# TRELLIS.2 is more forgiving than TripoSR about input preprocessing —
# it handles RGBA directly without needing a gray background composite.
# We still crop to the foreground bounding box for best results.
# ---------------------------------------------------------------------------

def preprocess_for_trellis(image_bytes: bytes) -> "Image.Image":
    """
    Preprocess image for TRELLIS.2:
    1. Ensure RGBA (background removed upstream)
    2. Crop to foreground bounding box with 5% padding
    3. Return as PIL Image (TRELLIS.2 accepts PIL directly)

    Unlike TripoSR, TRELLIS.2 does NOT need a gray background composite.
    It reads the alpha channel directly for foreground masking.
    """
    from PIL import Image
    import numpy as np

    img = Image.open(io.BytesIO(image_bytes)).convert("RGBA")
    img_array = np.array(img)
    alpha = img_array[:, :, 3]

    rows = np.any(alpha > 10, axis=1)
    cols = np.any(alpha > 10, axis=0)

    if not rows.any() or not cols.any():
        # No foreground — return as-is, let TRELLIS handle it
        return img

    rmin, rmax = np.where(rows)[0][[0, -1]]
    cmin, cmax = np.where(cols)[0][[0, -1]]

    # Add 5% padding around the bounding box
    h, w = img_array.shape[:2]
    pad_y = max(int((rmax - rmin) * 0.05), 4)
    pad_x = max(int((cmax - cmin) * 0.05), 4)

    rmin = max(0, rmin - pad_y)
    rmax = min(h - 1, rmax + pad_y)
    cmin = max(0, cmin - pad_x)
    cmax = min(w - 1, cmax + pad_x)

    cropped = img.crop((cmin, rmin, cmax + 1, rmax + 1))
    return cropped


# ---------------------------------------------------------------------------
# Main Generation Function
# ---------------------------------------------------------------------------

@app.function(
    image=trellis2_image,
    # A100-40GB is the recommended minimum for reliable production use.
    # TRELLIS.2 requires 24GB; A10G (24GB) is borderline — use A100 for headroom.
    # L40S (48GB) is an excellent cost/performance alternative to A100-80GB.
    gpu="A100-40GB",
    timeout=300,
    secrets=[supabase_secret, hf_secret],
    memory=32768,
)
def generate_3d_model(
    job_id: str,
    image_url: str,
    quality: str = "balanced",
    detection_mode: str = "auto-detect",
    user_id: str = "",
):
    """
    Generate a 3D model from an input image using TRELLIS.2.

    Pipeline:
    1. Download source image
    2. Remove background (if auto-detect)
    3. Preprocess image (crop to foreground)
    4. Run TRELLIS.2 inference → O-Voxel → Mesh + PBR textures
    5. Simplify mesh via CuMesh (CUDA-accelerated, far better than trimesh)
    6. Export as GLB with PBR materials embedded
    7. Upload GLB + thumbnail to Supabase Storage
    8. Update job record
    """
    import httpx
    import torch
    from PIL import Image

    supabase_url = os.environ["SUPABASE_URL"]
    supabase_key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    preset = QUALITY_PRESETS.get(quality, QUALITY_PRESETS["balanced"])

    try:
        # -- Step 1: Mark as processing --
        update_job_status(supabase_url, supabase_key, job_id, "processing", progress=10)

        # -- Step 2: Download source image --
        print(f"Downloading image: {image_url}")
        image_response = httpx.get(image_url, timeout=60.0)
        image_response.raise_for_status()
        image_bytes = image_response.content
        update_job_status(supabase_url, supabase_key, job_id, "processing", progress=20)

        # -- Step 3: Background removal --
        if detection_mode == "auto-detect":
            print("Removing background...")
            image_bytes = remove_background(image_bytes)
        update_job_status(supabase_url, supabase_key, job_id, "processing", progress=30)

        # -- Step 4: Preprocess --
        print("Preprocessing image...")
        processed_image = preprocess_for_trellis(image_bytes)

        # -- Step 5: Load pipeline --
        print("Loading TRELLIS.2 pipeline...")
        update_job_status(supabase_url, supabase_key, job_id, "processing", progress=40)
        pipeline = load_trellis_pipeline()

        # -- Step 6: Run TRELLIS.2 inference --
        # pipeline.run() returns List[MeshWithVoxel] (mesh + voxelised PBR attrs).
        # return_latent=True also returns (shape_slat, tex_slat, res) so we can
        # pass `res` (grid resolution) to o_voxel.postprocess.to_glb() later.
        #
        # Sampler parameter names (confirmed against app.py demo):
        #   steps            – flow-matching diffusion steps
        #   guidance_strength – CFG scale (higher = more faithful to input)
        #   guidance_rescale  – CFG rescale coefficient
        #   rescale_t         – time-step rescale factor
        print(f"Running TRELLIS.2 inference (pipeline_type={preset['pipeline_type']}, steps={preset['sampler_steps']})...")
        update_job_status(supabase_url, supabase_key, job_id, "processing", progress=50)

        outputs, latents = pipeline.run(
            processed_image,
            preprocess_image=False,  # We already preprocessed above
            pipeline_type=preset["pipeline_type"],
            # Sparse structure (coarse shape) sampler
            sparse_structure_sampler_params={
                "steps": preset["sampler_steps"],
                "guidance_strength": 7.5,
                "guidance_rescale": 0.7,
                "rescale_t": 5.0,
            },
            # Shape SLAT (fine geometry) sampler
            shape_slat_sampler_params={
                "steps": preset["sampler_steps"],
                "guidance_strength": 7.5,
                "guidance_rescale": 0.5,
                "rescale_t": 3.0,
            },
            # Texture SLAT (PBR materials) sampler
            tex_slat_sampler_params={
                "steps": preset["sampler_steps"],
                "guidance_strength": 1.0,
                "guidance_rescale": 0.0,
                "rescale_t": 3.0,
            },
            return_latent=True,
        )

        mesh = outputs[0]          # MeshWithVoxel
        _, _, res = latents        # resolution used (512 / 1024 / 1536)
        original_faces = mesh.faces.shape[0]
        update_job_status(supabase_url, supabase_key, job_id, "processing", progress=70)

        # -- Step 7 + 8: Mesh clean-up, UV-unwrap, PBR texture bake → GLB --
        # o_voxel.postprocess.to_glb() does everything in one call:
        #   • CuMesh simplification + hole-filling + optional remesh
        #   • UV parameterisation (cumesh.uv_unwrap)
        #   • nvdiffrast-based PBR texture baking from the voxel attribute volume
        #   • Coordinate swizzle (Y↑→Z↑) for GLB compatibility
        #   • Returns a trimesh.Trimesh with embedded PBR material
        import o_voxel
        print(f"Baking PBR textures and exporting GLB (decimation={preset['decimation_target']}, tex={preset['texture_size']})...")
        textured_mesh = o_voxel.postprocess.to_glb(
            vertices=mesh.vertices,
            faces=mesh.faces,
            attr_volume=mesh.attrs,
            coords=mesh.coords,
            attr_layout=mesh.layout,
            aabb=[[-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]],
            grid_size=res,
            decimation_target=preset["decimation_target"],
            texture_size=preset["texture_size"],
            remesh=True,
            remesh_band=1,
            remesh_project=0,
            use_tqdm=False,
        )
        glb_bytes = textured_mesh.export(file_type="glb")
        final_faces = len(textured_mesh.faces)
        print(f"GLB export complete: {final_faces} faces, {len(glb_bytes) / 1024:.1f} KB")

        # Free GPU memory before upload
        torch.cuda.empty_cache()
        update_job_status(supabase_url, supabase_key, job_id, "processing", progress=80)

        # -- Step 9: Generate thumbnail from GLB --
        thumbnail_bytes = generate_thumbnail(glb_bytes)
        update_job_status(supabase_url, supabase_key, job_id, "processing", progress=90)

        # -- Step 10: Upload to Supabase Storage --
        timestamp = int(time.time())
        glb_path = f"{user_id}/{job_id}/model_{timestamp}.glb"
        thumb_path = f"{user_id}/{job_id}/thumbnail_{timestamp}.png"

        upload_to_supabase_storage(
            supabase_url, supabase_key,
            "generated-models", glb_path,
            glb_bytes, "model/gltf-binary",
        )
        upload_to_supabase_storage(
            supabase_url, supabase_key,
            "generated-models", thumb_path,
            thumbnail_bytes, "image/png",
        )
        print(f"Uploaded GLB: {glb_path}")
        print(f"Uploaded thumbnail: {thumb_path}")

        # -- Step 11: Mark job completed --
        stats = {
            "polygons": final_faces,
            "vertices": len(textured_mesh.vertices),
            "textureSize": preset["texture_size"],
            "originalPolygons": original_faces,
            "fileSizeBytes": len(glb_bytes),
            "hasPBR": True,
            "model": "TRELLIS.2-4B",
            "pipelineType": preset["pipeline_type"],
        }

        update_job_status(
            supabase_url, supabase_key, job_id, "completed",
            progress=100,
            model_url=glb_path,
            thumbnail_url=thumb_path,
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

        try:
            update_job_status(
                supabase_url, supabase_key, job_id, "failed",
                error_message=str(e),
            )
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

        return {"success": False, "jobId": job_id, "error": str(e)}


# ---------------------------------------------------------------------------
# Webhook Endpoint (unchanged — Next.js API calls this to trigger generation)
# ---------------------------------------------------------------------------

@app.function(
    image=trellis2_image,
    secrets=[supabase_secret, api_token_secret],
    timeout=30,
)
@modal.fastapi_endpoint(method="POST")
async def trigger_generation(request: Request):
    """
    HTTP webhook endpoint that Next.js API calls to trigger generation.
    Spawns the GPU function asynchronously and returns immediately.
    """
    from fastapi.responses import JSONResponse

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

    generate_3d_model.spawn(
        job_id=job_id,
        image_url=image_url,
        quality=quality,
        detection_mode=detection_mode,
        user_id=user_id,
    )

    return {"success": True, "message": "Generation started"}


# ---------------------------------------------------------------------------
# Local Testing
# ---------------------------------------------------------------------------

@app.local_entrypoint()
def generate_test():
    """Test the TRELLIS.2 generation pipeline."""
    print("🧪 TRELLIS.2 generation test")
    print("Requires a real Supabase instance and a test job record.")
    print("Use `modal run services/trellis-modal/trellis_app.py` to test.")
    print()
    print("To test the image build only (no Supabase):")
    print("  modal run --detach services/trellis-modal/trellis_app.py")