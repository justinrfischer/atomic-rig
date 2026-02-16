'use client'

import { useState } from 'react'
import { useAvatarStore, type SceneObjectType, type OutlinerViewMode } from '@/lib/avatarStore'
import { getBit } from '@/lib/bitCatalog'
import { getActiveSkeleton, getAllBoneNames } from '@/lib/skeleton'
import { getBitsOnSubtree } from '@/lib/bitCollectionManager'
import { SELECTION_CONFIG } from '@/lib/selectionConfig'
import SaveCollectionModal from '../bits/SaveCollectionModal'
import { saveSelectionAsCollection, invalidateCollectionsCache } from '@/lib/bitCollectionManager'
import { toast } from 'sonner'
import { 
  ChevronRight, 
  ChevronDown, 
  ChevronUp,
  Eye, 
  EyeOff, 
  Lock, 
  Unlock,
  Search,
  List,
  Network,
  Box,
  Bone as BoneIcon,
  User,
  Trash2,
  Copy,
  Repeat
} from 'lucide-react'

/**
 * Context Menu Component
 */
function ContextMenu({
  x,
  y,
  objectId,
  objectType,
  onClose,
  onSaveSubtreeAsCollection
}: {
  x: number
  y: number
  objectId: string
  objectType: SceneObjectType
  onClose: () => void
  onSaveSubtreeAsCollection?: (boneName: string) => void
}) {
  const {
    removeBit,
    toggleObjectVisibility,
    toggleObjectLock,
    mirrorBit,
    duplicateBit,
    isObjectHidden,
    isObjectLocked,
    selectBitsByBoneSubtree
  } = useAvatarStore()
  
  const isHidden = isObjectHidden(objectId)
  const isLocked = isObjectLocked(objectId)
  
  const handleAction = (action: () => void) => {
    action()
    onClose()
  }
  
  const handleDuplicate = () => {
    duplicateBit(objectId)
    onClose()
  }
  
  // Show bone context menu for bones
  if (objectType === 'bone') {
    return (
      <>
        <div className="fixed inset-0 z-40" onClick={onClose} />
        <div
          className="fixed z-50 bg-gray-800 border border-gray-700 rounded shadow-lg py-1 min-w-[180px]"
          style={{ left: x, top: y }}
        >
          <button
            onClick={() => handleAction(() => selectBitsByBoneSubtree(objectId))}
            className="w-full px-3 py-1.5 text-left text-sm text-gray-300 hover:bg-gray-700 flex items-center gap-2"
          >
            <Box className="w-4 h-4" />
            Select Subtree Bits
          </button>
          
          {onSaveSubtreeAsCollection && (
            <>
              <div className="h-px bg-gray-700 my-1" />
              <button
                onClick={() => {
                  onSaveSubtreeAsCollection(objectId)
                  onClose()
                }}
                className="w-full px-3 py-1.5 text-left text-sm text-green-400 hover:bg-gray-700 flex items-center gap-2"
              >
                <Copy className="w-4 h-4" />
                Save as Collection
              </button>
            </>
          )}
        </div>
      </>
    )
  }
  
  if (objectType !== 'bit') {
    return null
  }
  
  return (
    <>
      <div
        className="fixed inset-0 z-40"
        onClick={onClose}
      />
      
      <div
        className="fixed z-50 bg-gray-800 border border-gray-700 rounded shadow-lg py-1 min-w-[160px]"
        style={{ left: x, top: y }}
      >
        <button
          onClick={() => handleAction(() => toggleObjectVisibility(objectId))}
          className="w-full px-3 py-1.5 text-left text-sm text-gray-300 hover:bg-gray-700 flex items-center gap-2"
        >
          {isHidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          {isHidden ? 'Show' : 'Hide'}
        </button>
        
        <button
          onClick={() => handleAction(() => toggleObjectLock(objectId))}
          className="w-full px-3 py-1.5 text-left text-sm text-gray-300 hover:bg-gray-700 flex items-center gap-2"
        >
          {isLocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
          {isLocked ? 'Unlock' : 'Lock'}
        </button>
        
        <div className="h-px bg-gray-700 my-1" />
        
        <button
          onClick={handleDuplicate}
          className="w-full px-3 py-1.5 text-left text-sm text-gray-300 hover:bg-gray-700 flex items-center gap-2"
        >
          <Copy className="w-4 h-4" />
          Duplicate
        </button>
        
        <button
          onClick={() => handleAction(() => mirrorBit(objectId, 'leftToRight', true))}
          className="w-full px-3 py-1.5 text-left text-sm text-gray-300 hover:bg-gray-700 flex items-center gap-2"
        >
          <Repeat className="w-4 h-4" />
          Mirror L to R
        </button>
        
        <button
          onClick={() => handleAction(() => mirrorBit(objectId, 'rightToLeft', true))}
          className="w-full px-3 py-1.5 text-left text-sm text-gray-300 hover:bg-gray-700 flex items-center gap-2"
        >
          <Repeat className="w-4 h-4" />
          Mirror R to L
        </button>
        
        <div className="h-px bg-gray-700 my-1" />
        
        <button
          onClick={() => handleAction(() => {
            if (confirm('Delete this bit?')) {
              removeBit(objectId)
            }
          })}
          className="w-full px-3 py-1.5 text-left text-sm text-red-400 hover:bg-gray-700 flex items-center gap-2"
        >
          <Trash2 className="w-4 h-4" />
          Delete
        </button>
      </div>
    </>
  )
}

/**
 * Tree Node Component
 */
function TreeNode({
  id,
  type,
  label,
  icon: Icon,
  isSelected,
  isExpanded,
  hasChildren,
  level = 0,
  isMultiSelected = false,
  onSelect,
  onToggleExpand,
  onContextMenu,
  isDragOver,
  onDragOver,
  onDragLeave,
  onDrop,
  children
}: {
  id: string
  type: SceneObjectType
  label: string
  icon: any
  isSelected: boolean
  isExpanded: boolean
  hasChildren: boolean
  level?: number
  isMultiSelected?: boolean
  onSelect: (e: React.MouseEvent) => void
  onToggleExpand: () => void
  onContextMenu: (e: React.MouseEvent) => void
  isDragOver?: boolean
  onDragOver?: (e: React.DragEvent) => void
  onDragLeave?: (e: React.DragEvent) => void
  onDrop?: (e: React.DragEvent) => void
  children?: React.ReactNode
}) {
  const { 
    isObjectHidden, 
    isObjectLocked,
    toggleObjectVisibility,
    toggleObjectLock,
    removeBit
  } = useAvatarStore()
  
  const isHidden = isObjectHidden(id)
  const isLocked = isObjectLocked(id)
  
  return (
    <div>
      <div
        className={`flex items-center gap-1 px-2 py-1 hover:bg-gray-800/50 cursor-pointer group ${
          isSelected ? SELECTION_CONFIG.outliner.primaryBg + ' ' + SELECTION_CONFIG.outliner.primaryHover : ''
        } ${
          isMultiSelected && !isSelected ? SELECTION_CONFIG.outliner.secondaryBg + ' ' + SELECTION_CONFIG.outliner.secondaryHover : ''
        } ${
          isDragOver ? 'bg-green-600/30 outline outline-1 outline-green-500/50' : ''
        }`}
        style={{ paddingLeft: `${level * 16 + 8}px` }}
        onClick={(e) => onSelect(e)}
        onContextMenu={onContextMenu}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        {/* Expand/Collapse */}
        <div className="w-4 h-4 flex items-center justify-center">
          {hasChildren && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                onToggleExpand()
              }}
              className="hover:bg-gray-700 rounded"
            >
              {isExpanded ? (
                <ChevronDown className="w-3 h-3 text-gray-400" />
              ) : (
                <ChevronRight className="w-3 h-3 text-gray-400" />
              )}
            </button>
          )}
        </div>
        
        {/* Icon */}
        <Icon className={`w-4 h-4 ${
          type === 'bit' ? 'text-orange-400' :
          type === 'bone' ? 'text-blue-400' :
          type === 'avatar' ? 'text-green-400' :
          'text-gray-400'
        }`} />
        
        {/* Label */}
        <span className={`flex-1 text-sm ${
          isHidden ? 'text-gray-600 line-through' : 'text-gray-300'
        }`}>
          {label}
        </span>
        
        {/* Actions */}
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={(e) => {
              e.stopPropagation()
              toggleObjectVisibility(id)
            }}
            className="p-0.5 hover:bg-gray-700 rounded"
            title={isHidden ? 'Show' : 'Hide'}
          >
            {isHidden ? (
              <EyeOff className="w-3 h-3 text-gray-500" />
            ) : (
              <Eye className="w-3 h-3 text-gray-400" />
            )}
          </button>
          
          <button
            onClick={(e) => {
              e.stopPropagation()
              toggleObjectLock(id)
            }}
            className="p-0.5 hover:bg-gray-700 rounded"
            title={isLocked ? 'Unlock' : 'Lock'}
          >
            {isLocked ? (
              <Lock className="w-3 h-3 text-orange-400" />
            ) : (
              <Unlock className="w-3 h-3 text-gray-400" />
            )}
          </button>
        </div>
      </div>
      
      {/* Children */}
      {hasChildren && isExpanded && children}
    </div>
  )
}

