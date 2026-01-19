'use client'

import { useAvatarStore } from '@/lib/avatarStore'
import { AutoSaveIndicator } from '@/components/ui/AutoSaveIndicator'

interface NavbarProps {
  isSaving?: boolean
  lastSaveTime?: Date | null
  storageUsage?: number
}

export default function Navbar({ isSaving = false, lastSaveTime = null, storageUsage = 0 }: NavbarProps) {
  const avatarName = useAvatarStore((state) => state.avatarName)
  const isDirty = useAvatarStore((state) => state.isDirty)
  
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
        {/* Avatar Name */}
        <span className="text-sm text-gray-300">
          {avatarName}
          {isDirty && <span className="text-orange-400 ml-1">•</span>}
        </span>
        
        {/* Auto-Save Status */}
        <AutoSaveIndicator
          isSaving={isSaving}
          lastSaveTime={lastSaveTime}
          storageUsage={storageUsage}
        />
        
        {/* Action Buttons */}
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
