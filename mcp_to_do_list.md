# MCP Tool Gaps — Atomic Rig

Observations made while building **BTmechMcp** (BT-7274-style titan mech) entirely through MCP tooling.  
Each item describes a real limitation encountered and the workaround (or lack of one) used.

---

## 🔴 Blockers (No Workaround)

### 0. ~~Armature Scale=0.01 Is Undocumented — All MCP Transforms Must Be ×100 vs World Meters~~ ✅ FIXED
**Resolution (2026-03-26):**
- Updated **file-level comment** in `mcp/src/tools.ts` documenting the ×100 rule.
- Updated **tool descriptions** for `add_bit`, `add_starter_bit`, `add_starter_bits`, `transform_bit`,
  `add_primitive_bit` with explicit `×100` and radian notes.
- Updated `list_bones` description to call out `armatureScale`.
- **`GET /api/avatars/bones` now returns `coordinateSpace` metadata** including:
  - `armatureScale: 0.01`
  - `transformConvention` description for position/scale/rotation
  - `tposeWorldPositions` — verified world-metre positions for 22 key bones from `mixamo_skel.glb`

---

### 1. ~~`edit_bit_material_properties` Does Not Persist~~ ✅ FIXED (already was)
**Status:** The `PATCH /api/avatars/[id]/bits/[instanceId]/material` route **does** write through to
the DB — it reads the avatar, merges the material overrides into the bit entry, and saves the updated
`data` column. The field mapping is: `color→albedo.color`, `roughness→roughness.value`, etc.

The todo-list observation was written before the route was implemented. Re-verified in code review.

---

### 2. ~~No Batch `add_bit` — Must Call Serially~~ ✅ FIXED
**Resolution (2026-03-26):**
- Added `add_starter_bits` MCP tool that accepts an array of `{ starterBitId, boneAttachment, transform }`.
- Iterates via `client.addBit` sequentially (the underlying REST API doesn't support a single batch call),
  but returns `{ results: [{ starterBitId, ok, instanceId, error? }] }` for all items in one call.
- Reduces caller round-trips from N separate MCP tool calls to 1.

---

### 3. No Rotation Control via `add_starter_bit`
**Status: Documented** — rotation convention is now documented in tool descriptions and the `list_bones`
`coordinateSpace.transformConvention` response: **Euler XYZ in radians**.

Remaining work: `list_bones` could optionally include default world-rotation quaternions per bone.
Not urgent until a user requests precise rotation alignment.

---

### 4. No Per-Bone World-Space Reference Frame Info
**Status: Partially FIXED (2026-03-26)**
`GET /api/avatars/bones` now returns `coordinateSpace.tposeWorldPositions` for 22 key bones.
This allows computing local offsets from the formula:
```
local_offset = (world_target − bone_world_position) × 100
```
Bone world orientations (quaternions) are not yet exposed. Add them if precise angular alignment
is needed via MCP.

---

**Needed fix:**  
- `get_bone_world_transform` tool returning `{ bone, worldPosition, worldRotation, worldScale }` for
  the default T-pose. This would allow precise MCP-only placement without guessing.

---

## 🟡 Friction (Workarounds Exist but Painful)

### 5. ~~`get_avatar` Uses `id` Key, All Other Tools Use `avatarId`~~ ✅ FIXED
**Resolution (2026-03-26):**
- `get_avatar` tool schema updated to accept `avatarId` (preferred). Legacy `id` still accepted as
  fallback in the handler for backwards compatibility.
- `update_avatar` similarly updated: accepts `avatarId` (preferred) or `id` as aliases.
  The `data` field is now documented as "replaces existing bits array".

---

### 6. No `duplicate_bit` Mirror Helper
**What happened:** Building bilateral symmetry (left/right pauldrons, shins, forearms, etc.) required
making two separate `add_starter_bit` calls with manually mirrored X-axis position values.
A `mirror_bit` or `duplicate_bit_mirrored` operation would halve the call count for symmetric builds.

**Impact:** Minor — mirroring by negating X is straightforward — but easy to introduce a sign error.

**Needed fix:**  
- `duplicate_bit_mirrored(instanceId, axis)` that clones a bit with position/rotation mirrored on the
  specified world axis and auto-attaches to the mirror bone (e.g., LeftShoulder → RightShoulder).

---

### 7. No Texture / UV Support
**What happened:** The BT-7274 has distinctive panel-line engravings, chevron warning decals, and a
brushed-metal surface normal variation. None of these are achievable with the current flat PBR
material model (albedo color + metalness + roughness + emission only).

**Impact:** The mech reads as a "colored primitive" build rather than a battle-worn titan.

**Needed fix:**  
- **Per-bit normal map upload** or selection from a library (e.g., metal panel normals, brushed steel).  
- **Decal / label system** for applying small UV-projected images (warning chevrons, unit numbers) to
  a bit's surface without replacing the full material.  
- Or at minimum: a `pattern` / `tiling` material property that maps a pre-baked tileable texture to
  the primitive.

---

### 8. No Primitive Shape Variety (Wedge, Chamfered Box, Truncated Cone)
**What happened:** The BT-7274's chest and shoulder shapes are chamfered/beveled boxes and wedge
plates. The catalog only has: box, sphere, cylinder, capsule, cone, torus.

**Impact:** All armor panels ended up as perfect cubes/rectangles. Beveled edges and angled cuts
(e.g., sloped shoulder pauldron tops, wedge-shaped chin guard) are not achievable.

**Needed fix:**  
- Add `primitive-wedge` (right-angle triangular prism).  
- Add `primitive-chamfered-box` (box with beveled edges, configurable bevel amount).  
- Add `primitive-frustum` (truncated cone / trapezoidal prism).

---

### 9. No Emissive-Only Material Preset (Unlit)
**What happened:** The power core and visor were set to high emission intensity + low roughness to
simulate a glowing panel. But there is no true "unlit / constant color" material. The glowing parts
still receive environmental shading, reducing the glow effect's visual pop.

**Needed fix:**  
- An `unlit` preset or `emission.mode: "additive" | "unlit"` flag so the surface renders as a pure
  emissive color regardless of lighting.

---

### 10. ~~No Undo / Rollback for MCP Sessions~~ ✅ FIXED (clone_avatar)
**Resolution (2026-03-26):**
Added `clone_avatar` MCP tool and `POST /api/avatars/[id]/clone` API route.
- Call `clone_avatar { avatarId }` before a large build session to snapshot the current state.
- If the session goes wrong, the clone is available as a rollback point (open in editor or delete).
- Returns the new `{ avatar }` including its `id` for reference.

---

## 🟢 Working Well

| Tool | Notes |
|------|-------|
| `add_starter_bit` | Reliable, good error messages when parameter names are wrong |
| `add_starter_bits` | **NEW** — batch add; returns per-item `ok` / `error` results |
| `update_avatar` with full `data.bits` | The reliable way to bulk-replace bit data |
| `list_avatar_bits` | Returns well-structured per-bit data including full `materialOverrides` |
| `list_bones` | **Enhanced** — now includes `coordinateSpace` with `armatureScale`, `transformConvention`, and `tposeWorldPositions` for 22 key bones |
| `list_catalog` | Clean JSON with all available primitives and starter bits |
| `clone_avatar` | **NEW** — snapshot before large sessions; easy rollback |
| `edit_bit_material_properties` | Writes through to DB via `PATCH /material` — confirmed working |

---

*Last updated: 2026-03-26 — MCP issues triage + fixes applied*
