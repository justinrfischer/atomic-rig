# FBX Binary Exporter — Critical Conventions

Reference this document any time you modify `lib/fbxExporter.ts` or write a new FBX exporter.
Each section documents a hard-won finding; violating any of these produces subtle, hard-to-diagnose
bugs in Blender, Unity, and Maya.

---

## 1. Matrix Layout — `mat4FBX`

**FBX uses row-vector convention. Translation is in the LAST ROW (indices 12–14), not the last column.**

Three.js stores matrices column-major:
```
elements = [col0(r0–r3), col1(r0–r3), col2(r0–r3), col3(r0–r3)]
         = [R.xx, R.yx, R.zx, 0,   R.xy, R.yy, R.zy, 0,   R.xz, R.yz, R.zz, 0,   tx, ty, tz, 1]
```

Writing `m.elements` sequentially (no transpose) maps each Three.js column to an FBX row.
The translation column (`e[12], e[13], e[14]`) becomes FBX **row 3** — exactly where FBX
importers (Blender, Unity, Maya) expect to find it.

**The wrong approach** (transpose before write):
```typescript
// ❌ — puts translation at indices [3,7,11] (last column).
// Blender reads those as the 4th element of rows 0–2, always sees tx=0/ty=0/tz=0.
return [e[0],e[4],e[8],e[12],  e[1],e[5],e[9],e[13], ...]
```

**The correct approach:**
```typescript
// ✅ — write elements in storage order; translation lands at [12,13,14] (row 3).
return [e[0],e[1],e[2],e[3],  e[4],e[5],e[6],e[7],  e[8],e[9],e[10],e[11],  e[12],e[13],e[14],e[15]]
```

This affects every matrix written to the file: BindPose `PoseNode::Matrix`, cluster
`TransformLink`, and any future animation curve matrices.

---

## 2. Euler Order for `Lcl Rotation` — `eulerDegXYZ`

**FBX `eEulerXYZ` (rotation order 0) maps to Three.js `'ZYX'`, not `'XYZ'`.**

FBX row-vector convention: composite = Rx · Ry · Rz  
Transposing to Three.js column-vector: composite = Rz · Ry · Rx = Three.js `'ZYX'`

This difference is invisible on single-axis bones (spine, neck, hips) because a single
rotation is commutative. It becomes a visible twist on multi-axis bones — most notably
`LeftShoulder` and `RightShoulder` — which will appear rotated ~90° forward in Pose Mode
if the wrong order is used.

```typescript
// ❌ Wrong
const e = new THREE.Euler().setFromQuaternion(q, 'XYZ')

// ✅ Correct
const e = new THREE.Euler().setFromQuaternion(q, 'ZYX')
```

If you change FBX rotation order away from `eEulerXYZ` (e.g. to `eEulerZYX = 4`),
the Three.js decomposition order must change to match — see Autodesk SDK `FbxEuler::EOrder`.

---

## 3. Unit Scale — `UnitScaleFactor`

**`GlobalSettings::UnitScaleFactor = 1` means 1 FBX unit = 1 cm. All position data is written in centimetres.**

Our pipeline (`glbExport.ts`) bakes the Mixamo 0.01 armature scale into bone local translations
before handing the skeleton to `fbxExporter`. All bone positions arrive in **metres**.
`fbxExporter` then multiplies every position value × 100 (metres → centimetres) before writing.

This applies to:
- Bone `Lcl Translation` values (`worldPos.multiplyScalar(100)`)
- Vertex positions in `extractGeo` (`posAttr × 100`)
- BindPose `PoseNode::Matrix` translations (`mat4FBX(m, 100)`)
- Cluster `TransformLink` translations (`mat4FBX(m, 100)`)

**Why not UnitScaleFactor = 100 (metres)?**

