'use client'

import { useState } from 'react'
import { getAllBits, type BitDefinition } from '@/lib/bitCatalog'
import { useAvatarStore } from '@/lib/avatarStore'

export default function BitLibrary() {
  const [selectedCategory, setSelectedCategory] = useState<string>('Temporary')
  const [searchQuery, setSearchQuery] = useState('')
  
  const categories = ['Temporary', 'Foundation', 'Joints', 'Plating', 'Specialized', 'Details']
  const allBits = getAllBits()
  const { selectBitForPlacement, selectedBitId } = useAvatarStore()
  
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
  
  return (
    <aside className="w-64 bg-gray-900 border-r border-gray-800 flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-gray-800">
        <h2 className="text-lg font-semibold text-white mb-3">Bit Library</h2>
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
                className={`aspect-square bg-gray-800 rounded border cursor-pointer transition-colors flex flex-col items-center justify-center p-2 ${
                  selectedBitId === bit.id
                    ? 'border-blue-500 bg-blue-900/20'
                    : 'border-gray-700 hover:border-blue-500'
                }`}
                title={bit.description}
              >
                {/* Placeholder for thumbnail - will show actual preview later */}
                <div className="w-12 h-12 bg-gray-700 rounded mb-2 flex items-center justify-center">
                  <span className="text-2xl">📦</span>
                </div>
                <span className="text-xs text-gray-300 text-center line-clamp-2">{bit.name}</span>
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
    </aside>
  )
}
