'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useUser } from '@clerk/nextjs'
import { loadStarterBitsClient, loadUserBitsClient, loadPurchasedBitsClient, type BitDefinition } from '@/lib/bitCatalog'
import { useAvatarStore } from '@/lib/avatarStore'
import BitUploadModal from './BitUploadModal'
import BitEditorModal from './BitEditorModal'
import BitCollectionGrid from '../bits/BitCollectionGrid'
import SaveCollectionModal from '../bits/SaveCollectionModal'
import CollectionConflictOverlay, { type ConflictMode } from '../bits/CollectionConflictOverlay'
import PublishListingModal from '../marketplace/PublishListingModal'
import LibraryStore from './LibraryStore'
import { toast } from 'sonner'
import {
  listCollections,
  saveSelectionAsCollection,
  applyCollection,
  deleteCollection,
  checkCollectionConflicts,
  checkCollectionUpdates,
  invalidateCollectionsCache,
  type StaleCollectionUpdate,
} from '@/lib/bitCollectionManager'
import type { BitCollectionSummary } from '@/lib/bitCollectionSchema'
import type { AppliedCollectionRef } from '@/lib/avatarSchema'

import { BodyRegion, BODY_REGIONS, attachmentToRegion, matchesRegion } from '@/lib/constants/bodyRegions'

type LibraryView = 'my-bits' | 'store' | 'collections'

interface BitLibraryProps {
  externalSearchQuery?: string
  onOpenUpload?: () => void
  /** Called with true when the Marketplace (store) sub-tab is active */
  onStoreTabChange?: (isStore: boolean) => void
}

