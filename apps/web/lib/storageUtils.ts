/**
 * Resolves a raw storage value (full URL, bucket:path, or relative path) into
 * a { bucket, path } pair suitable for Supabase Storage API calls.
 *
 * Handles all three formats stored in the `bits` table:
 *   1. Full Supabase URL  — .../storage/v1/object/(public|sign)/{bucket}/{path}
 *   2. bucket:path        — "generated-models:user_abc/model.glb"
 *   3. Legacy path        — plain relative path, uses defaultBucket
 */
export function resolveStoragePath(
  raw: string,
  defaultBucket: string,
): { bucket: string; path: string } {
  // Full URL (public or signed) — strip query string from path
  const urlMatch = raw.match(/\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/(.+?)(?:\?.*)?$/)
  if (urlMatch) return { bucket: urlMatch[1], path: urlMatch[2] }

  // "bucket:relative/path" format
  if (raw.includes(':') && !raw.startsWith('http')) {
    const colonIdx = raw.indexOf(':')
    return { bucket: raw.slice(0, colonIdx), path: raw.slice(colonIdx + 1) }
  }

  // Legacy: find bucket name in URL segment
  for (const bucket of [defaultBucket, 'user-uploads', 'generated-models', 'thumbnails']) {
    const marker = `/${bucket}/`
    const idx = raw.indexOf(marker)
    if (idx >= 0) return { bucket, path: raw.substring(idx + marker.length) }
  }

  return { bucket: defaultBucket, path: raw }
}
