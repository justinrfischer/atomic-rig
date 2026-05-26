'use client'

import { useState, useRef, useEffect } from 'react'
import Link from 'next/link'
import { AutoSaveIndicator } from '@/components/ui/AutoSaveIndicator'
import { useTheme } from '@/components/ui/ThemeProvider'

// ─── Props ────────────────────────────────────────────────────────────────────

export interface NavMenuProps {
  // Avatar state
  avatarName: string
  isDirty: boolean
  isSaving: boolean
  lastSaveTime: Date | null
  storageUsage?: number

  // File actions
  onNew: () => void
  onSave: () => void
  isSavingToCollection: boolean
  onExportGLB: () => void
  glbExportEnabled: boolean
  otdCreditReady?: boolean
  onShare: () => void
  shareDisabled?: boolean
  onSellAvatar?: () => void
  onExportQualityDebug?: () => void

  // Edit actions
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
  onRename: (name: string) => void

  // View actions
  onShowShortcuts: () => void

  // Getting Started
  onDownloadSkeleton?: () => void
  startTour?: () => void
  startBitsTour?: () => void
  startCollectionsTour?: () => void
}

// ─── SVG icon helpers (inline, tree-shaken, no extra dep) ─────────────────────

const IconNew = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
  </svg>
)
const IconSave = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
  </svg>
)
const IconImport = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
  </svg>
)
const IconExport = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
  </svg>
)
const IconTag = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a2 2 0 014-4z" />
  </svg>
)
const IconUndo = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
  </svg>
)
const IconRedo = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 10h-10a8 8 0 00-8 8v2m18-10l-6 6m6-6l-6-6" />
  </svg>
)
const IconShare = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
  </svg>
)
const IconDocs = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
  </svg>
)
const IconHelp = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
)
const IconRocket = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
  </svg>
)
const IconSkeleton = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
  </svg>
)
const IconMoon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
  </svg>
)
const IconSun = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707M17.657 17.657l-.707-.707M6.343 6.343l-.707-.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
  </svg>
)

// ─── Small reusable component for a single menu item button ──────────────────

interface MenuItemProps {
  label: string
  icon: React.ReactNode
  shortcut?: string
  disabled?: boolean
  onClick: () => void
  'data-testid'?: string
  badge?: React.ReactNode
}

function MenuItem({ label, icon, shortcut, disabled, onClick, badge, ...rest }: MenuItemProps) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      data-testid={rest['data-testid']}
      className={`w-full text-left flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg transition-colors
        ${disabled
          ? 'opacity-30 cursor-not-allowed text-slate-700'
          : 'text-slate-700 hover:bg-slate-100 cursor-pointer'}`}
    >
      <span className="w-4 h-4 flex-shrink-0 text-slate-500">{icon}</span>
      <span className="flex-1">{label}</span>
      {badge}
      {shortcut && <kbd className="text-[10px] text-slate-400 font-mono">{shortcut}</kbd>}
    </button>
  )
}

function MenuSeparator() {
  return <div className="my-1.5 mx-3 border-t border-slate-100" />
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-3 pt-2 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 select-none">
      {children}
    </p>
  )
}

// ─── NavMenu ─────────────────────────────────────────────────────────────────

