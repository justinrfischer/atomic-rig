'use client'

/**
 * StarterCollectionsClient
 *
 * Admin UI to view and edit all bit collections in the admin account.
 * Lets the admin toggle which collections are starter content and
 * edit metadata (name, description, tags, visibility, order) inline.
 */

import { useState, useMemo } from 'react'
import Image from 'next/image'
import Link from 'next/link'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface AdminCollection {
  id: string
  name: string
  description: string | null
  tags: string[]
  thumbnail_url: string | null
  root_bone: string | null
  bit_count: number
  is_public: boolean
  is_approved: boolean
  is_starter: boolean
  display_order: number
  created_at: string
}

interface EditState {
  name: string
  description: string
  tags: string   // comma-separated for editing
  is_public: boolean
  display_order: number
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  })
}

function rootBoneLabel(bone: string | null): string {
  if (!bone) return 'Full body'
  return bone.replace(/([A-Z])/g, ' $1').trim()
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
export default function StarterCollectionsClient({
  initialCollections,
}: {
  initialCollections: AdminCollection[]
}) {
  const [collections, setCollections] = useState<AdminCollection[]>(initialCollections)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editState, setEditState] = useState<EditState | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [filterStarter, setFilterStarter] = useState<'all' | 'starter' | 'non-starter'>('all')

  const starterCount = collections.filter(c => c.is_starter).length

  const filtered = useMemo(() => {
    return collections.filter(c => {
      const matchSearch =
        !search ||
        c.name.toLowerCase().includes(search.toLowerCase()) ||
        c.description?.toLowerCase().includes(search.toLowerCase()) ||
        c.tags.some(t => t.toLowerCase().includes(search.toLowerCase()))
      const matchStarter =
        filterStarter === 'all' ||
        (filterStarter === 'starter' && c.is_starter) ||
        (filterStarter === 'non-starter' && !c.is_starter)
      return matchSearch && matchStarter
    })
  }, [collections, search, filterStarter])

  async function patchCollection(id: string, updates: Partial<AdminCollection>) {
    setSaving(id)
    setError(null)
    try {
      const res = await fetch(`/api/admin/starter-collections/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'Failed to save')
        return false
      }
      setCollections(prev =>
        prev.map(c => (c.id === id ? { ...c, ...data.collection } : c))
      )
      return true
    } catch {
      setError('Network error — please try again.')
      return false
    } finally {
      setSaving(null)
    }
  }

  async function toggleStarter(col: AdminCollection) {
    await patchCollection(col.id, { is_starter: !col.is_starter })
  }

  async function togglePublic(col: AdminCollection) {
    await patchCollection(col.id, { is_public: !col.is_public })
  }

  function startEdit(col: AdminCollection) {
    setEditingId(col.id)
    setEditState({
      name: col.name,
      description: col.description ?? '',
      tags: col.tags.join(', '),
      is_public: col.is_public,
      display_order: col.display_order,
    })
    setError(null)
  }

  async function saveEdit(colId: string) {
    if (!editState) return
    const tags = editState.tags
      .split(',')
      .map(t => t.trim())
      .filter(Boolean)
    const ok = await patchCollection(colId, {
      name: editState.name.trim(),
      description: editState.description.trim() || undefined,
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

  return (
    <div className="h-screen overflow-y-auto bg-gradient-to-br from-slate-50 to-blue-50">

      {/* ── Header ── */}
      <header className="bg-white/80 backdrop-blur-sm border-b border-slate-200/60 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="text-sm text-slate-600 hover:text-blue-600 transition-colors">
              ← Admin
            </Link>
            <span className="text-slate-300">|</span>
            <span className="text-sm font-medium text-slate-700">Admin — Starter Bit Collections</span>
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
            { label: 'Total Bit Collections', value: collections.length, color: 'text-slate-700' },
            { label: 'Starter', value: starterCount, color: 'text-emerald-600' },
            { label: 'Not Starter', value: collections.length - starterCount, color: 'text-slate-500' },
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
            value={filterStarter}
            onChange={e => setFilterStarter(e.target.value as typeof filterStarter)}
            className="h-9 rounded-lg border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            <option value="all">Starter: All</option>
            <option value="starter">Starter Only</option>
            <option value="non-starter">Not Starter</option>
          </select>
          {(search || filterStarter !== 'all') && (
            <button
              onClick={() => { setSearch(''); setFilterStarter('all') }}
              className="text-xs text-slate-500 hover:text-red-500 transition-colors"
            >
              Clear filters
            </button>
          )}
          <span className="text-xs text-slate-400 ml-auto">{filtered.length} / {collections.length} shown</span>
        </div>

        {/* ── Global error ── */}
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-xl">
            {error}
          </div>
        )}

        {/* ── Collection list ── */}
        {filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 px-6 py-12 text-center">
            <p className="text-slate-400 text-sm">
              {collections.length === 0
                ? "You haven't saved any Bit Collections yet."
                : 'No Bit Collections match your filters.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map(col => (
              <CollectionRow
                key={col.id}
                col={col}
                isEditing={editingId === col.id}
                editState={editingId === col.id ? editState : null}
                isSaving={saving === col.id}
                onToggleStarter={() => toggleStarter(col)}
                onTogglePublic={() => togglePublic(col)}
                onStartEdit={() => startEdit(col)}
                onSaveEdit={() => saveEdit(col.id)}
                onCancelEdit={cancelEdit}
                onEditStateChange={setEditState}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  )
}

// ---------------------------------------------------------------------------
// CollectionRow
// ---------------------------------------------------------------------------
interface CollectionRowProps {
  col: AdminCollection
  isEditing: boolean
  editState: EditState | null
  isSaving: boolean
  onToggleStarter: () => void
  onTogglePublic: () => void
  onStartEdit: () => void
  onSaveEdit: () => void
  onCancelEdit: () => void
  onEditStateChange: (s: EditState) => void
}

function CollectionRow({
  col, isEditing, editState, isSaving,
  onToggleStarter, onTogglePublic,
  onStartEdit, onSaveEdit, onCancelEdit, onEditStateChange,
}: CollectionRowProps) {
  return (
    <div className={`bg-white rounded-2xl border shadow-sm transition-all ${
      col.is_starter ? 'border-emerald-200' : 'border-slate-200'
    }`}>
      <div className="p-4 flex gap-4 items-start">

        {/* Thumbnail */}
        <div className="relative w-16 h-16 shrink-0 rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
          {col.thumbnail_url ? (
            <Image src={col.thumbnail_url} alt={col.name} fill className="object-cover" sizes="64px" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <svg className="w-6 h-6 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                  d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            </div>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {isEditing && editState ? (
            <CollectionEditForm
              editState={editState}
              onChange={onEditStateChange}
              onSave={onSaveEdit}
              onCancel={onCancelEdit}
              isSaving={isSaving}
            />
          ) : (
            <CollectionViewMode
              col={col}
              isSaving={isSaving}
              onToggleStarter={onToggleStarter}
              onTogglePublic={onTogglePublic}
              onStartEdit={onStartEdit}
            />
          )}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// CollectionViewMode
// ---------------------------------------------------------------------------
function CollectionViewMode({
  col, isSaving, onToggleStarter, onTogglePublic, onStartEdit,
}: {
  col: AdminCollection
  isSaving: boolean
  onToggleStarter: () => void
  onTogglePublic: () => void
  onStartEdit: () => void
}) {
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-slate-800 text-sm truncate">{col.name}</span>
            {col.is_starter && (
              <span className="shrink-0 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full">
                ★ Starter
              </span>
            )}
            <span className="shrink-0 text-xs bg-slate-100 text-slate-500 border border-slate-200 px-2 py-0.5 rounded-full">
              {col.bit_count} bit{col.bit_count !== 1 ? 's' : ''}
            </span>
            {col.root_bone && (
              <span className="shrink-0 text-xs bg-violet-50 text-violet-600 border border-violet-200 px-2 py-0.5 rounded-full">
                {rootBoneLabel(col.root_bone)}
              </span>
            )}
            {col.is_public && (
              <span className="shrink-0 text-xs bg-blue-50 text-blue-600 border border-blue-200 px-2 py-0.5 rounded-full">
                Public
              </span>
            )}
          </div>
          {col.description && (
            <p className="text-xs text-slate-500 mt-1 line-clamp-1">{col.description}</p>
          )}
          {col.tags.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1.5">
              {col.tags.slice(0, 6).map(tag => (
                <span key={tag} className="text-xs bg-slate-50 text-slate-400 border border-slate-100 px-1.5 py-0.5 rounded-md">
                  {tag}
                </span>
              ))}
              {col.tags.length > 6 && (
                <span className="text-xs text-slate-400">+{col.tags.length - 6}</span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-slate-400">order {col.display_order}</span>
          <button
            onClick={onStartEdit}
            disabled={isSaving}
            className="text-xs text-slate-500 hover:text-blue-600 border border-slate-200 hover:border-blue-300 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-40"
          >
            Edit
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3 mt-3 pt-3 border-t border-slate-100">
        {/* Starter toggle */}
        <button
          onClick={onToggleStarter}
          disabled={isSaving}
          className={`flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors disabled:opacity-40 ${
            col.is_starter
              ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
              : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
          }`}
        >
          <span className={`w-3 h-3 rounded-sm border-2 flex items-center justify-center shrink-0 ${
            col.is_starter ? 'bg-emerald-500 border-emerald-500' : 'border-slate-300'
          }`}>
            {col.is_starter && (
              <svg className="w-2 h-2 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
              </svg>
            )}
          </span>
          Starter Bit Collection
        </button>

        {/* Public toggle */}
        <button
          onClick={onTogglePublic}
          disabled={isSaving}
          className={`flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors disabled:opacity-40 ${
            col.is_public
              ? 'bg-blue-50 text-blue-700 border-blue-300 hover:bg-blue-100'
              : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
          }`}
        >
          <span className={`w-3 h-3 rounded-sm border-2 flex items-center justify-center shrink-0 ${
            col.is_public ? 'bg-blue-500 border-blue-500' : 'border-slate-300'
          }`}>
            {col.is_public && (
              <svg className="w-2 h-2 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
              </svg>
            )}
          </span>
          Public
        </button>

        <div className="ml-auto flex gap-3 text-xs text-slate-400">
          <span>{formatDate(col.created_at)}</span>
        </div>

        {isSaving && (
          <span className="text-xs text-blue-500 animate-pulse">Saving…</span>
        )}
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// CollectionEditForm
// ---------------------------------------------------------------------------
function CollectionEditForm({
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
      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
        <input
          value={editState.name}
          onChange={e => set({ name: e.target.value })}
          className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          placeholder="Bit Collection name"
        />
      </div>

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

      <div className="flex gap-3">
        <div className="flex-1">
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

      <label className="flex items-center gap-2 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={editState.is_public}
          onChange={e => set({ is_public: e.target.checked })}
          className="w-4 h-4 rounded text-blue-600"
        />
        <span className="text-sm text-slate-600">Make this Bit Collection publicly visible</span>
      </label>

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
