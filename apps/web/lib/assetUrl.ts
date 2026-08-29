/**
 * Resolves a public 3D-asset path to its runtime location.
 *
 * Large model assets (GLB, FBX, PLY) are not committed to this repository:
 * some are non-redistributable (Mixamo), and together they exceeded 200 MB.
 * They are served from object storage instead.
 *
 * Set NEXT_PUBLIC_ASSET_CDN_URL to the bucket's public base URL. When it is
 * unset, paths resolve locally so a developer who has populated `public/models`
 * still gets a working app.
 */
const RAW_BASE = process.env.NEXT_PUBLIC_ASSET_CDN_URL ?? ''
const BASE = RAW_BASE.replace(/\/+$/, '')

/** True when an external asset CDN is configured. */
export function hasAssetCdn(): boolean {
  return BASE.length > 0
}

/**
 * @param path Public-relative asset path, e.g. `/models/bits/Avocado.glb`.
 *             Absolute URLs are returned unchanged.
 */
export function assetUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path
  const normalised = path.startsWith('/') ? path : `/${path}`
  return BASE ? `${BASE}${normalised}` : normalised
}
