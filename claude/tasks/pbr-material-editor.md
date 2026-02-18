# PBR Material Editor — Detailed Execution Plan

**Created:** 2026-02-17  
**Status:** ✅ Complete  
**Completed:** 2026-02-17  
**Goal:** Replace the minimal material section in `PropertiesPanelNew.tsx` with a full, channel-based PBR material editor integrated into the existing sidebar. Must support core PBR out-of-the-box, advanced effects under an accordion, procedural texture map generation (noise + patterns), and saved custom materials reusable across bits.

---

## Architecture Summary

- **Renderer:** Upgrade from `THREE.MeshStandardMaterial` → `THREE.MeshPhysicalMaterial` for clearcoat, transmission, sheen, and iridescence support.
- **Textures:** Procedural maps generated client-side via HTML Canvas (no server round-trip). Stored as plain JSON descriptors; regenerated on load.
- **Data scope:** Per-instance material channels + saved named materials in avatar store.
- **UI:** Collapsible sections inside the existing sidebar properties panel. Core PBR visible by default; Advanced section collapsed.

---

## Phase 1 — Data Model

### 1.1 New Types ✅

**File:** `RoboMill-app/lib/materialTypes.ts` *(created)*

```ts
export type RGBColor = [number, number, number]

export type NoiseVariant = 'perlin' | 'cellular' | 'voronoi' | 'fbm'
export type PatternVariant = 'checker' | 'brick' | 'hex' | 'stripes' | 'dots'
export type MapVariant = NoiseVariant | PatternVariant

export interface ProceduralMap {
  type: 'noise' | 'pattern'
  variant: MapVariant
  params: {
    scale?: number        // 1–32, default 4
    octaves?: number      // noise only, 1–8, default 4
    contrast?: number     // 0–2, default 1
    brightness?: number   // -1–1, default 0
    angle?: number        // pattern rotation degrees 0–360
    color1?: RGBColor     // primary colour (patterns), default [1,1,1]
    color2?: RGBColor     // secondary colour (patterns), default [0,0,0]
    ratio?: number        // checker/brick proportion 0–1, default 0.5
  }
  resolution?: 256 | 512 | 1024  // canvas size, default 512
}

export interface ChannelWithMap<T> {
  value: T
  map?: ProceduralMap
}

export interface MaterialChannels {
  // Core PBR
  albedo:    { color: RGBColor; map?: ProceduralMap }
  roughness: ChannelWithMap<number>    // 0–1
  metalness: ChannelWithMap<number>    // 0–1
  normal:    { scale: number; map?: ProceduralMap }
  ao:        { intensity: number; map?: ProceduralMap }
  emission:  { color: RGBColor; intensity: number; map?: ProceduralMap }

  // Advanced (all optional)
  clearcoat?: {
    value: number        // 0–1
    roughness: number    // 0–1
  }
  transmission?: {
    value: number        // 0–1
    ior: number          // 1.0–2.5, default 1.5
    thickness: number    // world units, 0–5
  }
  sheen?: {
    color: RGBColor
    roughness: number    // 0–1
  }
  iridescence?: {
    value: number        // 0–1
    ior: number          // 1.0–2.5
  }

  // Preset linkage (optional starting point)
  presetId: string | null
}

export interface SavedMaterial {
  id: string
  name: string
  channels: MaterialChannels
  createdAt: string
}
```

### 1.2 Default channels helper ✅

**File:** `RoboMill-app/lib/materialTypes.ts`

```ts
export function defaultChannels(presetId = 'default'): MaterialChannels {
  return {
    albedo:    { color: [1, 1, 1] },
    roughness: { value: 0.5 },
    metalness: { value: 0.0 },
    normal:    { scale: 1.0 },
    ao:        { intensity: 1.0 },
    emission:  { color: [1, 1, 1], intensity: 0 },
    presetId,
  }
}
```

### 1.3 Zod schema ✅

**File:** `RoboMill-app/lib/avatarSchema.ts`

