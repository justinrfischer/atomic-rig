'use client'

import { useState, useEffect } from 'react'
import { useUser } from '@clerk/nextjs'
import { getAllBits, loadUserBitsClient, type BitDefinition } from '@/lib/bitCatalog'
import { useAvatarStore } from '@/lib/avatarStore'
import BitUploadModal from './BitUploadModal'
import { toast } from 'sonner'

export default function BitLibrary() {
  const { isSignedIn, user } = useUser()
  const [selectedCategory, setSelectedCategory] = useState<string>('Temporary')
  const [searchQuery, setSearchQuery] = useState('')
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [customBits, setCustomBits] = useState<BitDefinition[]>([])
  
  const categories = ['Temporary', 'Foundation', 'Joints', 'Plating', 'Specialized', 'Details']
  // Combine built-in bits with custom bits from state
  const allBits = [...getAllBits().filter(b => !b.isCustom), ...customBits]
  const { selectBitForPlacement, selectedBitId, startDraggingBit, stopDraggingBit } = useAvatarStore()
  
  // Load user bits on mount
  useEffect(() => {
    loadUserBitsClient().then(bits => setCustomBits(bits))
  }, [])
  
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
  
  return (
    <aside className="w-64 bg-gray-900 border-r border-gray-800 flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-gray-800">
        <h2 className="text-lg font-semibold text-white mb-3">Bit Library</h2>
        
        {/* Upload Button */}
        <button
          onClick={handleUploadClick}
          className="w-full mb-3 px-3 py-2 bg-blue-600 text-white text-sm rounded hover:bg-blue-700 transition-colors flex items-center justify-center space-x-2"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          <span>Upload Custom Bit</span>
        </button>
        
        <input
          type="text"
          placeholder="Search bits..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full px-3 py-2 bg-gray-800 text-white text-sm rounded border border-gray-700 focus:border-blue-500 focus:outline-none"
        />
      </div>
      
      {/* Category Tabs */}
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
      
      {/* Bit Grid */}
      <div className="flex-1 overflow-y-auto p-4">
        {filteredBits.length === 0 ? (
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
    </aside>
  )
}
