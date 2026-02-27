/**
 * Mesh Fingerprint
 *
 * Generates a short deterministic fingerprint from a THREE.js BufferGeometry
 * that can be used to detect (near-)duplicate bit uploads on the marketplace.
 *
 * Algorithm:
 *   1. Extract vertex positions from the geometry.
 *   2. Normalise each coordinate to 3 decimal places (tolerates minor float drift).
 *   3. Sort the position triplets so orientation doesn't affect the hash.
 *   4. SHA-256 hash the resulting string.
 *
 * This is a client-side utility. The resulting hex string is sent to the listing
 * creation API, which checks it against `marketplace_items.mesh_fingerprint`.
 *
 * Note: This file uses `crypto.subtle` (available in modern browsers and Node 18+).
 */

'use client'

import * as THREE from 'three'

const PRECISION = 3 // decimal places for coordinate normalisation

/**
 * Generate a fingerprint string for a BufferGeometry.
 *
 * Returns a hex SHA-256 string, or null if the geometry has no position data.
 */
export async function generateFingerprint(
  geometry: THREE.BufferGeometry
): Promise<string | null> {
  const posAttr = geometry.attributes.position
  if (!posAttr) return null

  // Build an array of [x, y, z] triplets normalised to PRECISION decimal places
  const triplets: string[] = []
  const v = new THREE.Vector3()

  for (let i = 0; i < posAttr.count; i++) {
    v.fromBufferAttribute(posAttr, i)
    triplets.push(
      `${v.x.toFixed(PRECISION)},${v.y.toFixed(PRECISION)},${v.z.toFixed(PRECISION)}`
    )
  }

  // Sort so vertex ordering doesn't affect the hash
  triplets.sort()

  const raw = triplets.join('|')
  return sha256Hex(raw)
}

/**
 * Generate a combined fingerprint for a THREE.Group or Scene.
 *
 * Traverses all Mesh children, concatenates their individual fingerprints,
 * and hashes the result. Useful for collections or avatars made of multiple parts.
 */
export async function generateGroupFingerprint(
  group: THREE.Object3D
): Promise<string | null> {
  const parts: string[] = []

  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh
      // Sync version: we'll collect geometry references and process below
      parts.push(mesh.uuid)
    }
  })

  // Collect individual fingerprints for each unique geometry
  const geometries: THREE.BufferGeometry[] = []
  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      geometries.push((child as THREE.Mesh).geometry)
    }
  })

  const fingerprints = await Promise.all(geometries.map(generateFingerprint))
  const valid = fingerprints.filter(Boolean) as string[]

  if (valid.length === 0) return null

  valid.sort()
  return sha256Hex(valid.join('|'))
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(input)
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
}