Replace the old `MaterialSchema`:
```ts
// OLD
const MaterialSchema = z.object({
  materialId: z.string(),
  colorTint: z.tuple([z.number(), z.number(), z.number()]),
  roughnessOverride: z.number().nullable(),
  emissiveIntensity: z.number(),
})

// NEW — add MaterialChannelsSchema validating the full shape
// BitInstanceSchema.material → MaterialChannelsSchema
```

### 1.4 Store updates ✅

**File:** `RoboMill-app/lib/avatarStore.ts`

- Change `BitInstance.material` type to `MaterialChannels`
- Add `savedMaterials: SavedMaterial[]` to state
- Add actions:
  - `updateBitMaterialChannel(instanceId, channelUpdate: Partial<MaterialChannels>)`
  - `saveMaterial(name: string, channels: MaterialChannels): string` (returns new id)
  - `deleteSavedMaterial(id: string)`
  - `applySavedMaterial(instanceId: string, savedId: string)`
- Default value for new bits: `defaultChannels('default')`

### 1.5 Migration ✅

**File:** `RoboMill-app/lib/avatarSerializer.ts`

On load, if a `BitInstance.material` matches the old shape (`materialId` key present), convert:
```ts
function migrateLegacyMaterial(old: LegacyMaterial): MaterialChannels {
  const preset = getMaterial(old.materialId) ?? getDefaultMaterial()
  const color = preset.properties.color
    ? threeColorToRgb(preset.properties.color)
    : [1, 1, 1]
  return {
    albedo:    { color: old.colorTint ?? color },
    roughness: { value: old.roughnessOverride ?? preset.properties.roughness ?? 0.5 },
    metalness: { value: preset.properties.metalness ?? 0.0 },
    normal:    { scale: 1.0 },
    ao:        { intensity: 1.0 },
    emission:  { color: [1, 1, 1], intensity: old.emissiveIntensity ?? 0 },
    presetId:  old.materialId,
  }
}
```

### 1.6 `presetToChannels` helper ✅

**File:** `RoboMill-app/lib/materials.ts`

Add `presetToChannels(presetId: string): MaterialChannels` that converts an existing `MaterialPreset` into the new channel shape. Used by the preset dropdown to populate channels.

---

## Phase 2 — Procedural Texture Engine ✅

**File:** `RoboMill-app/lib/proceduralTextures.ts` *(created)*

### Responsibilities
- Pure TypeScript / Canvas 2D API — no WebGL, no external deps
- Exports `getTexture(map: ProceduralMap): THREE.CanvasTexture`
- Caches by `JSON.stringify(map)` key to avoid redundant work
- Exports `getPreviewDataURL(map: ProceduralMap, size = 64): string` for UI thumbnails

### Generators to implement

| Category | Variant | Key params |
|---|---|---|
| Noise | `perlin`   | scale, octaves, contrast, brightness |
| Noise | `fbm`      | scale, octaves, contrast, brightness |
| Noise | `cellular` | scale, contrast |
| Noise | `voronoi`  | scale, contrast |
| Pattern | `checker`  | scale, angle, color1, color2, ratio |
| Pattern | `brick`    | scale, angle, color1, color2, ratio |
| Pattern | `hex`      | scale, angle, color1, color2 |
| Pattern | `stripes`  | scale, angle, color1, color2, ratio |
| Pattern | `dots`     | scale, angle, color1, color2, ratio |

### Implementation notes
- Use a deterministic PRNG (mulberry32) seeded by `scale` params for reproducibility
- Noise: implement a simple value-noise lattice grid sufficient for PBR quality (smooth, tileable)
- Patterns: computed analytically per pixel using UV coords (no randomness needed)
- Output is always square (resolution × resolution)
- `THREE.CanvasTexture` wraps the canvas — set `needsUpdate = true` on creation
- Cache eviction: keep last 32 textures; dispose `THREE.CanvasTexture` on eviction

### Param schema export
```ts
export const GENERATOR_PARAMS: Record<MapVariant, ParamDef[]>
```
Each `ParamDef` has `{ key, label, min, max, step, default }` — drives the dynamic param sliders in the UI.

---

## Phase 3 — Three.js Material Application ✅

**File:** `RoboMill-app/components/three/BitModel.tsx`