export default function BitLibrary({ externalSearchQuery, onOpenUpload, onStoreTabChange }: BitLibraryProps = {}) {
  const { isSignedIn, user } = useUser()
  const [libraryView, setLibraryView] = useState<LibraryView>('my-bits')
  const [selectedRegion, setSelectedRegion] = useState<BodyRegion>('All')
  const [internalSearchQuery, setInternalSearchQuery] = useState('')
  const searchQuery = externalSearchQuery ?? internalSearchQuery
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [showSaveCollectionModal, setShowSaveCollectionModal] = useState(false)
  const [editingBitId, setEditingBitId] = useState<string | null>(null)
  // Starter bits: admin-selected from /api/bits/catalog
  const [starterBits, setStarterBits] = useState<BitDefinition[]>([])
  const [starterBitsLoading, setStarterBitsLoading] = useState(true)
  // Starter collections: admin-selected from /api/bit-collections/catalog
  const [starterCollections, setStarterCollections] = useState<BitCollectionSummary[]>([])
  const [starterCollectionsLoading, setStarterCollectionsLoading] = useState(true)
  // Custom bits: user-uploaded + trial marketplace bits registered this session
  const [customBits, setCustomBits] = useState<BitDefinition[]>([])
  const [highlightedBitId, setHighlightedBitId] = useState<string | null>(null)
  const highlightedBitRef = useCallback((el: HTMLDivElement | null) => {
    if (el) {
      // Wait one frame for layout, then scroll the new bit into view
      requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))
    }
  }, [])
  // Purchased bits: marketplace bits whose payment is completed (persisted via Supabase)
  const [purchasedBits, setPurchasedBits] = useState<BitDefinition[]>([])
  
  // Collection state
  const [collections, setCollections] = useState<BitCollectionSummary[]>([])
  const [purchasedCollections, setPurchasedCollections] = useState<BitCollectionSummary[]>([])
  const [collectionsLoading, setCollectionsLoading] = useState(false)
  const [conflictOverlay, setConflictOverlay] = useState<{
    collection: BitCollectionSummary
    conflictCount: number
    mirror?: 'leftToRight' | 'rightToLeft'
  } | null>(null)
  const [sellCollection, setSellCollection] = useState<BitCollectionSummary | null>(null)

  // Collection update state: set of schema collectionIds with available updates
  const [staleUpdates, setStaleUpdates] = useState<Map<string, StaleCollectionUpdate>>(new Map())
  const dismissedUpdateIds = useRef(new Set<string>())
  
  // Uploaded bits (user's custom bits, excluding trial marketplace)
  const uploadedBits = customBits.filter(b => b.source !== 'marketplace')

  const { selectBitForPlacement, selectedBitId, startDraggingBit, stopDraggingBit, selectedInstanceIds, collectionConflictPreference, setCollectionConflictPreference, placedBits, appliedCollections, acceptCollectionUpdate } = useAvatarStore()

  // Cart badge: unpurchased marketplace bits currently on the avatar
  const unpurchasedCount = placedBits.filter(b => b.marketplaceItemId && !b.isPurchased).length
  
  // Load starter bits and starter collections once on mount — no auth needed.
  // Kept separate from the isSignedIn effect so Clerk's auth-state transition
  // (undefined → true) doesn't re-fire these public fetches and race against
  // the already-in-flight responses.
  useEffect(() => {
    let cancelled = false
    loadStarterBitsClient().then(bits => {
      if (!cancelled) { setStarterBits(bits); setStarterBitsLoading(false) }
    })
    fetch('/api/bit-collections/catalog')
      .then(r => r.ok ? r.json() : { collections: [] })
      .then(({ collections }) => {
        if (!cancelled) {
          setStarterCollections(Array.isArray(collections) ? collections : [])
          setStarterCollectionsLoading(false)
        }
      })
      .catch(() => { if (!cancelled) setStarterCollectionsLoading(false) })
    return () => { cancelled = true }
  }, [])

  // Load user and purchased bits whenever auth state is known.
  useEffect(() => {
    let cancelled = false
    loadUserBitsClient().then(bits => { if (!cancelled) setCustomBits(bits) })
    if (isSignedIn) {
      loadPurchasedBitsClient().then(bits => { if (!cancelled) setPurchasedBits(bits) })
    }
    return () => { cancelled = true }
  }, [isSignedIn])

  // Listen for purchases completed in another tab (e.g., marketplace → editor)
  // so bits and collections update without a full page reload (7.3)
  const refreshPurchasedCollections = useCallback(async () => {
    if (!isSignedIn) return
    try {
      const res = await fetch('/api/marketplace/purchases')
      if (!res.ok) return
      const { purchases } = await res.json()
      if (!Array.isArray(purchases)) return

      const collectionPurchases = purchases.filter(
        (p: any) => p.listing?.itemType === 'collection' && p.listing?.collectionId
      )

      const results = await Promise.allSettled(
        collectionPurchases.map(async (p: any) => {
          const r = await fetch(`/api/bit-collections/${p.listing.collectionId}`)
          if (!r.ok) return null
          const { collection } = await r.json()
          return collection as BitCollectionSummary | null
        })
      )

      const loaded = results
        .filter(
          (r): r is PromiseFulfilledResult<BitCollectionSummary> =>
            r.status === 'fulfilled' && r.value !== null
        )
        .map(r => r.value)

      setPurchasedCollections(loaded)
    } catch {
      // non-fatal
    }
  }, [isSignedIn])

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'atomicrig_purchase_broadcast' && isSignedIn) {
        loadPurchasedBitsClient().then(bits => setPurchasedBits(bits))
        refreshPurchasedCollections()
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [isSignedIn, refreshPurchasedCollections])
  
  // Listen for tourSwitchPanel events dispatched by OnboardingTour
  useEffect(() => {
    const handler = (e: Event) => {
      const { libraryView: view } = (e as CustomEvent<{ libraryView?: LibraryView }>).detail
      if (view) setLibraryView(view)
    }
    window.addEventListener('tourSwitchPanel', handler)
    return () => window.removeEventListener('tourSwitchPanel', handler)
  }, [])

  // Load collections when switching to collections view
  const loadCollections = useCallback(async () => {
    setCollectionsLoading(true)
    try {
      const data = await listCollections()
      setCollections(data)
    } catch {
      toast.error('Failed to load collections')
    } finally {
      setCollectionsLoading(false)
    }
  }, [])
  
  useEffect(() => {
    if (libraryView === 'collections') {
      loadCollections()
      if (isSignedIn) refreshPurchasedCollections()

      // Check for updates to any applied collections
      if (appliedCollections.length > 0) {
        checkCollectionUpdates(appliedCollections).then(stale => {
          const map = new Map<string, StaleCollectionUpdate>()
          for (const entry of stale) {
            if (!dismissedUpdateIds.current.has(entry.ref.collectionId)) {
              map.set(entry.ref.collectionId, entry)
            }
          }
          setStaleUpdates(map)
        }).catch(() => { /* silent fail */ })
      }
    }
  }, [libraryView, loadCollections, isSignedIn, refreshPurchasedCollections, appliedCollections])

  // Called by LibraryStore when a trial marketplace bit is ready to be placed
  const handleRegisterTrialBit = useCallback((bit: BitDefinition) => {
    setCustomBits(prev => {
      if (prev.find(b => b.id === bit.id)) return prev
      return [...prev, bit]
    })
  }, [])

  // Filter bits for the My Bits tab
  const filteredStarter = starterBits.filter(bit => {
    const regionMatch = matchesRegion(bit, selectedRegion)
    const searchMatch = bit.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                        bit.description.toLowerCase().includes(searchQuery.toLowerCase())
    return regionMatch && searchMatch
  })
  const filteredUploaded = uploadedBits.filter(bit => {
    const regionMatch = matchesRegion(bit, selectedRegion)
    const searchMatch = bit.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                        bit.description.toLowerCase().includes(searchQuery.toLowerCase())
    return regionMatch && searchMatch
  })
  const filteredPurchased = purchasedBits.filter(bit => {
    const regionMatch = matchesRegion(bit, selectedRegion)
    const searchMatch = bit.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                        bit.description.toLowerCase().includes(searchQuery.toLowerCase())
    return regionMatch && searchMatch
  })
  
  const handleBitClick = (bit: BitDefinition) => {
    selectBitForPlacement(bit.id)
  }

  const handleUploadClick = () => {
    if (!isSignedIn) {
      toast.error('Sign in required', {
        description: 'Please sign in to upload custom bits'
      })
      return
    }
    setShowUploadModal(true)
  }
  
  const handleUploadSuccess = async (newBitId: string) => {
    // Switch to My Bits tab and clear any region filter so the new bit is visible
    setLibraryView('my-bits')
    onStoreTabChange?.(false)
    setSelectedRegion('All')

    const freshBits = await loadUserBitsClient()
    setCustomBits(freshBits)

    // Highlight the newly uploaded bit using the id returned by the API
    setHighlightedBitId(newBitId)
    setTimeout(() => setHighlightedBitId(null), 4000)
  }

  // Stable ref so the event listener always calls the latest version without re-subscribing
  const handleUploadSuccessRef = useRef(handleUploadSuccess)
  handleUploadSuccessRef.current = handleUploadSuccess

  // Listen for uploads triggered by the EditorContent modal (footer "Import Custom Asset" button)
  useEffect(() => {
    const handler = (e: Event) => {
      const { bitId } = (e as CustomEvent<{ bitId: string }>).detail
      handleUploadSuccessRef.current(bitId)
    }
    window.addEventListener('bitUploaded', handler)
    return () => window.removeEventListener('bitUploaded', handler)
  }, [])

  // --- Collection handlers ---
  
  const handleApplyCollection = async (collection: BitCollectionSummary, mirror?: 'leftToRight' | 'rightToLeft') => {
    // Check for remembered preference
    if (collectionConflictPreference) {
      try {
        await applyCollection(collection.id, collectionConflictPreference, mirror)
        toast.success(`Applied "${collection.name}"`)
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Failed to apply collection')
      }
      return
    }

    // Check for conflicts
    // We need to fetch collection data to check conflicts — use the manager
    try {
      const response = await fetch(`/api/bit-collections/${collection.id}`)
      if (!response.ok) throw new Error('Failed to load collection')
      const { collection: fullCollection } = await response.json()
      const { conflictingBitCount } = checkCollectionConflicts(fullCollection.data.bits, mirror)
      
      if (conflictingBitCount > 0) {
        setConflictOverlay({ collection, conflictCount: conflictingBitCount, mirror })
      } else {
        await applyCollection(collection.id, 'add', mirror)
        toast.success(`Applied "${collection.name}"`)
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to apply collection')
    }
  }

  const handleConflictResolve = async (mode: ConflictMode, remember: boolean) => {
    if (!conflictOverlay) return
    
    if (remember) {
      setCollectionConflictPreference(mode)
    }
    
    try {
      await applyCollection(conflictOverlay.collection.id, mode, conflictOverlay.mirror)
      toast.success(`Applied "${conflictOverlay.collection.name}"`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to apply collection')
    } finally {
      setConflictOverlay(null)
    }
  }

  const handleAcceptUpdate = async (collection: BitCollectionSummary) => {
    const update = staleUpdates.get(collection.collectionId)
    if (!update) return
    try {
      const newRef: AppliedCollectionRef = {
        dbId: update.ref.dbId,
        collectionId: update.newData.collectionId,
        name: update.newData.name,
        snapshotLastModified: update.newData.lastModified,
        appliedAt: new Date().toISOString(),
        mirrored: update.ref.mirrored,
      }
      acceptCollectionUpdate(update.ref.collectionId, update.newData.bits, newRef)
      setStaleUpdates(prev => {
        const next = new Map(prev)
        next.delete(collection.collectionId)
        return next
      })
      toast.success(`Updated "${collection.name}"`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to update collection')
    }
  }

  const handleDismissUpdate = (collection: BitCollectionSummary) => {
    dismissedUpdateIds.current.add(collection.collectionId)
    setStaleUpdates(prev => {
      const next = new Map(prev)
      next.delete(collection.collectionId)
      return next
    })
  }

  const handleDeleteCollection = async (collection: BitCollectionSummary) => {
    if (!confirm(`Delete collection "${collection.name}"?`)) return
    try {
      await deleteCollection(collection.id)
      invalidateCollectionsCache()
      setCollections(prev => prev.filter(c => c.id !== collection.id))
      toast.success(`Deleted "${collection.name}"`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete collection')
    }
  }

  const handleSaveCollection = async (name: string, description: string, tags: string[]) => {
    const instanceIds = Array.from(selectedInstanceIds)
    if (instanceIds.length === 0) {
      throw new Error('No bits selected. Select bits in the outliner first.')
    }
    // Generate a composite thumbnail showing every bit in the collection
    let thumbnail: string | null = null
    try {
      const selectedBits = instanceIds
        .map(id => placedBits.find(b => b.id === id))
        .filter((b): b is NonNullable<typeof b> => Boolean(b))
      const { generateCollectionThumbnail } = await import('@/lib/thumbnailGenerator')
      thumbnail = await generateCollectionThumbnail(selectedBits, { width: 320, height: 180 })
    } catch {
      // thumbnail stays null — non-fatal
    }
    await saveSelectionAsCollection(name, description, instanceIds, tags, thumbnail)
    invalidateCollectionsCache()
    await loadCollections()
    toast.success(`Saved collection "${name}" with ${instanceIds.length} bits`)
  }
  
  return (
    <div className="flex flex-col h-full overflow-hidden relative">
      <div className="px-5 pt-2 pb-3 flex-shrink-0">
        {/* View Toggle: My Bits / Store / Collections */}
        <div className="flex gap-1 p-1 rounded-2xl border border-blue-100/60" style={{ background: 'rgba(239,246,255,0.5)' }}>
          <button
            onClick={() => { setLibraryView('my-bits'); onStoreTabChange?.(false) }}
            className={`flex-1 py-2 px-1 rounded-xl text-[10px] transition-all duration-200 ${
              libraryView === 'my-bits' ? 'tab-active' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            My Bits
          </button>
          <button
            onClick={() => { setLibraryView('store'); onStoreTabChange?.(true) }}
            className={`flex-1 py-2 px-1 rounded-xl text-[10px] transition-all duration-200 relative ${
              libraryView === 'store' ? 'tab-active' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            Marketplace
            {unpurchasedCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-amber-500 text-white text-[8px] font-bold rounded-full flex items-center justify-center">
                {unpurchasedCount}
              </span>
            )}
          </button>
          <button
            data-tour="collections-tab"
            onClick={() => { setLibraryView('collections'); onStoreTabChange?.(false) }}
            className={`flex-1 py-2 px-1 rounded-xl text-[10px] transition-all duration-200 ${
              libraryView === 'collections' ? 'tab-active' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            Bit Collections
          </button>
        </div>

        {/* Collections: Save selection button */}
        {libraryView === 'collections' && (
          <button
            data-tour="save-collection-btn"
            onClick={() => {
              if (!isSignedIn) {
                toast.error('Sign in required', { description: 'Please sign in to save collections' })
                return
              }
              if (selectedInstanceIds.size === 0) {
                toast.error('No bits selected', { description: 'Select bits in the outliner first (Ctrl+Click or right-click a bone)' })
                return
              }
              setShowSaveCollectionModal(true)
            }}
            className="mt-2.5 w-full py-2.5 rounded-2xl text-[11px] font-semibold flex items-center justify-center gap-2 transition-all border border-blue-200/50 hover:border-blue-300 text-indigo-700"
            style={{ background: 'rgba(59,130,246,0.08)' }}
          >
            <svg className="w-3.5 h-3.5 neon-icon-sm" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
            </svg>
            Save Selection ({selectedInstanceIds.size})
          </button>
        )}

        {/* Search input for My Bits and Collections */}
        {libraryView !== 'store' && !externalSearchQuery && (
          <input
            type="text"
            placeholder={libraryView === 'my-bits' ? 'Search bits...' : 'Search collections...'}
            value={internalSearchQuery}
            onChange={e => setInternalSearchQuery(e.target.value)}
            className="mt-2.5 w-full px-3 py-2 bg-white/60 text-slate-700 text-sm rounded-xl border border-blue-200 focus:border-blue-400 focus:outline-none"
          />
        )}
      </div>

      {/* ── STORE TAB ─────────────────────────────────────────────────────── */}
      {libraryView === 'store' && (
        <LibraryStore onRegisterBit={handleRegisterTrialBit} />
      )}

      {/* ── MY BITS TAB ───────────────────────────────────────────────────── */}
      {libraryView === 'my-bits' && (
        <>
          {/* Body-region pills */}
          <div className="flex overflow-x-auto px-5 gap-1 pb-2 flex-shrink-0" style={{ scrollbarWidth: 'none' }}>
            {BODY_REGIONS.map(r => (
              <button
                key={r.id || 'all'}
                onClick={() => setSelectedRegion(r.label)}
                className={`px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded-full whitespace-nowrap transition-all flex-shrink-0 ${
                  selectedRegion === r.label
                    ? 'bg-blue-100/80 text-blue-700 border border-blue-200'
                    : 'text-slate-400 hover:text-slate-600 border border-transparent hover:border-blue-100'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto px-5 py-3 space-y-5">
            {/* Starter Set section */}
            <div>
              <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 mb-2">Starter Set</p>
              {starterBitsLoading ? (
                <div className="grid grid-cols-2 gap-3">
                  {[0, 1, 2, 3].map(i => (
                    <div key={i} className="aspect-square rounded-[28px] bg-slate-100 animate-pulse" />
                  ))}
                </div>
              ) : filteredStarter.length === 0 ? (
                <p className="text-[10px] text-slate-400 py-2">
                  {selectedRegion === 'All' ? 'No starter bits yet' : `No starter bits for ${selectedRegion}`}
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {filteredStarter.map(bit => (
                    <div
                      key={bit.id}
                      onClick={() => handleBitClick(bit)}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/atomicrig-bit', bit.id)
                        e.dataTransfer.effectAllowed = 'copy'
                        const dragEl = document.createElement('div')
                        dragEl.style.cssText = 'width:40px;height:40px;border-radius:6px;background:#1e40af;display:flex;align-items:center;justify-content:center;color:white;font-size:20px;position:fixed;left:-100px;top:-100px;pointer-events:none;'
                        if (bit.thumbnailPath) {
                          const img = document.createElement('img')
                          img.src = bit.thumbnailPath
                          img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:6px;'
                          dragEl.appendChild(img)
                        } else {
                          dragEl.textContent = '📦'
                        }
                        document.body.appendChild(dragEl)
                        e.dataTransfer.setDragImage(dragEl, 20, 20)
                        requestAnimationFrame(() => document.body.removeChild(dragEl))
                        startDraggingBit(bit.id)
                      }}
                      onDragEnd={() => stopDraggingBit()}
                      className={`group part-preview aspect-square rounded-[28px] cursor-grab active:cursor-grabbing transition-all flex items-center justify-center overflow-hidden relative ${
                        selectedBitId === bit.id ? 'ring-2 ring-blue-400 bg-blue-50/80' : 'hover:scale-[1.03]'
                      }`}
                      title={`${bit.name} — drag onto the skeleton to place`}
                    >
                      {bit.thumbnailPath ? (
                        <img src={bit.thumbnailPath} alt={bit.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-4xl">📦</span>
                      )}
                      {(user?.publicMetadata as any)?.role === 'admin' && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setEditingBitId(bit.id) }}
                          className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-blue-500/80 hover:bg-blue-500 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-sm z-10"
                          title="Edit bit"
                        >
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* My Uploads section */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400">My Uploads</p>
                <button
                  data-tour="upload-bit-btn"
                  onClick={() => {
                    if (!isSignedIn) {
                      toast.error('Sign in required', { description: 'Please sign in to upload custom bits' })
                      return
                    }
                    setShowUploadModal(true)
                  }}
                  className="text-[9px] font-semibold text-blue-500 hover:text-blue-700 transition-colors"
                >
                  + Upload
                </button>
              </div>
              {filteredUploaded.length === 0 ? (
                <button
                  onClick={() => {
                    if (!isSignedIn) {
                      toast.error('Sign in required', { description: 'Please sign in to upload custom bits' })
                      return
                    }
                    setShowUploadModal(true)
                  }}
                  className="w-full py-6 border-2 border-dashed border-slate-200 rounded-2xl text-xs text-slate-400 hover:border-blue-200 hover:text-blue-400 transition-colors"
                >
                  Upload your first bit
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {filteredUploaded.map(bit => (
                    <div
                      key={bit.id}
                      ref={bit.id === highlightedBitId ? highlightedBitRef : undefined}
                      onClick={() => handleBitClick(bit)}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/atomicrig-bit', bit.id)
                        e.dataTransfer.effectAllowed = 'copy'
                        const dragEl = document.createElement('div')
                        dragEl.style.cssText = 'width:40px;height:40px;border-radius:6px;background:#1e40af;display:flex;align-items:center;justify-content:center;color:white;font-size:20px;position:fixed;left:-100px;top:-100px;pointer-events:none;'
                        if (bit.thumbnailPath) {
                          const img = document.createElement('img')
                          img.src = bit.thumbnailPath
                          img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:6px;'
                          dragEl.appendChild(img)
                        } else {
                          dragEl.textContent = '🔧'
                        }
                        document.body.appendChild(dragEl)
                        e.dataTransfer.setDragImage(dragEl, 20, 20)
                        requestAnimationFrame(() => document.body.removeChild(dragEl))
                        startDraggingBit(bit.id)
                      }}
                      onDragEnd={() => stopDraggingBit()}
                      className={`group part-preview aspect-square rounded-[28px] cursor-grab active:cursor-grabbing transition-all flex items-center justify-center overflow-hidden relative ${
                        selectedBitId === bit.id
                          ? 'ring-2 ring-blue-400 bg-blue-50/80'
                          : bit.id === highlightedBitId
                            ? 'ring-[3px] ring-emerald-400 ring-offset-1 animate-pulse'
                            : 'hover:scale-[1.03]'
                      }`}
                      title={`${bit.name} — drag onto the skeleton to place`}
                    >
                      {bit.thumbnailPath ? (
                        <img src={bit.thumbnailPath} alt={bit.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-4xl">🔧</span>
                      )}
                      {bit.id === highlightedBitId && (
                        <span className="absolute top-1.5 right-1.5 text-[8px] font-bold bg-emerald-500 text-white px-1.5 py-0.5 rounded-full leading-none pointer-events-none">
                          NEW
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setEditingBitId(bit.id) }}
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-blue-500/80 hover:bg-blue-500 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-sm z-10"
                        title="Edit bit"
                      >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Purchased section */}
            <div>
              <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 mb-2">Purchased</p>
              {purchasedBits.length === 0 ? (
                <div
                  className="w-full py-5 rounded-2xl text-center border border-slate-200/60 cursor-pointer hover:border-blue-200 transition-colors"
                  style={{ background: 'rgba(248,250,252,0.8)' }}
                  onClick={() => setLibraryView('store')}
                >
                  <p className="text-[10px] text-slate-500 font-medium">Browse the Marketplace</p>
                  <p className="text-[9px] text-slate-400 mt-0.5">Purchased bits appear here</p>
                </div>
              ) : filteredPurchased.length === 0 ? (
                <p className="text-[10px] text-slate-400 py-2">No purchased bits in this region</p>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {filteredPurchased.map(bit => (
                    <div
                      key={bit.id}
                      onClick={() => handleBitClick(bit)}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/atomicrig-bit', bit.id)
                        e.dataTransfer.effectAllowed = 'copy'
                        const dragEl = document.createElement('div')
                        dragEl.style.cssText = 'width:40px;height:40px;border-radius:6px;background:#1e40af;display:flex;align-items:center;justify-content:center;color:white;font-size:20px;position:fixed;left:-100px;top:-100px;pointer-events:none;'
                        if (bit.thumbnailPath) {
                          const img = document.createElement('img')
                          img.src = bit.thumbnailPath
                          img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:6px;'
                          dragEl.appendChild(img)
                        } else {
                          dragEl.textContent = '🛒'
                        }
                        document.body.appendChild(dragEl)
                        e.dataTransfer.setDragImage(dragEl, 20, 20)
                        requestAnimationFrame(() => document.body.removeChild(dragEl))
                        startDraggingBit(bit.id)
                      }}
                      onDragEnd={() => stopDraggingBit()}
                      className={`part-preview aspect-square rounded-[28px] cursor-grab active:cursor-grabbing transition-all flex items-center justify-center overflow-hidden relative ${
                        selectedBitId === bit.id ? 'ring-2 ring-blue-400 bg-blue-50/80' : 'hover:scale-[1.03]'
                      }`}
                      title={`${bit.name} — purchased`}
                    >
                      {bit.thumbnailPath ? (
                        <img src={bit.thumbnailPath} alt={bit.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-4xl">🛒</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Empty state — only show when not loading and nothing at all is visible */}
            {!starterBitsLoading && filteredStarter.length === 0 && filteredUploaded.length === 0 && filteredPurchased.length === 0 && (
              <div className="text-center py-8">
                <p className="text-xs text-slate-400">No bits found</p>
              </div>
            )}
          </div>

          {/* Placement Mode Indicator */}
          {selectedBitId && !selectedBitId.startsWith('mkt-trial-') && (
            <div className="px-5 py-3 border-t border-blue-100/50 flex-shrink-0">
              <p className="text-[11px] text-blue-600 text-center font-semibold mb-2">Click a joint to place bit</p>
              <button
                onClick={() => useAvatarStore.getState().cancelPlacement()}
                className="w-full py-2 text-xs text-slate-500 rounded-2xl border border-slate-200 hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
            </div>
          )}
        </>
      )}

      {/* ── COLLECTIONS TAB ───────────────────────────────────────────────── */}
      {libraryView === 'collections' && (
        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-5">

          {/* Starter Set collections */}
          <div>
            <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 mb-2">Starter Set</p>
            {starterCollectionsLoading ? (
              <div className="space-y-2">
                {[0, 1].map(i => (
                  <div key={i} className="h-16 rounded-2xl bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : starterCollections.length === 0 ? (
              <p className="text-[10px] text-slate-400 py-2">No starter collections yet</p>
            ) : (
              <BitCollectionGrid
                collections={starterCollections}
                loading={false}
                onApply={(c) => handleApplyCollection(c)}
                onMirrorApply={(c) => {
                  const dir = c.rootBone.startsWith('Left') ? 'leftToRight' : 'rightToLeft'
                  handleApplyCollection(c, dir)
                }}
                searchQuery={searchQuery}
              />
            )}
          </div>

          {/* My Collections */}
          <div>
            <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 mb-2">My Collections</p>
            <BitCollectionGrid
              collections={collections}
              loading={collectionsLoading}
              onApply={(c) => handleApplyCollection(c)}
              onMirrorApply={(c) => {
                const dir = c.rootBone.startsWith('Left') ? 'leftToRight' : 'rightToLeft'
                handleApplyCollection(c, dir)
              }}
              onDelete={handleDeleteCollection}
              onSell={isSignedIn ? setSellCollection : undefined}
              searchQuery={searchQuery}
              staleCollectionIds={staleUpdates.size > 0 ? new Set(staleUpdates.keys()) : undefined}
              onAcceptUpdate={handleAcceptUpdate}
              onDismissUpdate={handleDismissUpdate}
            />
          </div>

          {/* Purchased Bit Collections — from marketplace purchases */}
          {purchasedCollections.length > 0 && (
            <div className="mt-4">
              <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 mb-2">Purchased Bit Collections</p>
              <BitCollectionGrid
                collections={purchasedCollections}
                loading={false}
                onApply={(c) => handleApplyCollection(c)}
                onMirrorApply={(c) => {
                  const dir = c.rootBone.startsWith('Left') ? 'leftToRight' : 'rightToLeft'
                  handleApplyCollection(c, dir)
                }}
                isPurchased
                searchQuery={searchQuery}
              />
            </div>
          )}
        </div>
      )}

      {/* Upload Modal */}
      <BitUploadModal
        open={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        onSuccess={handleUploadSuccess}
      />

      {/* Edit Bit Modal */}
      <BitEditorModal
        bitId={editingBitId}
        onClose={() => setEditingBitId(null)}
        onSaved={() => {
          loadUserBitsClient().then((bits) => setCustomBits(bits)).catch(() => {})
        }}
      />

      {/* Save Collection Modal */}
      <SaveCollectionModal
        open={showSaveCollectionModal}
        onClose={() => setShowSaveCollectionModal(false)}
        onSave={handleSaveCollection}
        bitCount={selectedInstanceIds.size}
      />

      {/* Conflict Overlay */}
      {conflictOverlay && (
        <CollectionConflictOverlay
          collectionName={conflictOverlay.collection.name}
          conflictCount={conflictOverlay.conflictCount}
          onResolve={handleConflictResolve}
          onCancel={() => setConflictOverlay(null)}
        />
      )}

      {/* Sell Collection Modal */}
      {sellCollection && (
        <PublishListingModal
          itemId={sellCollection.id}
          itemType="collection"
          defaultTitle={sellCollection.name}
          onClose={() => setSellCollection(null)}
          onPublished={() => {
            toast.success('Collection listed!', {
              description: `"${sellCollection.name}" is now pending review.`
            })
            setSellCollection(null)
          }}
        />
      )}
    </div>
  )
}