/**
 * Scene Outliner Component
 */
export default function SceneOutliner() {
  const {
    placedBits,
    avatarName,
    outlinerViewMode,
    setOutlinerViewMode,
    selectedObjectId,
    selectedObjectType,
    setSelectedObject,
    toggleInstanceSelection,
    toggleRightOutliner,
    placeBit,
    selectedInstanceIds
  } = useAvatarStore()
  
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(
    new Set(['scene', 'avatar'])
  )
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    objectId: string
    objectType: SceneObjectType
  } | null>(null)
  const [dragOverBone, setDragOverBone] = useState<string | null>(null)
  const [saveCollectionModal, setSaveCollectionModal] = useState<{
    open: boolean
    boneName?: string
    defaultName?: string
    bitCount?: number
  }>({ open: false })
  
  const toggleExpand = (nodeId: string) => {
    setExpandedNodes((prev) => {
      const next = new Set(prev)
      if (next.has(nodeId)) {
        next.delete(nodeId)
      } else {
        next.add(nodeId)
      }
      return next
    })
  }
  
  const handleContextMenu = (e: React.MouseEvent, objectId: string, objectType: SceneObjectType) => {
    e.preventDefault()
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      objectId,
      objectType
    })
  }
  
  // Drag-and-drop handlers for placing bits on bones
  const handleBoneDragOver = (e: React.DragEvent, boneName: string) => {
    if (e.dataTransfer.types.includes('application/robomill-bit')) {
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
      setDragOverBone(boneName)
    }
  }
  
  const handleBoneDragLeave = (e: React.DragEvent) => {
    // Only clear if we're leaving the bone row (not entering a child)
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setDragOverBone(null)
    }
  }
  
  const handleBoneDrop = (e: React.DragEvent, boneName: string) => {
    e.preventDefault()
    setDragOverBone(null)
    const bitId = e.dataTransfer.getData('application/robomill-bit')
    if (bitId) {
      placeBit(bitId, boneName)
    }
  }
  
  const handleSaveSubtreeAsCollection = (boneName: string) => {
    const subtreeBits = getBitsOnSubtree(boneName)
    if (subtreeBits.length === 0) {
      toast.error('No bits on this bone subtree')
      return
    }
    // Select all bits on this subtree
    useAvatarStore.getState().selectBitsByBoneSubtree(boneName)
    setSaveCollectionModal({
      open: true,
      boneName,
      defaultName: boneName.replace(/([A-Z])/g, ' $1').trim(),
      bitCount: subtreeBits.length
    })
  }

  const handleSaveCollectionSubmit = async (name: string, description: string, tags: string[]) => {
    const instanceIds = Array.from(useAvatarStore.getState().selectedInstanceIds)
    if (instanceIds.length === 0) {
      throw new Error('No bits selected')
    }
    await saveSelectionAsCollection(name, description, instanceIds, tags)
    invalidateCollectionsCache()
    toast.success(`Saved collection "${name}" with ${instanceIds.length} bits`)
    setSaveCollectionModal({ open: false })
  }

  const filterBySearch = (text: string) => {
    return text.toLowerCase().includes(searchQuery.toLowerCase())
  }
  
  // Group bits by bone for grouped view
  const bitsByBone = placedBits.reduce((acc, bit) => {
    if (!acc[bit.jointId]) acc[bit.jointId] = []
    acc[bit.jointId].push(bit)
    return acc
  }, {} as Record<string, typeof placedBits>)
  
  const boneNames = getAllBoneNames()
  const skeleton = getActiveSkeleton()
  
  // Build bone hierarchy tree recursively
  const renderBoneHierarchy = (boneName: string, level: number = 1): React.ReactNode => {
    const bone = skeleton?.bones[boneName]
    if (!bone) return null
    
    const bitsOnBone = bitsByBone[boneName] || []
    const hasChildren = bone.children.length > 0 || bitsOnBone.length > 0
    
    if (searchQuery && !filterBySearch(boneName) && bitsOnBone.length === 0) {
      return null
    }
    
    return (
      <div key={boneName}>
        <TreeNode
          id={boneName}
          type="bone"
          label={boneName}
          icon={BoneIcon}
          isSelected={selectedObjectId === boneName}
          isExpanded={expandedNodes.has(boneName)}
          hasChildren={hasChildren}
          level={level}
          onSelect={(e) => setSelectedObject(boneName, 'bone')}
          onToggleExpand={() => toggleExpand(boneName)}
          onContextMenu={(e) => handleContextMenu(e, boneName, 'bone')}
          isDragOver={dragOverBone === boneName}
          onDragOver={(e) => handleBoneDragOver(e, boneName)}
          onDragLeave={handleBoneDragLeave}
          onDrop={(e) => handleBoneDrop(e, boneName)}
        >
          {/* Bits attached to this bone */}
          {bitsOnBone
            .filter(bit => filterBySearch(getBit(bit.bitId)?.name || bit.bitId))
            .map(bit => (
              <TreeNode
                key={bit.id}
                id={bit.id}
                type="bit"
                label={getBit(bit.bitId)?.name || bit.bitId}
                icon={Box}
                isSelected={selectedObjectId === bit.id}
                isMultiSelected={selectedInstanceIds.has(bit.id)}
                isExpanded={false}
                hasChildren={false}
                level={level + 1}
                onSelect={(e) => {
                  // Ctrl/Cmd+Click for multi-select
                  if (e.ctrlKey || e.metaKey) {
                    toggleInstanceSelection(bit.id)
                  } else {
                    setSelectedObject(bit.id, 'bit')
                  }
                }}
                onToggleExpand={() => {}}
                onContextMenu={(e) => handleContextMenu(e, bit.id, 'bit')}
              />
            ))}
          
          {/* Child bones */}
          {bone.children.map(childBoneName => renderBoneHierarchy(childBoneName, level + 1))}
        </TreeNode>
      </div>
    )
  }
  
  return (
    <div className="h-full bg-gray-900 border-b border-gray-800 flex flex-col">
      {/* Header */}
      <div className="px-3 py-2 border-b border-gray-800 flex items-center justify-between flex-shrink-0">
        <div className="text-xs font-medium text-gray-500 uppercase tracking-wide">
          Outliner
        </div>
        
        <div className="flex items-center gap-2">
          {/* View Mode Toggle */}
          <div className="flex gap-1">
            <button
              onClick={() => setOutlinerViewMode('flat')}
              className={`px-2 py-1 text-xs rounded ${
                outlinerViewMode === 'flat'
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
              }`}
              title="Flat view"
            >
              <List className="w-3 h-3" />
            </button>
            <button
              onClick={() => setOutlinerViewMode('hierarchy')}
              className={`px-2 py-1 text-xs rounded ${
                outlinerViewMode === 'hierarchy'
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
              }`}
              title="Hierarchy view"
            >
              <Network className="w-3 h-3" />
            </button>
          </div>
          
          {/* Collapse Button */}
          <button
            onClick={toggleRightOutliner}
            className="p-1 hover:bg-gray-800 rounded"
            title="Collapse Outliner"
          >
            <ChevronUp className="w-4 h-4 text-gray-500" />
          </button>
        </div>
      </div>
      
      {/* Search */}
      <div className="px-3 py-2 border-b border-gray-800 flex-shrink-0">
        <div className="relative">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search..."
            className="w-full pl-7 pr-2 py-1 text-xs bg-gray-800 text-white rounded border border-gray-700 focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>
      
      {/* Tree */}
      <div className="flex-1 overflow-y-auto">
        {outlinerViewMode === 'flat' ? (
          // FLAT VIEW: Scene → Avatar → All Bits
          <div>
            <TreeNode
              id="scene"
              type="scene"
              label="Scene"
              icon={User}
              isSelected={selectedObjectId === 'scene'}
              isExpanded={expandedNodes.has('scene')}
              hasChildren={true}
            onSelect={(e) => setSelectedObject('scene', 'scene')}
              onToggleExpand={() => toggleExpand('scene')}
              onContextMenu={(e) => handleContextMenu(e, 'scene', 'scene')}
            >
              <TreeNode
                id="avatar"
                type="avatar"
                label={avatarName}
                icon={User}
                isSelected={selectedObjectId === 'avatar'}
                isExpanded={expandedNodes.has('avatar')}
                hasChildren={placedBits.length > 0}
                level={1}
                onSelect={(e) => setSelectedObject('avatar', 'avatar')}
                onToggleExpand={() => toggleExpand('avatar')}
                onContextMenu={(e) => handleContextMenu(e, 'avatar', 'avatar')}
              >
                {placedBits
                  .filter(bit => filterBySearch(getBit(bit.bitId)?.name || bit.bitId))
                  .map(bit => (
                    <TreeNode
                      key={bit.id}
                      id={bit.id}
                      type="bit"
                      label={getBit(bit.bitId)?.name || bit.bitId}
                      icon={Box}
                      isSelected={selectedObjectId === bit.id}
                      isMultiSelected={selectedInstanceIds.has(bit.id)}
                      isExpanded={false}
                      hasChildren={false}
                      level={2}
                      onSelect={(e) => {
                        // Ctrl/Cmd+Click for multi-select
                        if (e.ctrlKey || e.metaKey) {
                          toggleInstanceSelection(bit.id)
                        } else {
                          setSelectedObject(bit.id, 'bit')
                        }
                      }}
                      onToggleExpand={() => {}}
                      onContextMenu={(e) => handleContextMenu(e, bit.id, 'bit')}
                    />
                  ))}
              </TreeNode>
            </TreeNode>
          </div>
        ) : (
          // HIERARCHY VIEW: Avatar → Bone Hierarchy → Bits
          <div>
            <TreeNode
              id="avatar"
              type="avatar"
              label={avatarName}
              icon={User}
              isSelected={selectedObjectId === 'avatar'}
              isExpanded={expandedNodes.has('avatar')}
              hasChildren={true}
              onSelect={(e) => setSelectedObject('avatar', 'avatar')}
              onToggleExpand={() => toggleExpand('avatar')}
              onContextMenu={(e) => handleContextMenu(e, 'avatar', 'avatar')}
            >
              {/* Render from root bone down */}
              {skeleton?.rootBone && renderBoneHierarchy(skeleton.rootBone)}
            </TreeNode>
          </div>
        )}
      </div>
      
      {/* Stats Footer */}
      <div className="px-3 py-2 border-t border-gray-800 text-xs text-gray-500 flex-shrink-0">
        {placedBits.length} bits • {boneNames.length} bones
      </div>
      
      {/* Context Menu */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          objectId={contextMenu.objectId}
          objectType={contextMenu.objectType}
          onClose={() => setContextMenu(null)}
          onSaveSubtreeAsCollection={handleSaveSubtreeAsCollection}
        />
      )}
      
      {/* Save Collection Modal (from bone context menu) */}
      <SaveCollectionModal
        open={saveCollectionModal.open}
        onClose={() => setSaveCollectionModal({ open: false })}
        onSave={handleSaveCollectionSubmit}
        defaultName={saveCollectionModal.defaultName}
        bitCount={saveCollectionModal.bitCount}
      />
    </div>
  )
}
