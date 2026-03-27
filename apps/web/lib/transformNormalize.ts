/**
 * Server-side transform normalization utilities.
 *
 * Ensures bit transforms are always stored as [x, y, z] number tuples
 * regardless of the shape written by callers (editor, MCP, imports).
 *
 * Kept in a standalone file so API routes can import it without pulling
 * in React / Three.js dependencies from avatarSerializer.ts.
 */

type Vec3 = [number, number, number]

export function normalizeVec3(v: unknown, def: Vec3): Vec3 {
  if (Array.isArray(v) && v.length >= 3) return [v[0] ?? def[0], v[1] ?? def[1], v[2] ?? def[2]]
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    return [(o.x as number) ?? def[0], (o.y as number) ?? def[1], (o.z as number) ?? def[2]]
  }
  return def
}

export function normalizeTransform(t: unknown): { position: Vec3; rotation: Vec3; scale: Vec3 } {
  const o = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>
  return {
    position: normalizeVec3(o.position, [0, 0, 0]),
    rotation: normalizeVec3(o.rotation, [0, 0, 0]),
    scale:    normalizeVec3(o.scale,    [1, 1, 1]),
  }
}

/** Walk an avatar data blob and normalise every bit's transform in-place (non-mutating). */
export function normalizeAvatarBitsTransforms(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const d = data as Record<string, unknown>
  if (!Array.isArray(d.bits)) return data
  return {
    ...d,
    bits: d.bits.map((b: unknown) => {
      if (!b || typeof b !== 'object') return b
      const bit = b as Record<string, unknown>
      return { ...bit, transform: normalizeTransform(bit.transform) }
    }),
  }
}