With `UnitScaleFactor=100`, Unity's FBX importer can apply the cm→m scale conversion
inconsistently — dividing bone transform translations by 100 but leaving mesh vertex
positions in the original units (or vice versa).  The resulting 100× mismatch manifests
as the "exploding mesh" artifact in Unity.

`UnitScaleFactor=1` (centimetres) triggers Unity's standard code path which applies
`÷100` uniformly to all geometry and transforms.  This is the same unit convention
used by Blender's own FBX exporter when targeting Unity.

**Blender with UnitScaleFactor=1:**
Blender reads `UnitScaleFactor=1` and imports the armature with an object scale of 0.01.
All bone positions are in centimetres → after scale applied → real-world metres ✓.
The armature scale of 0.01 is cosmetically different from the old approach (armature
scale was 1.0 with UnitScaleFactor=100) but the bone world positions in Blender's
viewport are identical.

Do **not** change `UnitScaleFactor` back to 100 without also dividing all position data
by 100 — the old combination was tested and produced the Unity exploding mesh.

---

## 4. Vertex Storage — Bone-Local Space

**Vertices are stored in each vertex's assigned bone's local space, not in world space.**

The FBX skinning formula is:

```
vertex_final = bone_current × inv(TransformLink) × vertex_mesh_local
```

Two consistent strategies exist:

| Strategy | vertex_mesh_local | TransformLink | Result |
|----------|------------------|---------------|--------|
| World space | world coords | bone world matrix | ✓ mathematically correct |
| **Bone-local space** | **inv(bone_world) × world coords** | **identity** | **✓ works even if TL ignored** |

We use **bone-local space** because Unity's FBX importer has been observed to treat
TransformLink as identity regardless of the written value, producing a 2× position bug
with world-space vertices. With bone-local vertices and `TransformLink = identity`:

```
vertex_final = bone_current × identity × vertex_bone_local
             = bone_current × vertex_bone_local         ✓ correct at all poses
```

**Implementation:**
- `extractGeo` accepts an optional `boneInverseMatrices?: THREE.Matrix4[]` parameter.
- For each vertex `v` with primary bone index `bi = skinIndex[v][0]`:
  - Position: `pos.applyMatrix4(boneInverseMatrices[bi])` then `× 100` (cm)
  - Normal: `norm.transformDirection(boneInverseMatrices[bi])` (direction only, no translation)
- `boneInverseMatrices` is computed in the calling function as `boneWorldMatricesNoScale.map(m => m.clone().invert())`.
- `TransformLink` is written as identity (`MAT4_IDENTITY_FBX`).
- `BindPose` bone matrices are written as identity (must match TransformLink).

**Bone Lcl Translation is still written as the correct world position** (in cm) — this is what
gives the skeleton its correct rest pose. Only the vertex coordinates and skinning matrices change.

**Do not** revert to world-space vertices + correct `TransformLink` without first verifying
Unity actually uses `TransformLink` for this FBX structure. Our testing (April 2026) confirmed
Unity treats `TransformLink` as identity regardless of the written value for our node layout.

### Notes on BindPose matrices

- **Blender** reconstructs the armature rest pose purely from the `Lcl Translation` / `Lcl Rotation` hierarchy. It does **not** use `BindPose::PoseNode::Matrix`.
- **Unity** does read `PoseNode::Matrix`, but since `TransformLink` is now identity and vertices are bone-local, BindPose matrices are also written as identity for consistency.
- Bone `Lcl Translation` values (the correct world position in cm) are what give both Blender and Unity the correct skeleton rest pose.

---

## 5. Unity — "Exploding Mesh" Root-Cause History

This section documents the investigation that led to the current working export, so future
changes don't re-introduce the same bugs.

### Bug A — Wrong bone positions (Z-up Mixamo arm rotation) — fixed in `glbExport.ts`

