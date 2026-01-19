'use client'

import { useState } from 'react'
import { getAllMaterials, getMaterialsByCategory, type MaterialPreset } from '@/lib/materials'

// Mock data for loaded bits - will be replaced with Zustand store
interface LoadedBit {
  id: string
  name: string
  materialId: string
}

export default function PropertiesPanel() {
  // Mock state - will be replaced with Zustand
  // Note: materialId defaults to 'default' for new bits
  const [loadedBits, setLoadedBits] = useState<LoadedBit[]>([])
  const [selectedBitId, setSelectedBitId] = useState<string | null>(null)
  
  const selectedBit = loadedBits.find(bit => bit.id === selectedBitId)
  const materials = getAllMaterials()
  
  const handleMaterialChange = (bitId: string, materialId: string) => {
    setLoadedBits(bits => 
      bits.map(bit => 
        bit.id === bitId ? { ...bit, materialId } : bit
      )
    )
  }
  
  return (
    <aside className="w-64 bg-gray-900 border-l border-gray-800 flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-gray-800">
        <h2 className="text-lg font-semibold text-white">Properties</h2>
      </div>
      
      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        
        {/* Loaded Bits Section */}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-gray-400 uppercase">Loaded Bits</h3>
          
          {loadedBits.length === 0 ? (
            <div className="text-center text-gray-500 py-4">
              <p className="text-xs">No bits loaded</p>
            </div>
          ) : (
            <div className="space-y-2">
              {loadedBits.map(bit => (
                <div 
                  key={bit.id}
                  className={`p-3 rounded border cursor-pointer transition-colors ${
                    selectedBitId === bit.id 
                      ? 'bg-gray-800 border-blue-500' 
                      : 'bg-gray-850 border-gray-700 hover:border-gray-600'
                  }`}
                  onClick={() => setSelectedBitId(bit.id)}
                >
                  <div className="text-sm text-white font-medium">{bit.name}</div>
                  <div className="text-xs text-gray-500 mt-1">
                    Material: {materials.find(m => m.id === bit.materialId)?.name || 'Default'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        
        {/* Material Selector - shown when a bit is selected */}
        {selectedBit && (
          <div className="mt-6 space-y-3">
            <h3 className="text-sm font-semibold text-gray-400 uppercase">Material</h3>
            
            <div className="space-y-2">
              <label className="text-xs text-gray-500">Select Material</label>
              <select
                value={selectedBit.materialId}
                onChange={(e) => handleMaterialChange(selectedBit.id, e.target.value)}
                className="w-full px-3 py-2 bg-gray-800 text-white text-sm rounded border border-gray-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="default">Default (Original)</option>
                <optgroup label="Metals">
                  {getMaterialsByCategory('metal').map(mat => (
                    <option key={mat.id} value={mat.id}>{mat.name}</option>
                  ))}
                </optgroup>
                <optgroup label="Painted">
                  {getMaterialsByCategory('painted').map(mat => (
                    <option key={mat.id} value={mat.id}>{mat.name}</option>
                  ))}
                </optgroup>
                <optgroup label="Weathered">
                  {getMaterialsByCategory('weathered').map(mat => (
                    <option key={mat.id} value={mat.id}>{mat.name}</option>
                  ))}
                </optgroup>
                <optgroup label="Special">
                  {getMaterialsByCategory('special').map(mat => (
                    <option key={mat.id} value={mat.id}>{mat.name}</option>
                  ))}
                </optgroup>
              </select>
              
              {/* Material Preview */}
              <div className="text-xs text-gray-500 mt-2">
                {materials.find(m => m.id === selectedBit.materialId)?.description}
              </div>
            </div>
          </div>
        )}
        
        {/* Avatar Info Section (always visible at bottom) */}
        <div className="mt-8 pt-4 border-t border-gray-800 space-y-3">
          <div>
            <label className="text-xs text-gray-500 uppercase">Avatar Name</label>
            <input
              type="text"
              defaultValue="Untitled"
              className="w-full mt-1 px-3 py-2 bg-gray-800 text-white text-sm rounded border border-gray-700 focus:border-blue-500 focus:outline-none"
            />
          </div>
          
          <div className="text-xs text-gray-500 space-y-1">
            <div className="flex justify-between">
              <span>Bits:</span>
              <span className="text-gray-300">{loadedBits.length}</span>
            </div>
            <div className="flex justify-between">
              <span>Triangles:</span>
              <span className="text-gray-300">0</span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  )
}
