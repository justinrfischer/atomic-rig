'use client'

/**
 * StarterAvatarsClient
 *
 * Admin UI to view and edit all avatars in the admin account.
 * Lets the admin toggle which avatars are starter content and
 * edit metadata (name, description, visibility, order) inline.
 */

import { useState, useMemo } from 'react'
import Image from 'next/image'
import Link from 'next/link'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface AdminAvatar {
  id: string
  name: string
  description: string | null
  thumbnail_url: string | null
  is_public: boolean
  is_starter: boolean
  display_order: number
  created_at: string
}

interface EditState {
  name: string
  description: string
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

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
export default function StarterAvatarsClient({
  initialAvatars,
}: {
  initialAvatars: AdminAvatar[]
}) {
  const [avatars, setAvatars] = useState<AdminAvatar[]>(initialAvatars)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editState, setEditState] = useState<EditState | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [filterStarter, setFilterStarter] = useState<'all' | 'starter' | 'non-starter'>('all')

  const starterCount = avatars.filter(a => a.is_starter).length

  const filtered = useMemo(() => {
    return avatars.filter(a => {
      const matchSearch =
        !search ||
        a.name.toLowerCase().includes(search.toLowerCase()) ||
        a.description?.toLowerCase().includes(search.toLowerCase())
      const matchStarter =
        filterStarter === 'all' ||
        (filterStarter === 'starter' && a.is_starter) ||
        (filterStarter === 'non-starter' && !a.is_starter)
      return matchSearch && matchStarter
    })
  }, [avatars, search, filterStarter])

