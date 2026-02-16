'use client'

import { useState, useEffect, useCallback } from 'react'
import { useUser } from '@clerk/nextjs'
import { getAllBits, loadUserBitsClient, type BitDefinition } from '@/lib/bitCatalog'
import { useAvatarStore } from '@/lib/avatarStore'
import BitUploadModal from './BitUploadModal'
import BitCollectionGrid from '../bits/BitCollectionGrid'
import SaveCollectionModal from '../bits/SaveCollectionModal'
import CollectionConflictOverlay, { type ConflictMode } from '../bits/CollectionConflictOverlay'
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

export default function BitLibrary() {
  const { isSignedIn, user } = useUser()
  const [libraryView, setLibraryView] = useState<LibraryView>('bits')
  const [selectedCategory, setSelectedCategory] = useState<string>('Temporary')
  const [searchQuery, setSearchQuery] = useState('')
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
    await saveSelectionAsCollection(name, description, instanceIds, tags)
    invalidateCollectionsCache()
    await loadCollections()
    toast.success(`Saved collection "${name}" with ${instanceIds.length} bits`)
  }
  
  return (
    <aside className="w-64 bg-gray-900 border-r border-gray-800 flex flex-col relative">
      {/* Header */}
      <div className="p-4 border-b border-gray-800">
        <h2 className="text-lg font-semibold text-white mb-3">Bit Library</h2>
        
        {/* View Toggle: Bits / Collections */}
        <div className="flex gap-1 mb-3 bg-gray-800 rounded p-0.5">
          <button
            onClick={() => setLibraryView('bits')}
            className={`flex-1 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              libraryView === 'bits'
                ? 'bg-blue-600 text-white'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Bits
          </button>
          <button
            onClick={() => setLibraryView('collections')}
            className={`flex-1 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              libraryView === 'collections'
                ? 'bg-blue-600 text-white'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Collections
          </button>
        </div>

        {libraryView === 'bits' && (
          <button
            onClick={handleUploadClick}
            className="w-full mb-3 px-3 py-2 bg-blue-600 text-white text-sm rounded hover:bg-blue-700 transition-colors flex items-center justify-center space-x-2"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            <span>Upload Custom Bit</span>
          </button>
        )}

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
            className="w-full mb-3 px-3 py-2 bg-green-600 text-white text-sm rounded hover:bg-green-700 transition-colors flex items-center justify-center space-x-2"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
            </svg>
            <span>Save Selection ({selectedInstanceIds.size})</span>
          </button>
        )}
        
        <input
          type="text"
          placeholder={libraryView === 'bits' ? 'Search bits...' : 'Search collections...'}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full px-3 py-2 bg-gray-800 text-white text-sm rounded border border-gray-700 focus:border-blue-500 focus:outline-none"
        />
      </div>
      
      {/* Category Tabs (bits view only) */}
      {libraryView === 'bits' && (
        <div className="flex overflow-x-auto border-b border-gray-800 px-2">
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-2 text-xs whitespace-nowrap border-b-2 transition-colors ${
                selectedCategory === cat
                  ? 'text-white border-blue-500'
                  : 'text-gray-400 border-transparent hover:text-white hover:border-blue-500'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}
      
      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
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
            searchQuery={searchQuery}
          />
        ) : filteredBits.length === 0 ? (
          <div className="text-center text-gray-500 mt-8">
            <p className="text-sm">No bits found</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {filteredBits.map(bit => (
              <div
                key={bit.id}
                onClick={() => handleBitClick(bit)}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/robomill-bit', bit.id)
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
                className={`aspect-square bg-gray-800 rounded border cursor-grab active:cursor-grabbing transition-colors flex items-center justify-center overflow-hidden relative ${
                  selectedBitId === bit.id
                    ? 'border-blue-500 bg-blue-900/20'
                    : 'border-gray-700 hover:border-blue-500'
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
        <div className="p-3 bg-blue-900/30 border-t border-blue-700">
          <p className="text-xs text-blue-300 text-center">
            Click a joint to place bit
          </p>
          <button
            onClick={() => useAvatarStore.getState().cancelPlacement()}
            className="w-full mt-2 px-3 py-1.5 text-xs bg-gray-700 text-white rounded hover:bg-gray-600 transition-colors"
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
    </aside>
  )
}
