import Navbar from '@/components/editor/Navbar'
import BitLibrary from '@/components/editor/BitLibrary'
import PropertiesPanel from '@/components/editor/PropertiesPanel'
import Viewport from '@/components/three/Viewport'

export default function Home() {
  return (
    <div className="w-screen h-screen flex flex-col bg-gray-950">
      {/* Top Navigation */}
      <Navbar />
      
      {/* Main Editor Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Sidebar - Bit Library */}
        <BitLibrary />
        
        {/* Center - 3D Viewport */}
        <Viewport />
        
        {/* Right Sidebar - Properties */}
        <PropertiesPanel />
      </div>
    </div>
  )
}