The Mixamo skeleton GLB stores the Armature with a +90°X quaternion. `Skeleton.tsx`
resets this to identity for animation playback, but this leaves root bone LOCAL positions
in Z-up Blender space. After the 0.01 scale bake, Hips ends up near the ground plane
(`y ≈ 0.011 m`) instead of `y ≈ 1.06 m`, causing the "starburst at origin" artifact.

**Fix (in `glbExport.ts`):** geometrically detect Z-up orientation (`rootBone.z < -0.5`),
then apply `position.applyQuaternion(+90°X)` and `quaternion.premultiply(+90°X)` to each
direct child of the Armature before computing bone inverses.

### Bug B — Unit scale mismatch (`UnitScaleFactor=100`) — fixed in `fbxExporter.ts`

With `UnitScaleFactor=100` (metres), Unity's FBX importer applied the cm→m conversion
inconsistently — dividing bone translations by 100 but not mesh vertices (or vice versa).
The 100× mismatch surfaced as a persistent mesh explosion.

**Fix:** Changed to `UnitScaleFactor=1` (centimetres) and multiplied all position data ×100.
Unity's cm-path applies `÷ 100` uniformly to geometry and transforms.

### Bug C — Unity ignores `TransformLink` — fixed by bone-local vertex storage

**This was the final remaining cause of mesh explosion after Bugs A and B were fixed.**

**Diagnosis (confirmed via FBX binary inspection, April 2026):**

The written `TransformLink` values in the FBX were correct (e.g. Hips cluster TransformLink
Y = 98.99 cm, matching the bone's Lcl Translation). Yet Unity still showed
`world bounds center Y ≈ 2 × local bounds center Y` on every SkinnedMeshRenderer — the
signature of TransformLink being treated as identity:

```
Final pos = bone_world × identity × vertex_world = bone_pos + vertex_world ≈ 2 × expected
```

With the correct TransformLink the formula collapses to `vertex_world` at bind pose.
With TransformLink = identity it doesn't cancel the bone translation, doubling it.

**The FBX data was verified correct with a Python binary parser:**
- `TransformLink` arrays present, non-zero, correct translations
- `Transform` (bind shape matrix) present, all identity ✓  
- `UnitScaleFactor = 1` ✓
- Bone Lcl Translations correct ✓

Despite correct FBX data, Unity treated TransformLink as identity.

**Fix:** Store vertices in **bone-local space** so the skinning formula is correct
even when Unity ignores TransformLink. See Section 4 for the implementation details.

### Unity reimport gotcha

Unity aggressively caches FBX imports. After any FBX code change:
1. Replace the `.fbx` file on disk.
2. Right-click it in the Unity Project panel → **Reimport** (do NOT just drag-and-drop).
3. If the bug persists, check **Inspector → Model** tab: ensure **"Use File Scale"** is on
   and `Scale Factor = 1` (Unity's default for FBX files).

---

---

## 6. Diagnosis Checklist

When something looks wrong after an FBX change, test in this order:

| Symptom | Likely cause |
|---------|-------------|
| Rest pose bones collapsed to origin | `mat4FBX` transpose bug — translation at wrong indices |
| Shoulder/wrist bones twisted in Pose Mode but not Rest Mode | Euler order `'XYZ'` vs `'ZYX'` mismatch |
| Mesh offset from bones (world Y ≈ 2× local Y per SkinnedMeshRenderer) | TransformLink/bone-local bug — see Section 4 |
| Entire skeleton 100× bigger or smaller than expected | `Lcl Translation` scale mismatch vs `UnitScaleFactor` |
| BindPose ghost in Blender looks wrong | Irrelevant — Blender ignores PoseNode matrices |
| Unity Humanoid avatar T-pose broken | BindPose matrices identity is fine; check Lcl Translations |
| Unity mesh explodes away from skeleton | Verify bone-local vertex baking ran (boneInverseMatrices passed to extractGeo); also run "Reimport" in Unity |
| Code changes have no visible effect | Add `console.log` to confirm code runs; Unity may be loading a cached import — right-click → Reimport |

