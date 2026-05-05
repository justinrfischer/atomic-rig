'use client'

import { useEffect, useState } from 'react'

interface RegistryEntry {
  id: string
  category: string
  value: string
  is_predefined: boolean
  is_approved: boolean
  use_count: number
  created_by: string | null
  created_at: string
}

export default function BitLabelsClient() {
  const [labels, setLabels] = useState<RegistryEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'all' | 'user' | 'pending'>('user')

  useEffect(() => {
    fetch('/api/admin/bit-labels')
      .then((r) => r.json())
      .then((d) => { setLabels(d.labels ?? []); setLoading(false) })
  }, [])

  const toggleApproval = async (id: string, current: boolean) => {
    await fetch('/api/admin/bit-labels', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, is_approved: !current }),
    })
    setLabels((prev) => prev.map((l) => l.id === id ? { ...l, is_approved: !current } : l))
  }

  const deleteLabel = async (id: string) => {
    await fetch('/api/admin/bit-labels', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    })
    setLabels((prev) => prev.filter((l) => l.id !== id))
  }

  const filtered = labels.filter((l) => {
    if (filter === 'user') return !l.is_predefined
    if (filter === 'pending') return !l.is_predefined && !l.is_approved
    return true
  })

  const byCategory = filtered.reduce<Record<string, RegistryEntry[]>>((acc, l) => {
    ;(acc[l.category] ??= []).push(l)
    return acc
  }, {})

  if (loading) return <div className="p-8 text-slate-500">Loading...</div>

  return (
    <div className="p-8 max-w-4xl mx-auto space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-slate-800">Bit Label Registry</h1>
        <div className="flex gap-2">
          {(['all', 'user', 'pending'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-sm capitalize transition-colors ${
                filter === f
                  ? 'bg-blue-500 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:border-blue-300'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {Object.entries(byCategory).map(([category, entries]) => (
        <div key={category} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200">
            <span className="font-medium text-slate-700 capitalize">{category.replace('_', ' ')}</span>
            <span className="ml-2 text-xs text-slate-400">{entries.length} labels</span>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-slate-400 border-b border-slate-100">
                <th className="text-left px-5 py-2">Value</th>
                <th className="text-left px-5 py-2">Uses</th>
                <th className="text-left px-5 py-2">Created</th>
                <th className="text-left px-5 py-2">Status</th>
                <th className="px-5 py-2" />
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="border-b border-slate-50 hover:bg-slate-50/50">
                  <td className="px-5 py-2.5 font-mono text-slate-700">{entry.value}</td>
                  <td className="px-5 py-2.5 text-slate-500">{entry.use_count}</td>
                  <td className="px-5 py-2.5 text-slate-400">
                    {new Date(entry.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-5 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-xs ${
                      entry.is_approved ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                    }`}>
                      {entry.is_approved ? 'approved' : 'hidden'}
                    </span>
                  </td>
                  <td className="px-5 py-2.5">
                    <div className="flex gap-3 justify-end">
                      <button
                        onClick={() => toggleApproval(entry.id, entry.is_approved)}
                        className="text-xs text-blue-500 hover:text-blue-700"
                      >
                        {entry.is_approved ? 'Hide' : 'Approve'}
                      </button>
                      <button
                        onClick={() => deleteLabel(entry.id)}
                        className="text-xs text-red-400 hover:text-red-600"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      {filtered.length === 0 && (
        <p className="text-slate-400 text-center py-12">No labels in this view.</p>
      )}
    </div>
  )
}
