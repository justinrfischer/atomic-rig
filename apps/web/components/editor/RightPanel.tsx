'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  LayoutGrid,
  SlidersHorizontal,
  Network,
  Sparkles,
  ChevronRight,
  Search,
  X,
  Crown,
  Bot,
} from 'lucide-react'
import { useState as useLibraryViewState } from 'react'
import BitLibrary from '@/components/editor/BitLibrary'
import SceneOutliner from '@/components/editor/SceneOutliner'
import PropertiesPanelNew from '@/components/editor/PropertiesPanelNew'
import ImageTo3DPanel from '@/components/editor/ImageTo3DPanel'
import UpgradePanel from '@/components/editor/UpgradePanel'
import { AvatarAssistantPanel } from '@/components/editor/AvatarAssistantPanel'
import { useAvatarStore } from '@/lib/avatarStore'
import { getBit } from '@/lib/bitCatalog'
import type { AssistantAction, PlacedBitContext } from '@/lib/ai/types'

type PanelTab = 'library' | 'editor' | 'outliner' | 'upgrade' | 'assistant'

/**
 * Wait for TransformableBit's intelligent placement to settle on all
 * newly-placed (isDirty) bits. Used by the assistant handler so that
 * post-placement actions (mirror, material updates) see real transforms
 * instead of the default (0,0,0)/scale-1 values that placeBit writes
 * before the async runPlacement effect computes proper bone-fitted
 * transforms.
 *
 * Resolves when no isDirty bits remain, or after MAX_WAIT_MS regardless
 * (we don't want to hang forever if a bit's model fails to load).
 */
function waitForPlacementsToSettle(): Promise<void> {
  const MAX_WAIT_MS = 5000
  const POLL_MS = 50
  const start = Date.now()
  return new Promise((resolve) => {
    const tick = () => {
      const anyDirty = useAvatarStore.getState().placedBits.some((b) => b.isDirty)
      if (!anyDirty || Date.now() - start > MAX_WAIT_MS) {
        resolve()
      } else {
        setTimeout(tick, POLL_MS)
      }
    }
    tick()
  })
}

interface RightPanelProps {
  showGeneratePanel: boolean
  setShowGeneratePanel: (v: boolean) => void
  onOpenBitUpload: (file?: File) => void
}

