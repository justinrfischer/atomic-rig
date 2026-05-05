'use client'

import { useState } from 'react'

export type LabelCategoryOption = { value: string; label: string }
export type LabelCategoryDef = {
  id: string
  label: string
  description: string
  multiSelect: boolean
  options: LabelCategoryOption[]
}

interface LabelPickerProps {
  categories: LabelCategoryDef[]
  selected: Record<string, string[]>
  onChange: (category: string, values: string[]) => void
  disabled?: boolean
}

export default function LabelPicker({ categories, selected, onChange, disabled = false }: LabelPickerProps) {
  const [newLabelInputs, setNewLabelInputs] = useState<Record<string, string>>({})

  const toggle = (categoryId: string, value: string, multiSelect: boolean) => {
    if (disabled) return
    const current = selected[categoryId] ?? []
    if (multiSelect) {
      onChange(
        categoryId,
        current.includes(value) ? current.filter((v) => v !== value) : [...current, value],
      )
    } else {
      onChange(categoryId, current.includes(value) ? [] : [value])
    }
  }

  const addCustomLabel = (categoryId: string) => {
    if (disabled) return
    const raw = (newLabelInputs[categoryId] ?? '').trim().toLowerCase().replace(/\s+/g, '-')
    if (!raw) return
    const current = selected[categoryId] ?? []
    if (!current.includes(raw)) onChange(categoryId, [...current, raw])
    setNewLabelInputs((prev) => ({ ...prev, [categoryId]: '' }))
  }

  return (
    <div className="space-y-5">
      {categories.map((cat) => (
        <div key={cat.id}>
          <div className="flex items-baseline gap-2 mb-2">
            <span className="text-sm font-medium text-slate-600">{cat.label}</span>
            <span className="text-xs text-slate-400">{cat.description}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {cat.options.map((opt) => {
              const isSelected = (selected[cat.id] ?? []).includes(opt.value)
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={disabled}
                  onClick={() => toggle(cat.id, opt.value, cat.multiSelect)}
                  className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                    isSelected
                      ? 'bg-blue-500 border-blue-500 text-white'
                      : 'bg-white/60 border-blue-200 text-slate-600 hover:border-blue-400'
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}
            {(selected[cat.id] ?? [])
              .filter((v) => !cat.options.some((o) => o.value === v))
              .map((custom) => (
                <button
                  key={custom}
                  type="button"
                  disabled={disabled}
                  onClick={() => toggle(cat.id, custom, cat.multiSelect)}
                  className="px-3 py-1 rounded-full text-xs font-medium border transition-colors disabled:opacity-50 disabled:cursor-not-allowed bg-purple-500 border-purple-500 text-white"
                >
                  {custom} ✕
                </button>
              ))}
            {!disabled && (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  placeholder="+ add"
                  value={newLabelInputs[cat.id] ?? ''}
                  onChange={(e) => setNewLabelInputs((prev) => ({ ...prev, [cat.id]: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomLabel(cat.id) } }}
                  className="w-20 px-2 py-1 text-xs border border-dashed border-slate-300 rounded-full bg-transparent focus:outline-none focus:border-blue-400"
                />
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
