'use client'

import { useState, useCallback } from 'react'
import { usePathname } from 'next/navigation'
import { useUser } from '@clerk/nextjs'
import { toast } from 'sonner'

// ─── Types ────────────────────────────────────────────────────────────────────

type Category = 'bug' | 'feature' | 'design' | 'general'

interface CategoryOption {
  value: Category
  label: string
  emoji: string
  description: string
}

const CATEGORIES: CategoryOption[] = [
  { value: 'bug',     label: 'Bug',     emoji: '🐛', description: 'Something is broken' },
  { value: 'feature', label: 'Feature', emoji: '💡', description: 'I have an idea' },
  { value: 'design',  label: 'Design',  emoji: '🎨', description: 'UX or visual issue' },
  { value: 'general', label: 'General', emoji: '👋', description: 'Other thoughts' },
]

// ─── StarRating ───────────────────────────────────────────────────────────────

function StarRating({
  value,
  onChange,
}: {
  value: number | null
  onChange: (v: number) => void
}) {
  const [hovered, setHovered] = useState<number | null>(null)

  return (
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((n) => {
        const active = hovered !== null ? n <= hovered : value !== null && n <= value
        return (
          <button
            key={n}
            type="button"
            aria-label={`${n} star`}
            onMouseEnter={() => setHovered(n)}
            onMouseLeave={() => setHovered(null)}
            onClick={() => onChange(n)}
            className="text-2xl leading-none transition-transform hover:scale-110 focus:outline-none"
          >
            <span className={active ? 'text-yellow-400' : 'text-slate-200'}> ★</span>
          </button>
        )
      })}
      {value !== null && (
        <span className="ml-2 text-xs text-slate-400">
          {['', 'Poor', 'Fair', 'Good', 'Great', 'Amazing'][value]}
        </span>
      )}
    </div>
  )
}

// ─── Modal ────────────────────────────────────────────────────────────────────

function FeedbackModal({ onClose }: { onClose: () => void }) {
  const pathname = usePathname()

  const [category, setCategory] = useState<Category>('general')
  const [rating, setRating] = useState<number | null>(null)
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)

  const submit = useCallback(async () => {
    if (!message.trim() || message.trim().length < 3) {
      toast.error('Please write a bit more before sending.')
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category, rating, message: message.trim(), page: pathname }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error((err as { error?: string }).error ?? 'Failed to send feedback')
      }

      setDone(true)
      // Auto-close after a moment
      setTimeout(onClose, 2200)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send feedback')
    } finally {
      setSubmitting(false)
    }
  }, [category, rating, message, pathname, onClose])

  return (
    <div
      className="fixed inset-0 z-[200] flex items-end justify-end p-4 sm:p-6"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="glass-panel rounded-[2rem] w-full max-w-sm shadow-2xl overflow-hidden">
        {done ? (
          /* ── Thank-you state ── */
          <div className="flex flex-col items-center justify-center gap-3 py-10 px-6 text-center">
            <span className="text-4xl">🙏</span>
            <h2 className="font-black text-slate-800 text-lg">Thanks for the feedback!</h2>
            <p className="text-sm text-slate-500">Your input shapes Atomic Rig. We'll review it shortly.</p>
          </div>
        ) : (
          <div className="p-5 flex flex-col gap-4">
            {/* Header */}
            <div className="flex items-center justify-between">
              <h2 className="font-black text-slate-800 text-base">Share Feedback</h2>
              <button
                onClick={onClose}
                className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            {/* Category picker */}
            <div className="grid grid-cols-4 gap-1.5">
              {CATEGORIES.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setCategory(c.value)}
                  title={c.description}
                  className={`
                    flex flex-col items-center gap-1 p-2 rounded-xl text-xs font-semibold transition-all
                    ${category === c.value
                      ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-300'
                      : 'text-slate-500 hover:bg-slate-50'}
                  `}
                >
                  <span className="text-lg leading-none">{c.emoji}</span>
                  <span>{c.label}</span>
                </button>
              ))}
            </div>

            {/* Message */}
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                category === 'bug'     ? "What happened? What did you expect?" :
                category === 'feature' ? "What would you like to be able to do?" :
                category === 'design'  ? "What felt off or confusing?" :
                "What's on your mind?"
              }
              rows={4}
              maxLength={2000}
              className="w-full resize-none rounded-xl border border-blue-100 bg-white/60 px-3 py-2.5 text-sm text-slate-700 placeholder-slate-300 focus:outline-none focus:ring-1 focus:ring-blue-300 transition"
            />

            {/* Rating */}
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-500">Overall experience (optional)</span>
              <StarRating value={rating} onChange={setRating} />
            </div>

            {/* Actions */}
            <div className="flex gap-2 pt-1">
              <button
                onClick={onClose}
                className="flex-1 rounded-full px-4 py-2 text-sm text-slate-500 hover:bg-slate-100 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={submit}
                disabled={submitting || message.trim().length < 3}
                className="flex-1 blue-glow-btn px-4 py-2 rounded-full text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              >
                {submitting ? 'Sending…' : 'Send Feedback'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── FeedbackWidget ───────────────────────────────────────────────────────────

/**
 * Floating feedback button rendered in the editor.
 * Only visible to signed-in users.
 */
export default function FeedbackWidget() {
  const { isSignedIn } = useUser()
  const [open, setOpen] = useState(false)

  if (!isSignedIn) return null

  return (
    <>
      {/* Floating trigger button */}
      <button
        onClick={() => setOpen(true)}
        className="
          fixed bottom-[4.5rem] left-4 z-[100]
          flex items-center gap-1.5 px-3 py-1.5
          glass-pill rounded-full
          text-xs font-semibold text-slate-600 hover:text-blue-600
          hover:shadow-md transition-all
          sm:bottom-[5rem]
        "
        data-tour="feedback-btn"
        aria-label="Open feedback form"
      >
        <span className="text-sm">💬</span>
        <span>Feedback</span>
      </button>

      {/* Modal */}
      {open && <FeedbackModal onClose={() => setOpen(false)} />}
    </>
  )
}
