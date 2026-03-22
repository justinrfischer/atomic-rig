'use client'

import { useState, useEffect } from 'react'
import { getAllBits, loadUserBitsClient, getCategoryDefaultMaterial } from '@/lib/bitCatalog'
import type { MaterialChannels } from '@/lib/materialTypes'
import { generateThumbnail } from '@/lib/bitUpload'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type ItemType = 'catalog' | 'bit' | 'collection'

interface QueueItem {
  type: ItemType
  id: string
  name: string
  modelPath: string           // resolved model URL to render (empty string for collection items)
  defaultMaterial?: MaterialChannels  // applied to all meshes during thumbnail render
  /** For 'collection' items — full bit data for 3D render; falls back to mosaic if jointId absent */
  bits?: Array<{ bitId: string; jointId?: string; transform?: { position: [number, number, number]; rotation: [number, number, number]; scale: [number, number, number] } }>
}

interface CollectionRow {
  id: string
  name: string
  bitCount: number
  firstBitId?: string | null
  bitIds?: string[]
  /** Full bit instance data — present when the API is at the latest version */
  bits?: Array<{ bitId: string; jointId: string; transform: { position: [number, number, number]; rotation: [number, number, number]; scale: [number, number, number] } }>
}

interface ThumbnailResult extends QueueItem {
  status: 'success' | 'error'
  thumbnailUrl?: string
  uploadedUrl?: string
  error?: string
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function sectionLabel(type: ItemType) {
  if (type === 'catalog') return 'Catalog bits'
  if (type === 'bit')     return 'Admin bits (primitives etc.)'
  return 'Collections'
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function ThumbnailUpdaterClient() {
  const [queue,          setQueue]          = useState<QueueItem[]>([])
  const [results,        setResults]        = useState<ThumbnailResult[]>([])
  const [isLoading,      setIsLoading]      = useState(true)
  const [isGenerating,   setIsGenerating]   = useState(false)
  const [uploadToServer, setUploadToServer] = useState(true)
  const [currentIndex,   setCurrentIndex]   = useState(0)
  const [loadError,      setLoadError]      = useState<string | null>(null)

  // ── Build the full queue on mount ────────────────────────────────────────
  useEffect(() => {
    async function build() {
      setIsLoading(true)
      setLoadError(null)
      try {
        // 1. Fetch admin's own DB bits — also populates the loadUserBitsClient
        //    cache so getAllBits() sees them afterwards.
        await loadUserBitsClient()

        // 2. Static catalog bits (local, not from DB)
        const catalogItems: QueueItem[] = getAllBits()
          .filter(b => !b.isCustom)
          .map(b => ({
            type: 'catalog' as const,
            id: b.id,
            name: b.name,
            modelPath: b.modelPath,
            defaultMaterial: b.defaultMaterial ?? getCategoryDefaultMaterial(b.category),
          }))

        // 3. DB bits (admin-uploaded — primitives, etc.)
        const userBitItems: QueueItem[] = getAllBits()
          .filter(b => b.isCustom && b.modelPath)
          .map(b => ({
            type: 'bit' as const,
            id: b.id,
            name: b.name,
            modelPath: b.modelPath,
            defaultMaterial: b.defaultMaterial ?? getCategoryDefaultMaterial(b.category),
          }))

        // 4. Collections — use bit IDs to build the mosaic thumbnail
        const colRes = await fetch('/api/bit-collections')
        let collectionItems: QueueItem[] = []
        if (colRes.ok) {
          const { collections }: { collections: CollectionRow[] } = await colRes.json()

          for (const col of collections) {
            const ids = col.bitIds?.length
              ? col.bitIds
              : col.firstBitId ? [col.firstBitId] : []
            if (ids.length === 0) continue
            collectionItems.push({
              type: 'collection' as const,
              id: col.id,
              name: col.name,
              modelPath: '',
              // Use full bit data (jointId + transform) when available — enables 3D render.
              // Fall back to bitId-only array for older API responses.
              bits: col.bits?.length ? col.bits : ids.map(bitId => ({ bitId })),
            })
          }
        }

        setQueue([...catalogItems, ...userBitItems, ...collectionItems])
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Failed to load items')
      } finally {
        setIsLoading(false)
      }
    }
    build()
  }, [])

  // ── Generate + upload ────────────────────────────────────────────────────
  async function runSubset(items: QueueItem[]) {
    setIsGenerating(true)
    setResults([])
    setCurrentIndex(0)

    const newResults: ThumbnailResult[] = []
    const total = items.length

    for (let i = 0; i < total; i++) {
      const item = items[i]
      setCurrentIndex(i + 1)

      try {
        let thumbnailBlob: Blob
        let thumbnailUrl: string

        if (item.type === 'collection' && item.bits) {
          const { generateCollectionThumbnail } = await import('@/lib/thumbnailGenerator')
          const dataUrl = await generateCollectionThumbnail(item.bits, { width: 320, height: 180 })
          if (!dataUrl) throw new Error('generateCollectionThumbnail returned null')
          thumbnailUrl = dataUrl
          const fetchRes = await fetch(dataUrl)
          thumbnailBlob = await fetchRes.blob()
        } else {
          const modelRes = await fetch(item.modelPath)
          if (!modelRes.ok) throw new Error(`Model fetch failed: ${modelRes.statusText}`)
          const arrayBuffer = await modelRes.arrayBuffer()
          thumbnailBlob = await generateThumbnail(arrayBuffer, item.defaultMaterial)
          thumbnailUrl = URL.createObjectURL(thumbnailBlob)
        }

        let uploadedUrl: string | undefined

        if (uploadToServer) {
          let uploadRes: Response

          if (item.type === 'catalog') {
            const fd = new FormData()
            fd.append('bitId', item.id)
            fd.append('thumbnail', thumbnailBlob, `${item.id}.png`)
            uploadRes = await fetch('/api/update-catalog-thumbnails', { method: 'POST', body: fd })
            if (uploadRes.ok) {
              const d = await uploadRes.json()
              uploadedUrl = d.thumbnailPath
            }
          } else {
            const fd = new FormData()
            fd.append('type', item.type)
            fd.append('id', item.id)
            fd.append('thumbnail', thumbnailBlob, `${item.id}.png`)
            uploadRes = await fetch('/api/admin/upload-thumbnail', { method: 'POST', body: fd })
            if (uploadRes.ok) {
              const d = await uploadRes.json()
              uploadedUrl = d.url
            }
          }
        }

        newResults.push({ ...item, status: 'success', thumbnailUrl, uploadedUrl })
      } catch (err) {
        newResults.push({
          ...item,
          status: 'error',
          error: err instanceof Error ? err.message : 'Unknown error',
        })
      }

      setResults([...newResults])
    }

    setIsGenerating(false)
  }

  async function runGeneration() {
    return runSubset(queue)
  }

  async function runCollectionsOnly() {
    return runSubset(queue.filter(q => q.type === 'collection'))
  }

  function downloadThumbnail(url: string, name: string) {
    const a = document.createElement('a')
    a.href = url
    a.download = `${name.replace(/\s+/g, '-').toLowerCase()}-thumbnail.png`
    a.click()
  }

  function downloadAll() {
    results.forEach(r => {
      if (r.status === 'success' && r.thumbnailUrl) {
        setTimeout(() => downloadThumbnail(r.thumbnailUrl!, r.name), 100)
      }
    })
  }

  // ── Derived counts ───────────────────────────────────────────────────────
  const successCount  = results.filter(r => r.status === 'success').length
  const errorCount    = results.filter(r => r.status === 'error').length
  const uploadedCount = results.filter(r => r.uploadedUrl).length
  // progress is relative to the current subset being processed (not full queue)
  const runTotal = results.length > 0 ? results.length + (isGenerating ? 1 : 0) : queue.length
  const progress = runTotal > 0 ? Math.round((currentIndex / runTotal) * 100) : 0

  const allCollections = queue.filter(q => q.type === 'collection')

  const sections: ItemType[] = ['catalog', 'bit', 'collection']

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="space-y-8">
      {/* Controls card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-7 space-y-6">
        <div>
          <h2 className="font-black text-slate-900 text-lg mb-3">Queue</h2>
          {isLoading ? (
            <p className="text-sm text-slate-400">Loading items…</p>
          ) : loadError ? (
            <p className="text-sm text-red-500">{loadError}</p>
          ) : (
            <ul className="text-sm text-slate-500 space-y-1">
              <li>Catalog bits: <span className="font-semibold text-slate-800">{queue.filter(q => q.type === 'catalog').length}</span></li>
              <li>Admin bits (primitives etc.): <span className="font-semibold text-slate-800">{queue.filter(q => q.type === 'bit').length}</span></li>
              <li>
                Collections:{' '}
                <span className="font-semibold text-slate-800">{allCollections.length}</span>
              </li>
              <li className="pt-1 text-slate-700 font-semibold">Total: {queue.length}</li>
            </ul>
          )}
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={uploadToServer}
            onChange={e => setUploadToServer(e.target.checked)}
            disabled={isGenerating}
            className="w-4 h-4 accent-blue-600"
          />
          Upload thumbnails to Supabase &amp; update DB records
        </label>

        {/* Progress bar */}
        {isGenerating && (
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-slate-500">
              <span>Processing {currentIndex} / {queue.length}</span>
              <span>{progress}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-blue-500 rounded-full transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            onClick={runGeneration}
            disabled={isGenerating || isLoading || queue.length === 0}
            className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white px-5 py-2 rounded-xl text-sm font-semibold transition-colors"
          >
            {isGenerating
              ? `Generating… (${currentIndex}/${results.length + (isGenerating ? 1 : 0)})`
              : results.length > 0 ? 'Re-generate All' : 'Generate All Thumbnails'}
          </button>

          <button
            onClick={runCollectionsOnly}
            disabled={isGenerating || isLoading || queue.filter(q => q.type === 'collection').length === 0}
            className="bg-amber-500 hover:bg-amber-600 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white px-5 py-2 rounded-xl text-sm font-semibold transition-colors"
          >
            Collections Only ({allCollections.length})
          </button>

          {results.length > 0 && !isGenerating && (
            <button
              onClick={downloadAll}
              className="bg-slate-800 hover:bg-slate-700 text-white px-5 py-2 rounded-xl text-sm font-semibold transition-colors"
            >
              Download All ({successCount})
            </button>
          )}
        </div>
      </div>

      {/* Summary row */}
      {results.length > 0 && !isGenerating && (
        <div className="flex gap-4 text-sm flex-wrap">
          <span className="text-emerald-600 font-semibold">✓ {successCount} generated</span>
          {uploadToServer && <span className="text-blue-600 font-semibold">↑ {uploadedCount} uploaded</span>}
          {errorCount > 0 && <span className="text-red-500 font-semibold">✗ {errorCount} failed</span>}
        </div>
      )}

      {/* Results — one section per item type */}
      {results.length > 0 && sections.map(type => {
        const sectionResults = results.filter(r => r.type === type)
        if (sectionResults.length === 0) return null
        return (
          <div key={type}>
            <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-3">
              {sectionLabel(type)}{' '}
              <span className="text-slate-400 font-normal normal-case tracking-normal">
                ({sectionResults.filter(r => r.status === 'success').length}/{sectionResults.length})
              </span>
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {sectionResults.map(result => (
                <div
                  key={result.id}
                  className={`bg-white rounded-xl border overflow-hidden ${
                    result.status === 'error' ? 'border-red-200' : 'border-slate-200'
                  }`}
                >
                  {result.status === 'success' && result.thumbnailUrl ? (
                    <>
                      <div className={`${result.type === 'collection' ? 'aspect-video' : 'aspect-square'} bg-slate-900 relative`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={result.thumbnailUrl}
                          alt={result.name}
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div className="p-3 space-y-1.5">
                        <p className="text-xs font-semibold text-slate-800 truncate">{result.name}</p>
                        <p className="text-[11px] text-emerald-600">✓ Generated</p>
                        {result.uploadedUrl ? (
                          <a
                            href={result.uploadedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block text-[11px] text-blue-600 hover:underline truncate"
                          >
                            ↑ Uploaded ↗
                          </a>
                        ) : uploadToServer && (
                          <p className="text-[11px] text-amber-500">⚠ Upload failed</p>
                        )}
                        <button
                          onClick={() => downloadThumbnail(result.thumbnailUrl!, result.name)}
                          className="text-[11px] text-slate-500 hover:text-slate-800 underline"
                        >
                          Download
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="p-3 space-y-1">
                      <p className="text-xs font-semibold text-slate-800 truncate">{result.name}</p>
                      <p className="text-[11px] text-red-500">✗ Error</p>
                      <p className="text-[11px] text-slate-400 line-clamp-3">{result.error}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

