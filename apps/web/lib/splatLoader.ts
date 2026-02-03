'use client'

import { useEffect, useState } from 'react'
import { SplatMesh } from '@sparkjsdev/spark'
import * as THREE from 'three'

/**
 * Cache for loaded splat meshes to avoid re-loading the same file
 * Key: URL/path to the splat file
 * Value: SplatMesh instance
 */
const splatCache = new Map<string, SplatMesh>()

/**
 * Hook to load Gaussian splat files using Spark's SplatMesh
 * Follows the pattern established by drei's useGLTF with caching support
 * 
 * @param url - Path to the splat file (.ply, .splat, .ksplat, .spz)
 * @returns SplatMesh instance or null if still loading
 * 
 * @example
 * const splatMesh = useSplatLoader('/models/environment/room.ply')
 * if (splatMesh) {
 *   return <primitive object={splatMesh} />
 * }
 */
export function useSplatLoader(url: string): SplatMesh | null {
  const [splatMesh, setSplatMesh] = useState<SplatMesh | null>(null)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    // Check cache first
    if (splatCache.has(url)) {
      console.log('[useSplatLoader] Loading from cache:', url)
      setSplatMesh(splatCache.get(url)!)
      return
    }

    console.log('[useSplatLoader] Loading splat file:', url)
    
    let cancelled = false
    
    // Create new SplatMesh with URL
    const mesh = new SplatMesh({
      url,
      onLoad: (loadedMesh) => {
        if (cancelled) return
        
        console.log('[useSplatLoader] Splat loaded successfully:', {
          url,
          numSplats: loadedMesh.numSplats,
          isInitialized: loadedMesh.isInitialized
        })
        
        // Cache the loaded mesh
        splatCache.set(url, loadedMesh)
        setSplatMesh(loadedMesh)
      }
    })

    // Wait for initialization
    mesh.initialized.then(() => {
      if (cancelled) return
      setSplatMesh(mesh)
    }).catch((err) => {
      if (cancelled) return
      console.error('[useSplatLoader] Failed to load splat:', url, err)
      setError(err)
    })

    // Cleanup function
    return () => {
      cancelled = true
    }
  }, [url])

  if (error) {
    throw error
  }

  return splatMesh
}

/**
 * Preload a splat file into the cache
 * Useful for loading splats before they're needed
 * 
 * @param url - Path to the splat file
 * @returns Promise that resolves with the loaded SplatMesh
 */
export async function preloadSplat(url: string): Promise<SplatMesh> {
  if (splatCache.has(url)) {
    return splatCache.get(url)!
  }

  return new Promise((resolve, reject) => {
    const mesh = new SplatMesh({
      url,
      onLoad: (loadedMesh) => {
        console.log('[preloadSplat] Preloaded splat:', url)
        splatCache.set(url, loadedMesh)
        resolve(loadedMesh)
      }
    })

    mesh.initialized.catch(reject)
  })
}

/**
 * Clear a specific splat from the cache or clear all cached splats
 * Also disposes of the SplatMesh to free memory
 * 
 * @param url - Optional URL to clear specific splat, omit to clear all
 */
export function clearSplatCache(url?: string): void {
  if (url) {
    const mesh = splatCache.get(url)
    if (mesh) {
      mesh.dispose()
      splatCache.delete(url)
      console.log('[clearSplatCache] Cleared splat:', url)
    }
  } else {
    splatCache.forEach((mesh, key) => {
      mesh.dispose()
      console.log('[clearSplatCache] Cleared splat:', key)
    })
    splatCache.clear()
  }
}