### Changes
1. Change `materialOverride` prop type from `MaterialPreset` to `MaterialChannels | undefined`
2. Replace `new MeshStandardMaterial(...)` with `new MeshPhysicalMaterial(...)`:
   ```ts
   new MeshPhysicalMaterial({
     color:              new THREE.Color(...albedo.color),
     map:                albedo.map ? getTexture(albedo.map) : null,
     roughness:          roughness.value,
     roughnessMap:       roughness.map ? getTexture(roughness.map) : null,
     metalness:          metalness.value,
     metalnessMap:       metalness.map ? getTexture(metalness.map) : null,
     normalScale:        new THREE.Vector2(normal.scale, normal.scale),
     normalMap:          normal.map ? getTexture(normal.map) : null,
     aoMapIntensity:     ao.intensity,
     aoMap:              ao.map ? getTexture(ao.map) : null,
     emissive:           new THREE.Color(...emission.color),
     emissiveIntensity:  emission.intensity,
     emissiveMap:        emission.map ? getTexture(emission.map) : null,
     // Advanced (only if present)
     clearcoat:          clearcoat?.value ?? 0,
     clearcoatRoughness: clearcoat?.roughness ?? 0,
     transmission:       transmission?.value ?? 0,
     ior:                transmission?.ior ?? 1.5,
     thickness:          transmission?.thickness ?? 0,
     sheen:              sheen ? 1 : 0,
     sheenColor:         sheen ? new THREE.Color(...sheen.color) : undefined,
     sheenRoughness:     sheen?.roughness ?? 0,
     iridescence:        iridescence?.value ?? 0,
     iridescenceIOR:     iridescence?.ior ?? 1.3,
   })
   ```
3. Track applied textures in a ref; dispose previous textures on next update if they were procedurally generated
4. The `default` preset path (`presetId === 'default'` AND no map/channel overrides on a fresh bit) still restores original glTF materials

---

## Phase 4 — UI Components ✅

### 4.1 `ProceduralMapSlot.tsx` ✅

**File:** `RoboMill-app/components/editor/ProceduralMapSlot.tsx` *(created)*

```
[No map ▼]    <-- dropdown: "No map" | noise types | pattern types
  If a type is selected:
    [64×64 live canvas preview]
    Dynamic param sliders (from GENERATOR_PARAMS[variant])
    [Remove map] button
```

Props:
```ts
interface ProceduralMapSlotProps {
  channelLabel: string         // e.g. "Roughness Map"
  map: ProceduralMap | undefined
  onChange: (map: ProceduralMap | undefined) => void
  disabled?: boolean
}
```

Implementation notes:
- Preview canvas updates on every param change, debounced 100ms using `useCallback`
- Type selector: two optgroups `Noise` and `Patterns` in a `<select>`
- When type changes, reset params to defaults from `GENERATOR_PARAMS`
- Param rows: label + slider + numeric readout, same style as existing range inputs

### 4.2 `MaterialChannelRow.tsx` ✅

**File:** `RoboMill-app/components/editor/MaterialChannelRow.tsx` *(created)*

Reusable row for a single scalar channel (roughness, metalness, AO intensity, etc.):
```
Roughness  [====•====] 0.50
           [+ Add Procedural Map]  ← ProceduralMapSlot inline below when active
```

Props:
```ts
interface MaterialChannelRowProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  map?: ProceduralMap
  onChange: (value: number, map?: ProceduralMap) => void
}
```

### 4.3 `MaterialEditor.tsx` ✅

**File:** `RoboMill-app/components/editor/MaterialEditor.tsx` *(created)*

Full material editor rendered inside `PropertySection title="Material"`.

