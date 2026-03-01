'use client'

import { useState, useEffect, useCallback } from 'react'
import { useUser } from '@clerk/nextjs'
import { getAllBits, loadUserBitsClient, type BitDefinition } from '@/lib/bitCatalog'
import { useAvatarStore } from '@/lib/avatarStore'
import BitUploadModal from './BitUploadModal'
import BitCollectionGrid from '../bits/BitCollectionGrid'
import SaveCollectionModal from '../bits/SaveCollectionModal'
import CollectionConflictOverlay, { type ConflictMode } from '../bits/CollectionConflictOverlay'
import PublishListingModal from '../marketplace/PublishListingModal'
import { toast } from 'sonner'
import {
  listCollections,
  saveSelectionAsCollection,
  applyCollection,
  deleteCollection,
  checkCollectionConflicts,
  invalidateCollectionsCache
} from '@/lib/bitCollectionManager'
import type { BitCollectionSummary } from '@/lib/bitCollectionSchema'

type LibraryView = 'bits' | 'collections'

interface BitLibraryProps {
  externalSearchQuery?: string
  onOpenUpload?: () => void
}

export default function BitLibrary({ externalSearchQuery, onOpenUpload }: BitLibraryProps = {}) {
  const { isSignedIn, user } = useUser()
  const [libraryView, setLibraryView] = useState<LibraryView>('bits')
  const [selectedCategory, setSelectedCategory] = useState<string>('Temporary')
  const [internalSearchQuery, setInternalSearchQuery] = useState('')
  const searchQuery = externalSearchQuery ?? internalSearchQuery
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [showSaveCollectionModal, setShowSaveCollectionModal] = useState(false)
  const [customBits, setCustomBits] = useState<BitDefinition[]>([])
  
  // Collection state
  const [collections, setCollections] = useState<BitCollectionSummary[]>([])
  const [collectionsLoading, setCollectionsLoading] = useState(false)
  const [conflictOverlay, setConflictOverlay] = useState<{
    collection: BitCollectionSummary
    conflictCount: number
    mirror?: 'leftToRight' | 'rightToLeft'
  } | null>(null)
  const [sellCollection, setSellCollection] = useState<BitCollectionSummary | null>(null)
  
  const categories = ['Temporary', 'Foundation', 'Joints', 'Plating', 'Specialized', 'Details']
  // Combine built-in bits with custom bits from state
  const allBits = [...getAllBits().filter(b => !b.isCustom), ...customBits]
  const { selectBitForPlacement, selectedBitId, startDraggingBit, stopDraggingBit, selectedInstanceIds, collectionConflictPreference, setCollectionConflictPreference } = useAvatarStore()
  
  // Load user bits on mount
  useEffect(() => {
    loadUserBitsClient().then(bits => setCustomBits(bits))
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
    }
  }, [libraryView, loadCollections])
  
  // Filter bits based on category and search
  const filteredBits = allBits.filter(bit => {
    const matchesCategory = selectedCategory === 'Temporary' || bit.category === selectedCategory.toLowerCase()
    const matchesSearch = bit.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          bit.description.toLowerCase().includes(searchQuery.toLowerCase())
    return matchesCategory && matchesSearch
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
  
  const handleUploadSuccess = async () => {
    // Refresh user bits from Supabase
    const freshBits = await loadUserBitsClient()
    setCustomBits(freshBits)
  }
  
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
    // Capture a thumbnail from the viewport before saving
    let thumbnail: string | null = null
    try {
      const { generateAvatarThumbnail } = await import('@/lib/thumbnailGenerator')
      thumbnail = await generateAvatarThumbnail({ size: 320 })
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
        {/* View Toggle: Bits / Collections */}
        <div className="flex gap-1 p-1 rounded-2xl border border-blue-100/60" style={{ background: 'rgba(239,246,255,0.5)' }}>
          <button
            onClick={() => setLibraryView('bits')}
            className={`flex-1 py-2 px-2 rounded-xl text-[11px] transition-all duration-200 ${
              libraryView === 'bits' ? 'tab-active' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            Bits
          </button>
          <button
            onClick={() => setLibraryView('collections')}
            className={`flex-1 py-2 px-2 rounded-xl text-[11px] transition-all duration-200 ${
              libraryView === 'collections' ? 'tab-active' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            Collections
          </button>
        </div>

        {libraryView === 'collections' && (
          <button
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
        
        {!externalSearchQuery && (
        <input
          type="text"
          placeholder={libraryView === 'bits' ? 'Search bits...' : 'Search collections...'}
          value={internalSearchQuery}
          onChange={(e) => setInternalSearchQuery(e.target.value)}
          className="w-full px-3 py-2 bg-white/60 text-slate-700 text-sm rounded-xl border border-blue-200 focus:border-blue-400 focus:outline-none"
        />
        )}
      </div>
      
      {/* Category Tabs (bits view only) */}
      {libraryView === 'bits' && (
        <div className="flex overflow-x-auto px-5 gap-1 pb-2 flex-shrink-0" style={{ scrollbarWidth: 'none' }}>
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded-full whitespace-nowrap transition-all flex-shrink-0 ${
                selectedCategory === cat
                  ? 'bg-blue-100/80 text-blue-700 border border-blue-200'
                  : 'text-slate-400 hover:text-slate-600 border border-transparent hover:border-blue-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}
      
      {/* Content */}
      <div className="flex-1 overflow-y-auto px-5 py-3">
        {libraryView === 'collections' ? (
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
          />
        ) : filteredBits.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-xs text-slate-400">No bits found</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {filteredBits.map(bit => (
              <div
                key={bit.id}
                onClick={() => handleBitClick(bit)}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/atomicrig-bit', bit.id)
                  e.dataTransfer.effectAllowed = 'copy'
                  // Create a small drag image (40x40)
                  const dragEl = document.createElement('div')
                  dragEl.style.cssText = 'width:40px;height:40px;border-radius:6px;background:#1e40af;display:flex;align-items:center;justify-content:center;color:white;font-size:20px;position:fixed;left:-100px;top:-100px;pointer-events:none;'
                  if (bit.thumbnailPath) {
                    const img = document.createElement('img')
                    img.src = bit.thumbnailPath
                    img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:6px;'
                    dragEl.appendChild(img)
                  } else {
                    dragEl.textContent = bit.isCustom ? '🔧' : '📦'
                  }
                  document.body.appendChild(dragEl)
                  e.dataTransfer.setDragImage(dragEl, 20, 20)
                  requestAnimationFrame(() => document.body.removeChild(dragEl))
                  startDraggingBit(bit.id)
                }}
                onDragEnd={() => {
                  stopDraggingBit()
                }}
                className={`part-preview aspect-square rounded-[28px] cursor-grab active:cursor-grabbing transition-all flex items-center justify-center overflow-hidden relative ${
                  selectedBitId === bit.id
                    ? 'ring-2 ring-blue-400 bg-blue-50/80'
                    : 'hover:scale-[1.03]'
                }`}
                title={`${bit.name} — drag onto the skeleton to place`}
              >
                {/* Thumbnail or placeholder */}
                {bit.thumbnailPath ? (
                  <img 
                    src={bit.thumbnailPath} 
                    alt={bit.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-4xl">{bit.isCustom ? '🔧' : '📦'}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      
      {/* Placement Mode Indicator */}
      {selectedBitId && (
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
      
      {/* Upload Modal */}
      <BitUploadModal
        open={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        onSuccess={handleUploadSuccess}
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
