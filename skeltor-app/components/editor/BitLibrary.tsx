export default function BitLibrary() {
  const categories = ['Foundation', 'Joints', 'Plating', 'Specialized', 'Details']
  
  // Mock bit data for now
  const mockBits = [
    { id: 1, name: 'Cube Block', category: 'Foundation' },
    { id: 2, name: 'Rounded Block', category: 'Foundation' },
    { id: 3, name: 'Cylinder', category: 'Foundation' },
    { id: 4, name: 'Sphere', category: 'Foundation' },
    { id: 5, name: 'Hinge', category: 'Joints' },
    { id: 6, name: 'Ball Joint', category: 'Joints' },
  ]
  
  return (
    <aside className="w-64 bg-gray-900 border-r border-gray-800 flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-gray-800">
        <h2 className="text-lg font-semibold text-white mb-3">Bit Library</h2>
        <input
          type="text"
          placeholder="Search bits..."
          className="w-full px-3 py-2 bg-gray-800 text-white text-sm rounded border border-gray-700 focus:border-blue-500 focus:outline-none"
        />
      </div>
      
      {/* Category Tabs */}
      <div className="flex overflow-x-auto border-b border-gray-800 px-2">
        {categories.map(cat => (
          <button
            key={cat}
            className="px-3 py-2 text-xs text-gray-400 hover:text-white whitespace-nowrap border-b-2 border-transparent hover:border-blue-500 transition-colors"
          >
            {cat}
          </button>
        ))}
      </div>
      
      {/* Bit Grid */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="grid grid-cols-2 gap-3">
          {mockBits.map(bit => (
            <div
              key={bit.id}
              className="aspect-square bg-gray-800 rounded border border-gray-700 hover:border-blue-500 cursor-pointer transition-colors flex flex-col items-center justify-center p-2"
            >
              {/* Placeholder for thumbnail */}
              <div className="w-12 h-12 bg-gray-700 rounded mb-2" />
              <span className="text-xs text-gray-300 text-center">{bit.name}</span>
            </div>
          ))}
        </div>
      </div>
    </aside>
  )
}