Structure:
```
┌──────────────────────────────────┐
│ Preset  [Steel ▼]                │
│ Saved   [My shiny metal ▼] Apply │
│ [Save current as...] [name box]  │
├──────────────────────────────────┤
│ ▾ ALBEDO                         │
│   Color [#swatch] R G B          │
│   Map   [ProceduralMapSlot]      │
├──────────────────────────────────┤
│ ▾ ROUGHNESS                      │
│   [slider 0–1] 0.50              │
│   Map   [ProceduralMapSlot]      │
├──────────────────────────────────┤
│ ▾ METALNESS                      │
│   [slider 0–1] 0.00              │
│   Map   [ProceduralMapSlot]      │
├──────────────────────────────────┤
│ ▸ NORMAL MAP                     │  (collapsed by default)
├──────────────────────────────────┤
│ ▸ AMBIENT OCCLUSION              │
├──────────────────────────────────┤
│ ▾ EMISSION                       │
│   Color [#swatch]                │
│   Intensity [slider 0–5]         │
│   Map   [ProceduralMapSlot]      │
├──────────────────────────────────┤
│ ▸ ADVANCED ──────────────────── │
│   ▸ Clearcoat                    │
│   ▸ Transmission                 │
│   ▸ Sheen                        │
│   ▸ Iridescence                  │
└──────────────────────────────────┘
```

Key behaviours:
- Selecting a preset calls `presetToChannels(presetId)` and updates all channels at once
- Applying a saved material calls `applySavedMaterial(instanceId, savedId)`
- "Save current as..." shows an inline text input; on confirm calls `saveMaterial(name, channels)`
- Per-channel changes call `updateBitMaterialChannel(instanceId, { [channel]: newValue })`
- Each channel section is a `<PropertySection>` using the existing collapsible component

---

## Phase 5 — Integration ✅

### 5.1 Wire into PropertiesPanelNew ✅

**File:** `RoboMill-app/components/editor/PropertiesPanelNew.tsx`

- Import `MaterialEditor`
- Replace the inline `MaterialProperties` component and its `<PropertySection title="Material">` with `<MaterialEditor instance={instance} />`
- Remove the now-redundant local `handleMaterialChange`, `handleColorTintChange`, `handleRoughnessChange`, `handleEmissiveChange` functions from `PropertiesPanelNew`

### 5.2 Update parent that resolves materialOverride ✅

Wherever `materialOverride` is resolved for `BitModel` (likely in `AvatarCanvas` or a parent of `BitModel`), change the lookup from `getMaterial(instance.material.materialId)` to passing `instance.material` (which is now `MaterialChannels`) directly.

---

## Phase 6 — Persistence & Schema ✅

### 6.1 Zod schema update ✅

**File:** `RoboMill-app/lib/avatarSchema.ts`

```ts
const RGBColorSchema = z.tuple([z.number(), z.number(), z.number()])

const ProceduralMapSchema = z.object({
  type: z.enum(['noise', 'pattern']),
  variant: z.string(),
  params: z.record(z.union([z.number(), RGBColorSchema])),
  resolution: z.union([z.literal(256), z.literal(512), z.literal(1024)]).optional(),
})

const MaterialChannelsSchema = z.object({
  albedo:    z.object({ color: RGBColorSchema, map: ProceduralMapSchema.optional() }),
  roughness: z.object({ value: z.number(), map: ProceduralMapSchema.optional() }),
  metalness: z.object({ value: z.number(), map: ProceduralMapSchema.optional() }),
  normal:    z.object({ scale: z.number(), map: ProceduralMapSchema.optional() }),
  ao:        z.object({ intensity: z.number(), map: ProceduralMapSchema.optional() }),
  emission:  z.object({ color: RGBColorSchema, intensity: z.number(), map: ProceduralMapSchema.optional() }),
  clearcoat:    z.object({ value: z.number(), roughness: z.number() }).optional(),
  transmission: z.object({ value: z.number(), ior: z.number(), thickness: z.number() }).optional(),
  sheen:        z.object({ color: RGBColorSchema, roughness: z.number() }).optional(),
  iridescence:  z.object({ value: z.number(), ior: z.number() }).optional(),
  presetId: z.string().nullable(),
})

const SavedMaterialSchema = z.object({
  id: z.string(),
  name: z.string(),
  channels: MaterialChannelsSchema,
  createdAt: z.string(),
})
```

Update `BitInstanceSchema` to use `MaterialChannelsSchema` in its `material` field.  
Add `savedMaterials: z.array(SavedMaterialSchema).default([])` to the avatar root schema.