export default function RightPanel({
  showGeneratePanel,
  setShowGeneratePanel,
  onOpenBitUpload,
}: RightPanelProps) {
  const [activeTab, setActiveTab] = useState<PanelTab>('library')
  const [collapsed, setCollapsed] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [isStoreTab, setIsStoreTab] = useLibraryViewState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const isMouseInsideRef = useRef(false)
  const tabsScrollRef = useRef<HTMLDivElement>(null)
  const searchParams = useSearchParams()

  const placedBits = useAvatarStore((s) => s.placedBits)

  // Force library tab open when arriving via ?previewListing so BitLibrary
  // (and therefore LibraryStore) is mounted when the preview event fires
  useEffect(() => {
    if (searchParams.get('previewListing')) {
      setActiveTab('library')
    }
  }, [searchParams])

  // Stable getter that reads live state at critique time — NOT a reactive selector
  const getCurrentAvatarBits = useCallback((): PlacedBitContext[] => {
    const bits = useAvatarStore.getState().placedBits
    return bits.map((b) => ({
      instanceId: b.id,
      bitId: b.bitId,
      bitName: getBit(b.bitId)?.name ?? b.bitId,
      boneName: b.jointId,
      material: typeof (b.material as any) === 'string' ? (b.material as any) : undefined,
    }))
  }, [])

  // Listen for openUpgradePanel events from paywall touchpoints
  useEffect(() => {
    const handler = () => {
      setActiveTab('upgrade')
      setCollapsed(false)
      setShowGeneratePanel(false)
    }
    window.addEventListener('openUpgradePanel', handler)
    return () => window.removeEventListener('openUpgradePanel', handler)
  }, [setShowGeneratePanel])

  // Listen for tourSwitchPanel events dispatched by OnboardingTour
  useEffect(() => {
    const handler = (e: Event) => {
      const { tab } = (e as CustomEvent<{ tab?: PanelTab; libraryView?: string }>).detail
      if (tab) {
        setActiveTab(tab)
        setCollapsed(false)
        setShowGeneratePanel(false)
      }
    }
    window.addEventListener('tourSwitchPanel', handler)
    return () => window.removeEventListener('tourSwitchPanel', handler)
  }, [setShowGeneratePanel])

  // "f" while mouse is inside the panel: reveal selected bit in outliner
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!isMouseInsideRef.current) return
      if (e.key !== 'f') return
      // Don't steal "f" while typing in an input or textarea
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) return
      e.preventDefault()
      setCollapsed(false)
      setShowGeneratePanel(false)
      setActiveTab('outliner')
      setSearchQuery('')
      window.dispatchEvent(new CustomEvent('revealInOutliner'))
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [setShowGeneratePanel])

  const tabs: { id: PanelTab; label: string; Icon: typeof LayoutGrid; disabled?: boolean }[] = [
    { id: 'library',   label: 'Library',    Icon: LayoutGrid },
    { id: 'editor',    label: 'Editor',     Icon: SlidersHorizontal },
    { id: 'outliner',  label: 'Outliner',   Icon: Network },
    { id: 'assistant', label: 'Assistant',  Icon: Bot, disabled: false },
    { id: 'upgrade',   label: 'Upgrade',    Icon: Crown },
  ]

  // Scroll active tab into view when it changes
  useEffect(() => {
    const container = tabsScrollRef.current
    if (!container) return
    const activeBtn = container.querySelector<HTMLButtonElement>(`[data-tab-id="${activeTab}"]`)
    activeBtn?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
  }, [activeTab])

  /* ── Collapsed icon rail ── */
  if (collapsed) {
    return (
      <aside
        className="fixed right-2 sm:right-6 top-2 sm:top-6 bottom-0 sm:bottom-6 z-40 hidden sm:flex flex-col items-center py-6 gap-4"
        style={{
          width: '3.5rem',
          background: 'rgba(255,255,255,0.8)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          border: '1px solid rgba(59,130,246,0.35)',
          boxShadow: '0 4px 20px rgba(59,130,246,0.12)',
          borderRadius: '1.5rem',
        }}
      >
        <button
          onClick={() => setCollapsed(false)}
          className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-blue-50 transition-colors"
          title="Expand panel"
        >
          <ChevronRight className="w-4 h-4 neon-icon" />
        </button>

        <div className="h-px w-6 bg-blue-200/60 my-1" />

        {tabs.map(({ id, label, Icon, disabled }) => (
          <button
            key={id}
            onClick={() => {
              if (disabled) return
              setActiveTab(id)
              setCollapsed(false)
              setShowGeneratePanel(false)
            }}
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors rm-tooltip-parent relative ${
              disabled
                ? 'opacity-40 cursor-not-allowed'
                : activeTab === id && !showGeneratePanel
                  ? 'bg-blue-100/80'
                  : 'hover:bg-blue-50'
            }`}
            title={disabled ? `${label} (coming soon)` : label}
            disabled={disabled}
          >
            <Icon className={`w-4 h-4 ${!disabled && activeTab === id && !showGeneratePanel ? 'neon-icon' : 'text-slate-400'}`} />
            <span className="rm-tooltip">{disabled ? `${label} (coming soon)` : label}</span>
          </button>
        ))}

        <button
          onClick={() => {
            setCollapsed(false)
            setShowGeneratePanel(true)
          }}
          className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors rm-tooltip-parent relative ${
            showGeneratePanel ? 'bg-blue-100/80' : 'hover:bg-blue-50'
          }`}
          title="Image to 3D"
        >
          <Sparkles className={`w-4 h-4 ${showGeneratePanel ? 'neon-icon' : 'text-slate-400'}`} />
          <span className="rm-tooltip">Image to 3D</span>
        </button>
      </aside>
    )
  }

  /* ── Expanded panel ── */
  return (
    <aside
      className="fixed right-0 sm:right-6 top-2 sm:top-6 bottom-0 sm:bottom-6 w-full sm:w-80 md:w-96 z-40 flex flex-col glass-panel sm:rounded-[2.5rem] overflow-hidden"
      onMouseEnter={() => { isMouseInsideRef.current = true }}
      onMouseLeave={() => { isMouseInsideRef.current = false }}
    >

      {/* ── Tab bar ── */}
      {/* pt-12/sm:pt-14 clears the floating navbar; panel and navbar share the same top-2/top-6 offset */}
      <div className="px-4 sm:px-5 pt-12 sm:pt-14 pb-3 sm:pb-4 flex-shrink-0">
        <div className="flex items-center gap-1 p-1 rounded-2xl border border-blue-100/60 mb-3 sm:mb-4 overflow-hidden"
             style={{ background: 'rgba(219,234,254,0.6)' }}>

          {/* Scrollable tabs + AI sparkles */}
          <div
            ref={tabsScrollRef}
            className="flex-1 flex items-center gap-1 overflow-x-auto min-w-0"
            style={{ scrollbarWidth: 'none' }}
          >
            {tabs.map(({ id, label, Icon, disabled }) => {
              const isActive = activeTab === id && !showGeneratePanel
              return (
                <button
                  key={id}
                  data-tab-id={id}
                  data-tour={`${id}-tab`}
                  onClick={() => { if (!disabled) { setActiveTab(id); setShowGeneratePanel(false) } }}
                  disabled={disabled}
                  title={disabled ? `${label} (coming soon)` : undefined}
                  className={`shrink-0 py-2 px-2.5 rounded-xl text-[11px] flex items-center justify-center gap-1.5 transition-all duration-200 ${
                    disabled
                      ? 'opacity-40 cursor-not-allowed text-slate-400'
                      : isActive ? 'tab-active' : 'text-slate-600 hover:text-slate-800'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${!disabled && isActive ? 'neon-icon-sm' : ''}`} />
                  <span>{label}</span>
                </button>
              )
            })}

            <button
              data-tour="generate-btn"
              onClick={() => setShowGeneratePanel(!showGeneratePanel)}
              className={`shrink-0 w-8 h-8 rounded-xl flex items-center justify-center transition-all duration-200 ${
                showGeneratePanel ? 'tab-active' : 'text-slate-500 hover:text-slate-700'
              }`}
              title="Image to 3D"
            >
              <Sparkles className={`w-3.5 h-3.5 ${showGeneratePanel ? 'neon-icon-sm' : ''}`} />
            </button>
          </div>

          {/* Fixed right: collapse only */}
          <div className="flex-shrink-0 pl-1 border-l border-blue-200/50">
            <button
              onClick={() => setCollapsed(true)}
              className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-white/60 transition-colors"
              title="Collapse panel"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Contextual search (Library + Outliner) */}
        {!showGeneratePanel && (activeTab === 'library' || activeTab === 'outliner') && (
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder={activeTab === 'library' ? 'Search library…' : 'Search outliner…'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-white/60 border border-blue-100 rounded-2xl pl-10 pr-10 py-2.5 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-blue-300 transition-colors"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Content area ── */}
      <div className="flex-1 overflow-hidden flex flex-col min-h-0">
        {showGeneratePanel ? (
          <ImageTo3DPanel onToggle={() => setShowGeneratePanel(false)} />
        ) : activeTab === 'library' ? (
          <BitLibrary
            externalSearchQuery={searchQuery}
            onOpenUpload={() => onOpenBitUpload()}
            onStoreTabChange={setIsStoreTab}
          />
        ) : activeTab === 'editor' ? (
          <PropertiesPanelNew />
        ) : activeTab === 'upgrade' ? (
          <UpgradePanel />
        ) : activeTab === 'assistant' ? (
          <div className="flex-1 overflow-y-auto min-h-0">
            <AvatarAssistantPanel
              getCurrentAvatarBits={getCurrentAvatarBits}
              currentAvatarBits={placedBits.map((b) => ({
                instanceId: b.id,
                bitId: b.bitId,
                bitName: getBit(b.bitId)?.name ?? b.bitId,
                boneName: b.jointId,
                material: typeof (b.material as any) === 'string' ? (b.material as any) : undefined,
              }))}
              onResult={async (result) => {
                const store = useAvatarStore.getState()
                const actions = result.actions as AssistantAction[]

                // Phase 1: synchronous placements only.
                // We must NOT run mirror / change_material / update_material_channels
                // in the same tick as add_bit, because TransformableBit's
                // intelligent placement effect runs asynchronously (rAF + model
                // load). Mirror would copy still-default transforms; material
                // changes would race with auto-placement clobbering the material.
                const placementActions = actions.filter(
                  (a) => a.action === 'add_bit' || a.action === 'remove_bit' || a.action === 'clear_avatar' || a.action === 'duplicate_bit',
                )
                const postPlacementActions = actions.filter(
                  (a) => a.action === 'mirror' || a.action === 'change_material' || a.action === 'update_material_channels',
                )

                for (const action of placementActions) {
                  if (action.action === 'add_bit') {
                    store.placeBit(action.bitId, action.boneName)
                    if (action.material) {
                      const newId = useAvatarStore.getState().selectedInstanceId
                      if (newId) store.updateBitMaterial(newId, action.material)
                    }
                  } else if (action.action === 'remove_bit') {
                    store.removeBit(action.instanceId)
                  } else if (action.action === 'clear_avatar') {
                    store.clearAvatar()
                  } else if (action.action === 'duplicate_bit') {
                    store.duplicateBit(action.instanceId)
                  }
                }

                // Wait for runPlacement to settle on every newly-placed bit.
                // TransformableBit dispatches `bitRunPlacementComplete` once
                // it's computed transforms. We give it a generous window —
                // models are loaded async via Suspense and large GLBs can take
                // a moment.
                if (postPlacementActions.length > 0) {
                  await waitForPlacementsToSettle()
                }

                for (const action of postPlacementActions) {
                  if (action.action === 'mirror') {
                    // duplicate=true copies bits to the opposite side; without it,
                    // mirrorAllBits MOVES bits (which would remove the original side).
                    store.mirrorAllBits(action.direction, true)
                  } else if (action.action === 'change_material') {
                    store.updateBitMaterial(action.instanceId, action.material)
                  } else if (action.action === 'update_material_channels') {
                    store.updateBitMaterialChannels(action.instanceId, action.channels as any)
                  }
                }
              }}
            />
          </div>
        ) : (
          <SceneOutliner externalSearchQuery={searchQuery} />
        )}
      </div>

      {/* ── Footer ── */}
      {!showGeneratePanel && (
        <div
          className="flex-shrink-0 px-5 py-4 border-t border-blue-100/50"
          style={{ background: 'rgba(255,255,255,0.4)', backdropFilter: 'blur(12px)' }}
        >
          {activeTab === 'library' && !isStoreTab && (
            <button
              data-tour="import-custom-asset-btn"
              onClick={() => onOpenBitUpload()}
              className="blue-glow-btn w-full py-3.5 rounded-2xl text-[11px] font-bold uppercase tracking-widest text-indigo-deep border border-blue-200/40 flex items-center justify-center gap-2 transition-all"
              style={{ background: 'var(--color-soft-blue-btn)' }}
            >
              <svg className="w-4 h-4 neon-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              Import Custom Asset
            </button>
          )}
          {activeTab === 'library' && isStoreTab && (
            <a
              href="/creator/onboard"
              className="w-full py-3.5 rounded-2xl text-[11px] font-bold uppercase tracking-widest border border-emerald-200/60 flex items-center justify-center gap-2 transition-all text-emerald-700 hover:bg-emerald-50"
              style={{ background: 'rgba(16,185,129,0.07)' }}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Sell on Marketplace
            </a>
          )}
          {activeTab === 'outliner' && (
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest px-1"
                 style={{ color: '#64748b' }}>
              <span>Scene Objects</span>
              <span>{placedBits.length} Bits</span>
            </div>
          )}
          {(activeTab === 'editor' || activeTab === 'upgrade') && null}
        </div>
      )}
    </aside>
  )
}