  async function patchAvatar(id: string, updates: Partial<AdminAvatar>) {
    setSaving(id)
    setError(null)
    try {
      const res = await fetch(`/api/admin/starter-avatars/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'Failed to save')
        return false
      }
      setAvatars(prev =>
        prev.map(a => (a.id === id ? { ...a, ...data.avatar } : a))
      )
      return true
    } catch {
      setError('Network error — please try again.')
      return false
    } finally {
      setSaving(null)
    }
  }

  async function toggleStarter(avatar: AdminAvatar) {
    const enabling = !avatar.is_starter
    // Seeding requires both is_starter=true AND is_public=true.
    // Coerce is_public when enabling so the avatar is always seedable.
    await patchAvatar(avatar.id, enabling
      ? { is_starter: true, is_public: true }
      : { is_starter: false }
    )
  }

  async function togglePublic(avatar: AdminAvatar) {
    await patchAvatar(avatar.id, { is_public: !avatar.is_public })
  }

  function startEdit(avatar: AdminAvatar) {
    setEditingId(avatar.id)
    setEditState({
      name: avatar.name,
      description: avatar.description ?? '',
      is_public: avatar.is_public,
      display_order: avatar.display_order,
    })
    setError(null)
  }

  async function saveEdit(avatarId: string) {
    if (!editState) return
    const ok = await patchAvatar(avatarId, {
      name: editState.name.trim(),
      description: editState.description.trim() || undefined,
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
            <span className="text-sm font-medium text-slate-700">Admin — Starter Avatars</span>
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
            { label: 'Total Avatars', value: avatars.length, color: 'text-slate-700' },
            { label: 'Starter', value: starterCount, color: 'text-emerald-600' },
            { label: 'Not Starter', value: avatars.length - starterCount, color: 'text-slate-500' },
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
            placeholder="Search name or description…"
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
          <span className="text-xs text-slate-400 ml-auto">{filtered.length} / {avatars.length} shown</span>
        </div>

        {/* ── Global error ── */}
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-xl">
            {error}
          </div>
        )}

        {/* ── Avatar list ── */}
        {filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 px-6 py-12 text-center">
            <p className="text-slate-400 text-sm">
              {avatars.length === 0
                ? "You haven't saved any avatars yet."
                : 'No avatars match your filters.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map(avatar => (
              <AvatarRow
                key={avatar.id}
                avatar={avatar}
                isEditing={editingId === avatar.id}
                editState={editingId === avatar.id ? editState : null}
                isSaving={saving === avatar.id}
                onToggleStarter={() => toggleStarter(avatar)}
                onTogglePublic={() => togglePublic(avatar)}
                onStartEdit={() => startEdit(avatar)}
                onSaveEdit={() => saveEdit(avatar.id)}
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
// AvatarRow
// ---------------------------------------------------------------------------
interface AvatarRowProps {
  avatar: AdminAvatar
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

function AvatarRow({
  avatar, isEditing, editState, isSaving,
  onToggleStarter, onTogglePublic,
  onStartEdit, onSaveEdit, onCancelEdit, onEditStateChange,
}: AvatarRowProps) {
  return (
    <div className={`bg-white rounded-2xl border shadow-sm transition-all ${
      avatar.is_starter ? 'border-emerald-200' : 'border-slate-200'
    }`}>
      <div className="p-4 flex gap-4 items-start">

        {/* Thumbnail */}
        <div className="relative w-16 h-16 shrink-0 rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
          {avatar.thumbnail_url ? (
            <Image src={avatar.thumbnail_url} alt={avatar.name} fill className="object-cover" sizes="64px" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <svg className="w-6 h-6 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                  d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            </div>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {isEditing && editState ? (
            <AvatarEditForm
              editState={editState}
              onChange={onEditStateChange}
              onSave={onSaveEdit}
              onCancel={onCancelEdit}
              isSaving={isSaving}
            />
          ) : (
            <AvatarViewMode
              avatar={avatar}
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
// AvatarViewMode
// ---------------------------------------------------------------------------
function AvatarViewMode({
  avatar, isSaving, onToggleStarter, onTogglePublic, onStartEdit,
}: {
  avatar: AdminAvatar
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
            <span className="font-semibold text-slate-800 text-sm truncate">{avatar.name}</span>
            {avatar.is_starter && (
              <span className="shrink-0 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full">
                ★ Starter
              </span>
            )}
            {avatar.is_public && (
              <span className="shrink-0 text-xs bg-blue-50 text-blue-600 border border-blue-200 px-2 py-0.5 rounded-full">
                Public
              </span>
            )}
            {avatar.is_starter && !avatar.is_public && (
              <span className="shrink-0 text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-300 px-2 py-0.5 rounded-full"
                title="This avatar is marked as a starter but is not public — it will not be seeded to new users. Toggle Starter off and back on to fix.">
                ⚠ Not seeding
              </span>
            )}
          </div>
          {avatar.description && (
            <p className="text-xs text-slate-500 mt-1 line-clamp-1">{avatar.description}</p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-slate-400">order {avatar.display_order}</span>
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
            avatar.is_starter
              ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
              : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
          }`}
        >
          <span className={`w-3 h-3 rounded-sm border-2 flex items-center justify-center shrink-0 ${
            avatar.is_starter ? 'bg-emerald-500 border-emerald-500' : 'border-slate-300'
          }`}>
            {avatar.is_starter && (
              <svg className="w-2 h-2 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
              </svg>
            )}
          </span>
          Starter Avatar
        </button>

        {/* Public toggle */}
        <button
          onClick={onTogglePublic}
          disabled={isSaving}
          className={`flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors disabled:opacity-40 ${
            avatar.is_public
              ? 'bg-blue-50 text-blue-700 border-blue-300 hover:bg-blue-100'
              : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
          }`}
        >
          <span className={`w-3 h-3 rounded-sm border-2 flex items-center justify-center shrink-0 ${
            avatar.is_public ? 'bg-blue-500 border-blue-500' : 'border-slate-300'
          }`}>
            {avatar.is_public && (
              <svg className="w-2 h-2 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
              </svg>
            )}
          </span>
          Public
        </button>

        <div className="ml-auto text-xs text-slate-400">
          {formatDate(avatar.created_at)}
        </div>

        {isSaving && (
          <span className="text-xs text-blue-500 animate-pulse">Saving…</span>
        )}
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// AvatarEditForm
// ---------------------------------------------------------------------------
function AvatarEditForm({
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
          placeholder="Avatar name"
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

      <div className="flex gap-3 items-end">
        <div className="w-28">
          <label className="block text-xs font-medium text-slate-600 mb-1">Display Order</label>
          <input
            type="number"
            value={editState.display_order}
            onChange={e => set({ display_order: parseInt(e.target.value, 10) || 0 })}
            className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
        </div>
        <label className="flex items-center gap-2 cursor-pointer select-none mb-0.5">
          <input
            type="checkbox"
            checked={editState.is_public}
            onChange={e => set({ is_public: e.target.checked })}
            className="w-4 h-4 rounded text-blue-600"
          />
          <span className="text-sm text-slate-600">Publicly visible</span>
        </label>
      </div>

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
