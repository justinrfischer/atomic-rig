'use client'

/**
 * StarterBitsClient
 *
 * Admin UI to view and edit all bits in the admin account.
 * Lets the admin toggle which bits belong to the "starter set" and
 * edit metadata (name, description, category, tags, visibility, order) inline.
 */

import { useState, useMemo } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { BODY_REGIONS } from '@/lib/constants/bodyRegions'
import BitEditorModal from '@/components/editor/BitEditorModal'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface AdminBit {
  id: string
  name: string
  description: string | null
  category: string
  tags: string[]
  thumbnail_path: string | null
  is_public: boolean
  is_approved: boolean
  is_starter: boolean
  display_order: number
  vertex_count: number | null
  upload_date: string
}

interface EditState {
  name: string
  description: string
  category: string
  tags: string          // comma-separated for editing
  is_public: boolean
  display_order: number
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
// Derive category options from the canonical BODY_REGIONS list (skip 'All' with empty id)
const CATEGORIES = BODY_REGIONS.filter(r => r.id !== '').map(r => r.id)

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function thumbnailSrc(path: string | null): string | null {
  if (!path) return null
  // Handle full URLs stored directly
  if (path.startsWith('http')) return path
  return null
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  })
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
export default function StarterBitsClient({ initialBits }: { initialBits: AdminBit[] }) {
  const [bits, setBits] = useState<AdminBit[]>(initialBits)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editState, setEditState] = useState<EditState | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const [editorBitId, setEditorBitId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [filterCategory, setFilterCategory] = useState<string>('all')
  const [filterStarter, setFilterStarter] = useState<'all' | 'starter' | 'non-starter'>('all')

  // ---------- Derived stats ----------
  const starterCount = bits.filter(b => b.is_starter).length

  // ---------- Filtering ----------
  const filtered = useMemo(() => {
    return bits.filter(b => {
      const matchSearch =
        !search ||
        b.name.toLowerCase().includes(search.toLowerCase()) ||
        b.description?.toLowerCase().includes(search.toLowerCase()) ||
        b.tags.some(t => t.toLowerCase().includes(search.toLowerCase()))
      const matchCategory = filterCategory === 'all' || b.category === filterCategory
      const matchStarter =
        filterStarter === 'all' ||
        (filterStarter === 'starter' && b.is_starter) ||
        (filterStarter === 'non-starter' && !b.is_starter)
      return matchSearch && matchCategory && matchStarter
    })
  }, [bits, search, filterCategory, filterStarter])

  // ---------- API helpers ----------
  async function patchBit(id: string, updates: Partial<AdminBit>) {
    setSaving(id)
    setError(null)
    try {
      const res = await fetch(`/api/admin/starter-bits/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'Failed to save')
        return false
      }
      setBits(prev => prev.map(b => (b.id === id ? { ...b, ...data.bit } : b)))
      return true
    } catch {
      setError('Network error — please try again.')
      return false
    } finally {
      setSaving(null)
    }
  }

  async function toggleStarter(bit: AdminBit) {
    await patchBit(bit.id, { is_starter: !bit.is_starter })
  }

  async function togglePublic(bit: AdminBit) {
    await patchBit(bit.id, { is_public: !bit.is_public })
  }

  // ---------- Inline edit ----------
  function startEdit(bit: AdminBit) {
    setEditingId(bit.id)
    setEditState({
      name: bit.name,
      description: bit.description ?? '',
      category: bit.category,
      tags: bit.tags.join(', '),
      is_public: bit.is_public,
      display_order: bit.display_order,
    })
    setError(null)
  }

  async function saveEdit(bitId: string) {
    if (!editState) return
    const tags = editState.tags
      .split(',')
      .map(t => t.trim())
      .filter(Boolean)
    const ok = await patchBit(bitId, {
      name: editState.name.trim(),
      description: editState.description.trim() || undefined,
      category: editState.category,
      tags,
      is_public: editState.is_public,
      display_order: editState.display_order,
    })
    if (ok) {
      setEditingId(null)
      setEditState(null)
    }
  }

  function cancelEdit() {
    setEditingId(null)
    setEditState(null)
    setError(null)
  }

  // ---------- Render ----------
  return (
    <div className="h-screen overflow-y-auto bg-gradient-to-br from-slate-50 to-blue-50">

      {/* ── Header ── */}
      <header className="bg-white/80 backdrop-blur-sm border-b border-slate-200/60 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/editor" className="text-sm text-slate-600 hover:text-blue-600 transition-colors">
              ← Editor
            </Link>
            <span className="text-slate-300">|</span>
            <span className="text-sm font-medium text-slate-700">Admin — Starter Bits</span>
          </div>
          <span className="text-xs font-semibold bg-red-50 text-red-600 border border-red-200 px-2.5 py-1 rounded-full">
            Admin Only
          </span>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">

        {/* ── Stats bar ── */}
        <div className="grid grid-cols-3 gap-4">
          {[
            { label: 'Total Bits', value: bits.length, color: 'text-slate-700' },
            { label: 'In Starter Set', value: starterCount, color: 'text-emerald-600' },
            { label: 'Not in Starter', value: bits.length - starterCount, color: 'text-slate-500' },
          ].map(stat => (
            <div
              key={stat.label}
              className="bg-white rounded-2xl border border-slate-200 px-5 py-4 shadow-sm"
            >
              <p className="text-xs text-slate-500 mb-1">{stat.label}</p>
              <p className={`text-2xl font-bold ${stat.color}`}>{stat.value}</p>
            </div>
          ))}
        </div>

        {/* ── Filters ── */}
        <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 shadow-sm flex flex-wrap gap-3 items-center">
          <input
            type="text"
            placeholder="Search name, description, tags…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="flex-1 min-w-[200px] h-9 rounded-lg border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <select
            value={filterCategory}
            onChange={e => setFilterCategory(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            <option value="all">All categories</option>
            {CATEGORIES.map(c => (
              <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>
            ))}
          </select>
          <select
            value={filterStarter}
            onChange={e => setFilterStarter(e.target.value as typeof filterStarter)}
            className="h-9 rounded-lg border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            <option value="all">Starter: All</option>
            <option value="starter">In Starter Set</option>
            <option value="non-starter">Not in Starter</option>
          </select>
          {(search || filterCategory !== 'all' || filterStarter !== 'all') && (
            <button
              onClick={() => { setSearch(''); setFilterCategory('all'); setFilterStarter('all') }}
              className="text-xs text-slate-500 hover:text-red-500 transition-colors"
            >
              Clear filters
            </button>
          )}
          <span className="text-xs text-slate-400 ml-auto">{filtered.length} / {bits.length} shown</span>
        </div>

        {/* ── Global error ── */}
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-xl">
            {error}
          </div>
        )}

        {/* ── Bit list ── */}
        {filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 px-6 py-12 text-center">
            <p className="text-slate-400 text-sm">
              {bits.length === 0
                ? "You haven't uploaded any bits yet."
                : 'No bits match your filters.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map(bit => (
              <BitRow
                key={bit.id}
                bit={bit}
                isEditing={editingId === bit.id}
                editState={editingId === bit.id ? editState : null}
                isSaving={saving === bit.id}
                onToggleStarter={() => toggleStarter(bit)}
                onTogglePublic={() => togglePublic(bit)}
                onStartEdit={() => startEdit(bit)}
                onOpenEditor={() => setEditorBitId(bit.id)}
                onSaveEdit={() => saveEdit(bit.id)}
                onCancelEdit={cancelEdit}
                onEditStateChange={setEditState}
              />
            ))}
          </div>
        )}
      </main>

      <BitEditorModal
        bitId={editorBitId}
        onClose={() => setEditorBitId(null)}
        onSaved={() => {
          // Refresh thumbnail/name in the list after a save
          setEditorBitId(null)
        }}
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
// BitRow sub-component
// ---------------------------------------------------------------------------
interface BitRowProps {
  bit: AdminBit
  isEditing: boolean
  editState: EditState | null
  isSaving: boolean
  onToggleStarter: () => void
  onTogglePublic: () => void
  onStartEdit: () => void
  onOpenEditor: () => void
  onSaveEdit: () => void
  onCancelEdit: () => void
  onEditStateChange: (s: EditState) => void
}

function BitRow({
  bit, isEditing, editState, isSaving,
  onToggleStarter, onTogglePublic,
  onStartEdit, onOpenEditor, onSaveEdit, onCancelEdit, onEditStateChange,
}: BitRowProps) {
  const thumb = thumbnailSrc(bit.thumbnail_path)

  return (
    <div className={`bg-white rounded-2xl border shadow-sm transition-all ${
      bit.is_starter ? 'border-emerald-200' : 'border-slate-200'
    }`}>
      <div className="p-4 flex gap-4 items-start">

        {/* Thumbnail */}
        <div className="relative w-16 h-16 shrink-0 rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
          {thumb ? (
            <Image src={thumb} alt={bit.name} fill className="object-cover" sizes="64px" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <svg className="w-6 h-6 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                  d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
              </svg>
            </div>
          )}
        </div>

        {/* Main content — view or edit mode */}
        <div className="flex-1 min-w-0">
          {isEditing && editState ? (
            <EditForm
              editState={editState}
              onChange={onEditStateChange}
              onSave={onSaveEdit}
              onCancel={onCancelEdit}
              isSaving={isSaving}
            />
          ) : (
            <ViewMode
              bit={bit}
              isSaving={isSaving}
              onToggleStarter={onToggleStarter}
              onTogglePublic={onTogglePublic}
              onStartEdit={onStartEdit}
              onOpenEditor={onOpenEditor}
            />
          )}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// ViewMode
// ---------------------------------------------------------------------------
function ViewMode({
  bit, isSaving, onToggleStarter, onTogglePublic, onStartEdit, onOpenEditor,
}: {
  bit: AdminBit
  isSaving: boolean
  onToggleStarter: () => void
  onTogglePublic: () => void
  onStartEdit: () => void
  onOpenEditor: () => void
}) {
  return (
    <>
      {/* Top row */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-slate-800 text-sm truncate">{bit.name}</span>
            {bit.is_starter && (
              <span className="shrink-0 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full">
                ★ Starter
              </span>
            )}
            <span className="shrink-0 text-xs bg-slate-100 text-slate-500 border border-slate-200 px-2 py-0.5 rounded-full capitalize">
              {bit.category}
            </span>
            {bit.is_public && (
              <span className="shrink-0 text-xs bg-blue-50 text-blue-600 border border-blue-200 px-2 py-0.5 rounded-full">
                Public
              </span>
            )}
          </div>
          {bit.description && (
            <p className="text-xs text-slate-500 mt-1 line-clamp-1">{bit.description}</p>
          )}
          {bit.tags.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1.5">
              {bit.tags.slice(0, 6).map(tag => (
                <span key={tag} className="text-xs bg-slate-50 text-slate-400 border border-slate-100 px-1.5 py-0.5 rounded-md">
                  {tag}
                </span>
              ))}
              {bit.tags.length > 6 && (
                <span className="text-xs text-slate-400">+{bit.tags.length - 6}</span>
              )}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-slate-400">order {bit.display_order}</span>
          <button
            onClick={onStartEdit}
            disabled={isSaving}
            className="text-xs text-slate-500 hover:text-blue-600 border border-slate-200 hover:border-blue-300 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-40"
          >
            Edit
          </button>
          <button
            onClick={onOpenEditor}
            disabled={isSaving}
            className="text-xs text-slate-500 hover:text-violet-600 border border-slate-200 hover:border-violet-300 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-40"
          >
            Bit Editor
          </button>
        </div>
      </div>

      {/* Bottom toggles */}
      <div className="flex items-center gap-3 mt-3 pt-3 border-t border-slate-100">
        {/* Starter toggle */}
        <button
          onClick={onToggleStarter}
          disabled={isSaving}
          className={`flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors disabled:opacity-40 ${
            bit.is_starter
              ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
              : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
          }`}
        >
          <span className={`w-3 h-3 rounded-sm border-2 flex items-center justify-center shrink-0 ${
            bit.is_starter ? 'bg-emerald-500 border-emerald-500' : 'border-slate-300'
          }`}>
            {bit.is_starter && (
              <svg className="w-2 h-2 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
              </svg>
            )}
          </span>
          In Starter Set
        </button>

        {/* Public toggle */}
        <button
          onClick={onTogglePublic}
          disabled={isSaving}
          className={`flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors disabled:opacity-40 ${
            bit.is_public
              ? 'bg-blue-50 text-blue-700 border-blue-300 hover:bg-blue-100'
              : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
          }`}
        >
          <span className={`w-3 h-3 rounded-sm border-2 flex items-center justify-center shrink-0 ${
            bit.is_public ? 'bg-blue-500 border-blue-500' : 'border-slate-300'
          }`}>
            {bit.is_public && (
              <svg className="w-2 h-2 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
              </svg>
            )}
          </span>
          Public
        </button>

        {/* Meta */}
        <div className="ml-auto flex gap-3 text-xs text-slate-400">
          {bit.vertex_count != null && <span>{bit.vertex_count.toLocaleString()} verts</span>}
          {bit.upload_date && <span>{formatDate(bit.upload_date)}</span>}
        </div>

        {isSaving && (
          <span className="text-xs text-blue-500 animate-pulse">Saving…</span>
        )}
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// EditForm
// ---------------------------------------------------------------------------
function EditForm({
  editState, onChange, onSave, onCancel, isSaving,
}: {
  editState: EditState
  onChange: (s: EditState) => void
  onSave: () => void
  onCancel: () => void
  isSaving: boolean
}) {
  const set = (patch: Partial<EditState>) => onChange({ ...editState, ...patch })

  return (
    <div className="space-y-3">
      {/* Name */}
      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
        <input
          value={editState.name}
          onChange={e => set({ name: e.target.value })}
          className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          placeholder="Bit name"
        />
      </div>

      {/* Description */}
      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
        <textarea
          value={editState.description}
          onChange={e => set({ description: e.target.value })}
          rows={2}
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          placeholder="Optional description"
        />
      </div>

      {/* Category + Order row */}
      <div className="flex gap-3">
        <div className="flex-1">
          <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
          <select
            value={editState.category}
            onChange={e => set({ category: e.target.value })}
            className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            {CATEGORIES.map(c => (
              <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>
            ))}
          </select>
        </div>
        <div className="w-28">
          <label className="block text-xs font-medium text-slate-600 mb-1">Display Order</label>
          <input
            type="number"
            value={editState.display_order}
            onChange={e => set({ display_order: parseInt(e.target.value, 10) || 0 })}
            className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
        </div>
      </div>

      {/* Tags */}
      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">
          Tags <span className="font-normal text-slate-400">(comma-separated)</span>
        </label>
        <input
          value={editState.tags}
          onChange={e => set({ tags: e.target.value })}
          className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          placeholder="robot, mech, sci-fi"
        />
      </div>

      {/* is_public toggle */}
      <label className="flex items-center gap-2 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={editState.is_public}
          onChange={e => set({ is_public: e.target.checked })}
          className="w-4 h-4 rounded text-blue-600"
        />
        <span className="text-sm text-slate-600">Make this bit publicly visible</span>
      </label>

      {/* Save / Cancel */}
      <div className="flex gap-2 pt-1">
        <button
          onClick={onSave}
          disabled={isSaving || !editState.name.trim()}
          className="flex-1 h-9 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white text-sm font-medium rounded-lg transition-colors"
        >
          {isSaving ? 'Saving…' : 'Save changes'}
        </button>
        <button
          onClick={onCancel}
          disabled={isSaving}
          className="px-4 h-9 border border-slate-200 hover:bg-slate-50 text-slate-600 text-sm rounded-lg transition-colors disabled:opacity-40"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