export default function NavMenu(props: NavMenuProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [isGettingStartedOpen, setIsGettingStartedOpen] = useState(false)
  const [isEditingName, setIsEditingName] = useState(false)
  const [editedName, setEditedName] = useState(props.avatarName)
  const menuRef = useRef<HTMLDivElement>(null)
  const nameInputRef = useRef<HTMLInputElement>(null)
  const { theme, toggleTheme } = useTheme()

  // Keep `editedName` in sync when the avatar is renamed externally
  useEffect(() => {
    if (!isEditingName) {
      setEditedName(props.avatarName)
    }
  }, [props.avatarName, isEditingName])

  // Close when the user clicks outside the menu
  useEffect(() => {
    if (!isOpen) return
    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [isOpen])

  // Focus the rename input when editing begins
  useEffect(() => {
    if (isEditingName && nameInputRef.current) {
      nameInputRef.current.focus()
      nameInputRef.current.select()
    }
  }, [isEditingName])

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false)
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [isOpen])

  // ── helpers ──────────────────────────────────────────────────────────────

  const close = () => setIsOpen(false)

  const wrap =
    (fn: () => void) =>
    () => {
      fn()
      close()
    }

  const handleNameBlur = () => {
    setIsEditingName(false)
    if (editedName.trim() && editedName.trim() !== props.avatarName) {
      props.onRename(editedName.trim())
    }
  }

  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      nameInputRef.current?.blur()
    } else if (e.key === 'Escape') {
      setEditedName(props.avatarName)
      setIsEditingName(false)
    }
  }

  const startRename = () => {
    setEditedName(props.avatarName)
    setIsEditingName(true)
  }

  // ── render ───────────────────────────────────────────────────────────────

  return (
    <div ref={menuRef} className="relative" data-testid="nav-menu">
      {/* Trigger */}
      <button
        onClick={() => setIsOpen((o) => !o)}
        data-testid="nav-menu-trigger"
        data-tour="nav-menu"
        aria-haspopup="true"
        aria-expanded={isOpen}
        className="flex items-center gap-1.5 px-2 py-1 text-slate-600 hover:text-slate-900 hover:bg-white/60 rounded-lg transition-colors text-sm"
        title="Menu"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
        </svg>
        <span>Menu</span>
      </button>

      {/* Dropdown panel */}
      {isOpen && (
        <div
          data-testid="nav-menu-dropdown"
          role="menu"
          className="absolute left-0 top-full mt-2 w-64 bg-white/95 backdrop-blur-sm border border-blue-100 rounded-2xl shadow-xl py-2 z-50 max-h-[calc(100vh-100px)] overflow-y-auto"
        >
          {/* ── Avatar header ── */}
          <div className="px-3 py-2 border-b border-slate-100">
            <div className="flex items-center gap-1 min-w-0">
              {isEditingName ? (
                <input
                  ref={nameInputRef}
                  data-testid="avatar-name-input"
                  type="text"
                  value={editedName}
                  onChange={(e) => setEditedName(e.target.value)}
                  onBlur={handleNameBlur}
                  onKeyDown={handleNameKeyDown}
                  className="text-sm font-semibold text-slate-700 bg-transparent border-b border-blue-300 outline-none flex-1 min-w-0"
                  maxLength={50}
                />
              ) : (
                <button
                  data-testid="avatar-name-display"
                  onClick={startRename}
                  className="text-sm font-semibold text-slate-700 hover:text-slate-900 flex-1 text-left truncate"
                  title="Click to rename"
                >
                  {props.avatarName}
                </button>
              )}
              {props.isDirty && (
                <span data-testid="unsaved-dot" className="text-orange-400 text-xs flex-shrink-0" title="Unsaved changes">
                  •
                </span>
              )}
            </div>
            <div className="mt-1">
              <AutoSaveIndicator
                isSaving={props.isSaving}
                lastSaveTime={props.lastSaveTime}
                storageUsage={props.storageUsage ?? 0}
              />
            </div>
          </div>

          {/* ── GETTING STARTED ── */}
          <div className="px-1 pt-1">
            <button
              data-testid="getting-started-trigger"
              onClick={() => setIsGettingStartedOpen((o) => !o)}
              className="w-full text-left flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg transition-colors text-slate-700 hover:bg-slate-100 cursor-pointer font-medium"
            >
              <span className="w-4 h-4 flex-shrink-0 text-slate-500"><IconRocket /></span>
              <span className="flex-1">Getting Started</span>
              <svg
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isGettingStartedOpen ? 'rotate-90' : ''}`}
                fill="none" stroke="currentColor" viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>

            {isGettingStartedOpen && (
              <div className="pl-4">
                <MenuItem
                  label="Download Skeleton Guide"
                  icon={<IconSkeleton />}
                  onClick={() => { props.onDownloadSkeleton?.(); close() }}
                  data-testid="menu-item-download-skeleton"
                />
                <MenuItem
                  label="Intro Tour"
                  icon={<IconDocs />}
                  onClick={() => { props.startTour?.(); close() }}
                  data-testid="menu-item-intro-tour"
                />
                <MenuItem
                  label="Adding Your First Bits"
                  icon={<IconImport />}
                  onClick={() => { props.startBitsTour?.(); close() }}
                  data-testid="menu-item-bits-tour"
                />
                <MenuItem
                  label="Working with Collections"
                  icon={<IconSave />}
                  onClick={() => { props.startCollectionsTour?.(); close() }}
                  data-testid="menu-item-collections-tour"
                />
              </div>
            )}
          </div>

          <MenuSeparator />

          {/* ── FILE ── */}
          <SectionLabel>File</SectionLabel>
          <div className="px-1">
            <MenuItem
              label="New Avatar"
              icon={<IconNew />}
              shortcut="⌘N"
              onClick={wrap(props.onNew)}
              data-testid="menu-item-new"
            />
            <MenuItem
              label={props.isSavingToCollection ? 'Saving…' : 'Save'}
              icon={<IconSave />}
              shortcut="⌘S"
              disabled={props.isSavingToCollection}
              onClick={wrap(props.onSave)}
              data-testid="menu-item-save"
            />
            {/* Share Avatar — temporarily disabled */}
            {false && (
              <MenuItem
                label="Share Avatar"
                icon={<IconShare />}
                disabled={props.shareDisabled}
                onClick={wrap(props.onShare)}
                data-testid="menu-item-share"
              />
            )}
            <MenuItem
              label="Download"
              icon={<IconExport />}
              onClick={wrap(props.onExportGLB)}
              data-testid="menu-item-export-glb"
              badge={
                props.otdCreditReady ? (
                  <span className="text-[10px] bg-emerald-500 text-white px-1.5 py-0.5 rounded font-semibold">1 credit</span>
                ) : !props.glbExportEnabled ? (
                  <span className="text-[10px] bg-yellow-500 text-black px-1 rounded font-semibold">PRO</span>
                ) : undefined
              }
            />
            {props.onSellAvatar && (
              <MenuItem
                label="Sell this Avatar"
                icon={<IconTag />}
                onClick={wrap(props.onSellAvatar)}
                data-testid="menu-item-sell-avatar"
              />
            )}
          </div>

          <MenuSeparator />

          {/* ── EDIT ── */}
          <SectionLabel>Edit</SectionLabel>
          <div className="px-1">
            <MenuItem
              label="Undo"
              icon={<IconUndo />}
              shortcut="⌘Z"
              disabled={!props.canUndo}
              onClick={wrap(props.onUndo)}
              data-testid="menu-item-undo"
            />
            <MenuItem
              label="Redo"
              icon={<IconRedo />}
              shortcut="⌘Y"
              disabled={!props.canRedo}
              onClick={wrap(props.onRedo)}
              data-testid="menu-item-redo"
            />
            <MenuItem
              label="Rename Avatar"
              icon={
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              }
              onClick={() => {
                startRename()
                // keep menu open so the input is visible
              }}
              data-testid="menu-item-rename"
            />
          </div>

          <MenuSeparator />

          {/* ── VIEW ── */}
          <SectionLabel>View</SectionLabel>
          <div className="px-1">
            {/* Docs is a Next.js Link, not a button */}
            <Link
              href="/docs"
              onClick={close}
              data-testid="menu-item-docs"
              className="flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg transition-colors text-slate-700 hover:bg-slate-100"
            >
              <span className="w-4 h-4 flex-shrink-0 text-slate-500">
                <IconDocs />
              </span>
              <span className="flex-1">Docs</span>
            </Link>
            <Link
              href="/marketplace"
              onClick={close}
              data-testid="menu-item-marketplace"
              className="flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg transition-colors text-slate-700 hover:bg-slate-100"
            >
              <span className="w-4 h-4 flex-shrink-0 text-slate-500">
                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
              </span>
              <span className="flex-1">Marketplace</span>
            </Link>
            <Link
              href="/marketplace/purchases"
              onClick={close}
              data-testid="menu-item-purchases"
              className="flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg transition-colors text-slate-700 hover:bg-slate-100"
            >
              <span className="w-4 h-4 flex-shrink-0 text-slate-500">
                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 20H4L5 9z" />
                </svg>
              </span>
              <span className="flex-1">My Purchases</span>
            </Link>
            <MenuItem
              label="Keyboard Shortcuts"
              icon={<IconHelp />}
              shortcut="⌘/"
              onClick={wrap(props.onShowShortcuts)}
              data-testid="menu-item-shortcuts"
            />
            <MenuItem
              label={theme === 'light' ? 'Dark Mode' : 'Light Mode'}
              icon={theme === 'light' ? <IconMoon /> : <IconSun />}
              onClick={wrap(toggleTheme)}
              data-testid="menu-item-theme-toggle"
            />
          </div>

          {/* Dev tools — only in development */}
          {props.onExportQualityDebug && (
            <>
              <MenuSeparator />
              <SectionLabel>Dev Tools</SectionLabel>
              <div className="px-1">
                <MenuItem
                  label="Export Quality Debug"
                  icon={
                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" className="w-4 h-4">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 3H5a2 2 0 00-2 2v4m6-6h10a2 2 0 012 2v4M9 3v18m0 0h10a2 2 0 002-2v-4M9 21H5a2 2 0 01-2-2v-4m0 0h18" />
                    </svg>
                  }
                  onClick={wrap(props.onExportQualityDebug)}
                  data-testid="menu-item-export-quality-debug"
                />
              </div>
            </>
          )}

        </div>
      )}
    </div>
  )
}
