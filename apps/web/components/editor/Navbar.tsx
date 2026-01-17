export default function Navbar() {
  return (
    <nav className="h-14 bg-gray-950 border-b border-gray-800 flex items-center px-4">
      <div className="flex items-center gap-6">
        <h1 className="text-xl font-bold text-white">RoboMill</h1>
        
        <div className="flex items-center gap-4 text-sm">
          {/* File Menu */}
          <button className="text-gray-400 hover:text-white transition-colors">
            File
          </button>
          <button className="text-gray-400 hover:text-white transition-colors">
            Edit
          </button>
          <button className="text-gray-400 hover:text-white transition-colors">
            View
          </button>
          <button className="text-gray-400 hover:text-white transition-colors">
            Help
          </button>
        </div>
      </div>
      
      <div className="ml-auto flex items-center gap-4">
        <span className="text-sm text-gray-500">Avatar: Untitled</span>
        <button className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded transition-colors">
          Save
        </button>
        <button className="px-3 py-1 bg-gray-700 hover:bg-gray-600 text-white text-sm rounded transition-colors">
          Export
        </button>
      </div>
    </nav>
  )
}
