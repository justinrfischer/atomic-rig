export default function PropertiesPanel() {
  return (
    <aside className="w-64 bg-gray-900 border-l border-gray-800 flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-gray-800">
        <h2 className="text-lg font-semibold text-white">Properties</h2>
      </div>
      
      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* No Selection State */}
        <div className="text-center text-gray-500 mt-8">
          <p className="text-sm">No bit selected</p>
          <p className="text-xs mt-2">Select a bit to edit its properties</p>
        </div>
        
        {/* Avatar Info Section (always visible) */}
        <div className="mt-auto pt-4 border-t border-gray-800 space-y-3">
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
              <span className="text-gray-300">0</span>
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