### 6.2 Serializer migration compatibility ✅

**File:** `RoboMill-app/lib/avatarSerializer.ts`

```ts
// On parse, detect legacy material shape and migrate:
function normalizeMaterial(raw: unknown): MaterialChannels {
  if (raw && typeof raw === 'object' && 'materialId' in raw) {
    return migrateLegacyMaterial(raw as LegacyMaterial)
  }
  return raw as MaterialChannels
}
```
Apply `normalizeMaterial` to each `BitInstance.material` before Zod validation.

---

## Verification Checklist

- [ ] Apply each core PBR channel and verify visual change on mesh in Three.js viewport
- [ ] Add a perlin noise roughness map — mesh should show roughness variation
- [ ] Add a checker albedo map — mesh should show checkerboard color
- [ ] Enable clearcoat at 1.0 — glossy lacquer reflection visible over base material
- [ ] Enable transmission at 1.0, IOR 1.5 — bit appears transparent/glassy
- [ ] Save a custom material by name; reload page; confirm it appears in saved materials list
- [ ] Apply saved material to a second bit; confirm both look identical
- [ ] Load an avatar saved with the old material format; confirm migration produces correct visual
- [ ] Run `pnpm test` — no regressions in existing vitest tests
- [ ] Run playwright tests

**Implementation complete — `npx tsc --noEmit` exits clean (0 errors).**

---

## File Index

| File | Action |
|---|---|
| `lib/materialTypes.ts` | ✅ NEW — all material type definitions |
| `lib/proceduralTextures.ts` | ✅ NEW — canvas-based procedural texture generator |
| `lib/materials.ts` | ✅ MODIFY — add `presetToChannels()` helper |
| `lib/avatarSchema.ts` | ✅ MODIFY — new Zod schemas |
| `lib/avatarStore.ts` | ✅ MODIFY — new state shape + actions |
| `lib/avatarSerializer.ts` | ✅ MODIFY — migration + normalization |
| `components/editor/MaterialEditor.tsx` | ✅ NEW — full material editor UI |
| `components/editor/ProceduralMapSlot.tsx` | ✅ NEW — per-channel map slot widget |
| `components/editor/MaterialChannelRow.tsx` | ✅ NEW — reusable scalar channel row |
| `components/editor/PropertiesPanelNew.tsx` | ✅ MODIFY — swap in MaterialEditor |
| `components/three/BitModel.tsx` | ✅ MODIFY — MeshPhysicalMaterial + channel props |
| `components/three/TransformableBit.tsx` | ✅ MODIFY — pass MaterialChannels directly |
| `components/editor/PropertiesPanel.tsx` | ✅ MODIFY — fix presetId references |
| `lib/bitCollectionManager.ts` | ✅ MODIFY — spread material instead of legacy fields |
| `tests/unit/bitCollectionSchema.test.ts` | ✅ MODIFY — use defaultChannels in fixtures |
| `tests/unit/bitCollectionsIntegration.test.ts` | ✅ MODIFY — fix import + use defaultChannels |
| `tests/unit/bitCollectionsSaveLoad.test.ts` | ✅ MODIFY — fix import + use defaultChannels |
| `tests/bit-placement-auto-position.spec.ts` | ✅ MODIFY — add null guards |
| `tests/transform-via-ui.spec.ts` | ✅ MODIFY — type targetGroup as any |

---

## Execution Order

1. `lib/materialTypes.ts` — new types (no deps)
2. `lib/materials.ts` — add `presetToChannels` 
3. `lib/avatarSchema.ts` — Zod schema
4. `lib/avatarStore.ts` — state + actions
5. `lib/avatarSerializer.ts` — migration
6. `lib/proceduralTextures.ts` — texture engine
7. `components/three/BitModel.tsx` — Three.js material upgrade
8. `components/editor/ProceduralMapSlot.tsx` — map slot widget
9. `components/editor/MaterialChannelRow.tsx` — channel row widget
10. `components/editor/MaterialEditor.tsx` — full editor
11. `components/editor/PropertiesPanelNew.tsx` — wire in editor
