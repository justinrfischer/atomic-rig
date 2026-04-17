'use client'

import { useState, useEffect } from 'react'
import { useAvatarStore, type SceneObjectType, type OutlinerViewMode } from '@/lib/avatarStore'
import { getBit } from '@/lib/bitCatalog'
import { getActiveSkeleton, getAllBoneNames } from '@/lib/skeleton'
import { getBitsOnSubtree } from '@/lib/bitCollectionManager'
import { SELECTION_CONFIG } from '@/lib/selectionConfig'
import SaveCollectionModal from '../bits/SaveCollectionModal'
import PublishListingModal from '../marketplace/PublishListingModal'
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
  Layers,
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
  onSaveSubtreeAsCollection,
  onSellBit
}: {
  x: number
  y: number
  objectId: string
  objectType: SceneObjectType
  onClose: () => void
  onSaveSubtreeAsCollection?: (boneName: string) => void
  onSellBit?: (instanceId: string) => void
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
          className="fixed z-50 rounded-2xl shadow-lg py-2 min-w-[180px]"
          style={{ left: x, top: y, background: 'rgba(255,255,255,0.95)', backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)', border: '1px solid rgba(59,130,246,0.25)', boxShadow: '0 8px 30px rgba(59,130,246,0.12)' }}
        >
          <button
            onClick={() => handleAction(() => selectBitsByBoneSubtree(objectId))}
            className="w-full px-4 py-2 text-left text-xs text-slate-700 hover:bg-blue-50/60 flex items-center gap-2 transition-colors"
          >
            <Box className="w-3.5 h-3.5 neon-icon-sm" />
            Select Subtree Bits
          </button>
          
          {onSaveSubtreeAsCollection && (
            <>
              <div className="h-px bg-blue-100/60 my-1 mx-3" />
              <button
                onClick={() => {
                  onSaveSubtreeAsCollection(objectId)
                  onClose()
                }}
                className="w-full px-4 py-2 text-left text-xs text-emerald-600 hover:bg-blue-50/60 flex items-center gap-2 transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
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
        className="fixed z-50 rounded-2xl shadow-lg py-2 min-w-[160px]"
        style={{ left: x, top: y, background: 'rgba(255,255,255,0.95)', backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)', border: '1px solid rgba(59,130,246,0.25)', boxShadow: '0 8px 30px rgba(59,130,246,0.12)' }}
      >
        <button
          onClick={() => handleAction(() => toggleObjectVisibility(objectId))}
          className="w-full px-4 py-2 text-left text-xs text-slate-700 hover:bg-blue-50/60 flex items-center gap-2 transition-colors"
        >
          {isHidden ? <Eye className="w-3.5 h-3.5 neon-icon-sm" /> : <EyeOff className="w-3.5 h-3.5 neon-icon-sm" />}
          {isHidden ? 'Show' : 'Hide'}
        </button>
        
        <button
          onClick={() => handleAction(() => toggleObjectLock(objectId))}
          className="w-full px-4 py-2 text-left text-xs text-slate-700 hover:bg-blue-50/60 flex items-center gap-2 transition-colors"
        >
          {isLocked ? <Unlock className="w-3.5 h-3.5 neon-icon-sm" /> : <Lock className="w-3.5 h-3.5 neon-icon-sm" />}
          {isLocked ? 'Unlock' : 'Lock'}
        </button>
        
        <div className="h-px bg-blue-100/60 my-1 mx-3" />
        
        <button
          onClick={handleDuplicate}
          className="w-full px-4 py-2 text-left text-xs text-slate-700 hover:bg-blue-50/60 flex items-center gap-2 transition-colors"
        >
          <Copy className="w-3.5 h-3.5 neon-icon-sm" />
          Duplicate
        </button>
        
        <button
          onClick={() => handleAction(() => mirrorBit(objectId, 'leftToRight', true))}
          className="w-full px-4 py-2 text-left text-xs text-slate-700 hover:bg-blue-50/60 flex items-center gap-2 transition-colors"
        >
          <Repeat className="w-3.5 h-3.5 neon-icon-sm" />
          Mirror L to R
        </button>
        
        <button
          onClick={() => handleAction(() => mirrorBit(objectId, 'rightToLeft', true))}
          className="w-full px-4 py-2 text-left text-xs text-slate-700 hover:bg-blue-50/60 flex items-center gap-2 transition-colors"
        >
          <Repeat className="w-3.5 h-3.5 neon-icon-sm" />
          Mirror R to L
        </button>
        
        <div className="h-px bg-blue-100/60 my-1 mx-3" />
        
        <button
          onClick={() => handleAction(() => {
            if (confirm('Delete this bit?')) {
              removeBit(objectId)
            }
          })}
          className="w-full px-4 py-2 text-left text-xs text-red-500 hover:bg-red-50/60 flex items-center gap-2 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete
        </button>
        {onSellBit && (
          <>
            <div className="h-px bg-blue-100/60 my-1 mx-3" />
            <button
              onClick={() => { onSellBit(objectId); onClose() }}
              className="w-full px-4 py-2 text-left text-xs text-emerald-600 hover:bg-emerald-50/60 flex items-center gap-2 transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a2 2 0 014-4z" />
              </svg>
              List for sale
            </button>
          </>
        )}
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
        data-node-id={id}
        className={`tree-row flex items-center gap-1 px-2 py-1.5 cursor-pointer group ${
          isSelected ? 'selected' : ''
        } ${
          isMultiSelected && !isSelected ? 'multi-selected' : ''
        } ${
          isDragOver ? '!bg-blue-100/80 outline outline-1 outline-blue-400/50' : ''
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
              className="hover:bg-blue-100/70 rounded transition-colors"
            >
              {isExpanded ? (
                <ChevronDown className="w-3 h-3 text-blue-400" />
              ) : (
                <ChevronRight className="w-3 h-3 text-blue-400" />
              )}
            </button>
          )}
        </div>
        
        {/* Icon */}
        <Icon className={`w-3.5 h-3.5 ${
          type === 'bit' ? 'neon-icon-orange' :
          type === 'bone' ? 'neon-icon-sm' :
          type === 'avatar' ? 'text-emerald-500' :
          type === 'collection' ? 'text-purple-400' :
          'text-slate-400'
        }`} />

        {/* Label */}
        <span className={`flex-1 text-xs font-medium ${
          isHidden ? 'text-slate-300 line-through' : 'text-slate-700'
        }`}>
          {label}
        </span>

        {/* Actions — hidden for collection nodes (no single scene object to toggle) */}
        {type !== 'collection' && (
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              onClick={(e) => {
                e.stopPropagation()
                toggleObjectVisibility(id)
              }}
              className="p-0.5 hover:bg-blue-50 rounded"
              title={isHidden ? 'Show' : 'Hide'}
            >
              {isHidden ? (
                <EyeOff className="w-3 h-3 text-slate-400" />
              ) : (
                <Eye className="w-3 h-3 text-slate-400" />
              )}
            </button>

            <button
              onClick={(e) => {
                e.stopPropagation()
                toggleObjectLock(id)
              }}
              className="p-0.5 hover:bg-blue-50 rounded"
              title={isLocked ? 'Unlock' : 'Lock'}
            >
              {isLocked ? (
                <Lock className="w-3 h-3 neon-icon-orange" />
              ) : (
                <Unlock className="w-3 h-3 text-slate-400" />
              )}
            </button>
          </div>
        )}
      </div>
      
      {/* Children */}
      {hasChildren && isExpanded && children}
    </div>
  )
}

/**
 * Scene Outliner Component
 */
interface SceneOutlinerProps {
  externalSearchQuery?: string
}

export default function SceneOutliner({ externalSearchQuery }: SceneOutlinerProps = {}) {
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
    selectedInstanceIds,
    appliedCollections,
  } = useAvatarStore()
  
  const [internalSearchQuery, setInternalSearchQuery] = useState('')
  const searchQuery = externalSearchQuery ?? internalSearchQuery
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
  const [sellBitInstanceId, setSellBitInstanceId] = useState<string | null>(null)
  
  // Reveal selected bit in hierarchy when "f" is pressed in the panel
  useEffect(() => {
    const handleReveal = () => {
      const store = useAvatarStore.getState()
      if (store.selectedObjectType !== 'bit' || !store.selectedObjectId) return

      const bit = store.placedBits.find(b => b.id === store.selectedObjectId)
      if (!bit) return

      const skeleton = getActiveSkeleton()

      // Switch to hierarchy view so the bone tree is visible
      store.setOutlinerViewMode('hierarchy')

      // Walk up the skeleton to collect ancestors of the bit's bone
      const toExpand = new Set<string>(['scene', 'avatar'])
      let boneName: string | null = bit.jointId
      while (boneName) {
        toExpand.add(boneName)
        boneName = skeleton?.bones[boneName]?.parent ?? null
      }

      setExpandedNodes(prev => {
        const next = new Set(prev)
        toExpand.forEach(n => next.add(n))
        return next
      })

      // Scroll to the bit row after React has re-rendered
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(`[data-node-id="${store.selectedObjectId}"]`)
        el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      }))
    }

    window.addEventListener('revealInOutliner', handleReveal)
    return () => window.removeEventListener('revealInOutliner', handleReveal)
  }, [])

  // Auto-expand any new collection nodes that appear in the flat view
  useEffect(() => {
    if (appliedCollections.length === 0) return
    setExpandedNodes(prev => {
      const next = new Set(prev)
      let changed = false
      for (const ref of appliedCollections) {
        if (!next.has(ref.collectionId)) {
          next.add(ref.collectionId)
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [appliedCollections])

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
    if (e.dataTransfer.types.includes('application/atomicrig-bit')) {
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
    const bitId = e.dataTransfer.getData('application/atomicrig-bit')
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
    // Capture a thumbnail from the viewport before saving
    let thumbnail: string | null = null
    try {
      const { generateAvatarThumbnail } = await import('@/lib/thumbnailGenerator')
      thumbnail = await generateAvatarThumbnail({ size: 320 })
    } catch {
      // thumbnail stays null — non-fatal
    }
    await saveSelectionAsCollection(name, description, instanceIds, tags, thumbnail)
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
    <div className="h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-5 py-2 flex items-center justify-between flex-shrink-0">
        <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: '#94a3b8' }}>Scene</span>
        <div className="flex items-center gap-1">
          {/* View Mode Toggle */}
          <div className="flex gap-1">
            <button
              onClick={() => setOutlinerViewMode('flat')}
              className={`w-7 h-7 rounded-xl flex items-center justify-center transition-colors ${
                outlinerViewMode === 'flat'
                  ? 'bg-blue-100/80 text-blue-600'
                  : 'text-slate-400 hover:bg-blue-50'
              }`}
              title="Flat view"
            >
              <List className="w-3 h-3" />
            </button>
            <button
              onClick={() => setOutlinerViewMode('hierarchy')}
              className={`w-7 h-7 rounded-xl flex items-center justify-center transition-colors ${
                outlinerViewMode === 'hierarchy'
                  ? 'bg-blue-100/80 text-blue-600'
                  : 'text-slate-400 hover:bg-blue-50'
              }`}
              title="Hierarchy view"
            >
              <Network className="w-3 h-3" />
            </button>
          </div>
          
          {/* Collapse Button */}
          <button
            onClick={toggleRightOutliner}
            className="w-7 h-7 rounded-xl flex items-center justify-center text-slate-400 hover:bg-blue-50 transition-colors"
            title="Collapse Outliner"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      
      {/* Search */}
      {!externalSearchQuery && (
      <div className="px-3 py-2 border-b border-blue-100/50 flex-shrink-0">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={internalSearchQuery}
            onChange={(e) => setInternalSearchQuery(e.target.value)}
            placeholder="Search..."
            className="w-full pl-7 pr-2 py-1.5 text-xs bg-white/50 text-slate-700 placeholder:text-slate-400 rounded-xl border border-blue-100 focus:border-blue-400 focus:bg-white focus:outline-none transition-colors"
          />
        </div>
      </div>
      )}
      
      {/* Tree */}
      <div className="flex-1 overflow-y-auto">
        {(outlinerViewMode === 'flat' || searchQuery) ? (
          // FLAT VIEW: Scene → Avatar → Collections → Bits (+ loose bits)
          (() => {
            // Partition bits into collection groups and loose (no collection)
            const bitsByCollection = new Map<string, typeof placedBits>()
            const looseBits: typeof placedBits = []
            for (const bit of placedBits) {
              if (bit.sourceCollectionId) {
                const arr = bitsByCollection.get(bit.sourceCollectionId) ?? []
                arr.push(bit)
                bitsByCollection.set(bit.sourceCollectionId, arr)
              } else {
                looseBits.push(bit)
              }
            }
            // Name map: collectionId → display name
            const collectionNameMap = new Map(appliedCollections.map(r => [r.collectionId, r.name]))

            return (
              <div>
                <TreeNode
                  id="scene"
                  type="scene"
                  label="Scene"
                  icon={User}
                  isSelected={selectedObjectId === 'scene'}
                  isExpanded={expandedNodes.has('scene')}
                  hasChildren={true}
                  onSelect={() => setSelectedObject('scene', 'scene')}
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
                    onSelect={() => setSelectedObject('avatar', 'avatar')}
                    onToggleExpand={() => toggleExpand('avatar')}
                    onContextMenu={(e) => handleContextMenu(e, 'avatar', 'avatar')}
                  >
                    {/* Collection groups */}
                    {[...bitsByCollection.entries()].map(([collectionId, bits]) => {
                      const name = collectionNameMap.get(collectionId) ?? 'Collection'
                      const filteredBits = bits.filter(bit =>
                        filterBySearch(getBit(bit.bitId)?.name || bit.bitId) ||
                        (!searchQuery)
                      )
                      // Hide collection node when search is active and neither name nor any bit matches
                      const nameMatchesSearch = !searchQuery || name.toLowerCase().includes(searchQuery.toLowerCase())
                      const bitMatchesSearch = bits.some(bit => filterBySearch(getBit(bit.bitId)?.name || bit.bitId))
                      if (searchQuery && !nameMatchesSearch && !bitMatchesSearch) return null
                      // When collection name matches search, show all its bits; otherwise only matching bits
                      const visibleBits = (searchQuery && !nameMatchesSearch) ? filteredBits : bits

                      return (
                        <TreeNode
                          key={collectionId}
                          id={collectionId}
                          type="collection"
                          label={name}
                          icon={Layers}
                          isSelected={selectedObjectId === collectionId}
                          isExpanded={expandedNodes.has(collectionId)}
                          hasChildren={visibleBits.length > 0}
                          level={2}
                          onSelect={() => setSelectedObject(collectionId, 'collection')}
                          onToggleExpand={() => toggleExpand(collectionId)}
                          onContextMenu={(e) => handleContextMenu(e, collectionId, 'collection')}
                        >
                          {visibleBits.map(bit => (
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
                              level={3}
                              onSelect={(e) => {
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
                      )
                    })}

                    {/* Loose bits (not part of any collection) */}
                    {looseBits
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
            )
          })()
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
      <div className="px-5 py-2.5 border-t border-blue-100/50 text-[10px] font-bold uppercase tracking-widest flex-shrink-0" style={{ color: '#94a3b8' }}>
        {placedBits.length} bits · {boneNames.length} bones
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
          onSellBit={setSellBitInstanceId}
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

      {/* Sell Bit Modal */}
      {sellBitInstanceId && (() => {
        const instance = placedBits.find(b => b.id === sellBitInstanceId)
        if (!instance) return null
        const bitDef = getBit(instance.bitId)
        return (
          <PublishListingModal
            itemId={instance.bitId}
            itemType="bit"
            defaultTitle={bitDef?.name ?? instance.bitId}
            onClose={() => setSellBitInstanceId(null)}
            onPublished={() => {
              toast.success('Bit listed for sale — pending review.')
              setSellBitInstanceId(null)
            }}
          />
        )
      })()}
    </div>
  )
}
