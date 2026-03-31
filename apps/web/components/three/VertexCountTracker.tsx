'use client'

import { useEffect, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { BufferGeometry, Mesh } from 'three'
import { useAvatarStore } from '@/lib/avatarStore'

/**
 * Sits inside the R3F Canvas. Recomputes the total vertex count across all
 * loaded bit meshes whenever the number of placed bits changes, and writes
 * the result to the avatar store so the Statistics panel can display it.
 *
 * We debounce the count to avoid running on every incremental load frame.
 */
export function VertexCountTracker() {
  const { scene } = useThree()
  const setVertexCount = useAvatarStore((s) => s.setVertexCount)
  const placedBitsLength = useAvatarStore((s) => s.placedBits.length)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    // Debounce: wait for models to finish loading after a bits-count change
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      let total = 0
      scene.traverse((obj) => {
        if ((obj as Mesh).isMesh) {
          const geo = (obj as Mesh).geometry as BufferGeometry
          if (geo?.attributes?.position) {
            total += geo.attributes.position.count
          }
        }
      })
      setVertexCount(total)
    }, 500)

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [placedBitsLength, scene, setVertexCount])

  return null
}
