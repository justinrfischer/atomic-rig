'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useUser } from '@clerk/nextjs'

// ── Tour step definitions ────────────────────────────────────────────────────

interface TourStep {
  target: string | null // data-tour value; null = centred in viewport
  title: string
  body: string
}

const TOUR_STEPS: TourStep[] = [
  {
    target: null,
    title: 'Welcome to Atomic Rig! ⚛️',
    body: "Everything here is made of Bits — the smallest unit of your character. Snap enough of them together and you've got a rig. Let's take a quick tour of the workshop.",
  },
  {
    target: null,
    title: 'Your Free Starter Kit is Ready! 🎁',
    body: "We've loaded you up with free starter Bits, a curated Bit Collection, and a ready-to-use avatar — all yours to keep. Find your Bit Collection and avatar in the Library. Swap parts, add more, make it yours.",
  },
  {
    target: 'viewport',
    title: 'The Nucleus 🔬',
    body: 'This is your 3D canvas — the center of everything. Right-click and drag to orbit your character, scroll to zoom, middle-click to pan.',
  },
  {
    target: 'library-tab',
    title: 'The Elements Table 🔩',
    body: 'The Library is your periodic table of parts — helmets, shoulder pads, jet packs, and more. Click any Bit to attach it to the skeleton, or drag it straight onto a bone.',
  },
  {
    target: 'editor-tab',
    title: 'The Lab ⚗️',
    body: 'Select a Bit, then open Editor to fine-tune its position, rotation, and scale with precision handles. Adjust material color, metalness, and roughness too — changes bake into your final export.',
  },
  {
    target: 'outliner-tab',
    title: 'The Molecular Structure 🧬',
    body: "The Outliner shows every Bit on your rig, organized by bone. Perfect for selecting parts that are buried under other geometry or hard to click in the viewport.",
  },
  {
    target: 'animation-controls',
    title: 'Set It in Motion 💃',
    body: 'Hit Play to preview your character animating. Blend between idle, walk, and emote clips — or load custom Mixamo FBX animations. What you see is what exports.',
  },
  {
    target: 'generate-btn',
    title: 'Atomic Synthesis ✨',
    body: 'Got a reference image? Image-to-3D transmutes photos, sketches, or concept art into a 3D Bit using AI credits. Attach it to any bone and keep building.',
  },
  {
    target: 'nav-menu',
    title: 'Mission Control 🚀',
    body: 'The Menu is your command center. Save or auto-save your avatar, undo/redo any change, download a platform-ready GLB, share a link, or list your creation on the Marketplace.',
  },
  {
    target: 'feedback-btn',
    title: 'You Have the Power 💬',
    body: "You're a beta tester — your feedback is what shapes Atomic Rig into something great. Hit this button to report bugs, pitch features, or just tell us how it feels.",
  },
  {
    target: null,
    title: "You're Ready to Build! ⚛️",
    body: 'Go assemble something extraordinary, atom by atom. The "🗺️ Take the Tour" option in the Menu brings this back anytime.',
  },
]

// ── Spotlight rect type ──────────────────────────────────────────────────────

interface TargetRect {
  top: number
  left: number
  width: number
  height: number
}

const SPOTLIGHT_PAD = 10 // px around the highlighted element

// ── Props ────────────────────────────────────────────────────────────────────

interface OnboardingTourProps {
  onRegisterStart: (fn: () => void) => void
}

// ── Component ────────────────────────────────────────────────────────────────

export default function OnboardingTour({ onRegisterStart }: OnboardingTourProps) {
  const [step, setStep] = useState<number | null>(null)
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  const { isLoaded, user } = useUser()

  // Register the imperative start function with the parent
  useEffect(() => {
    onRegisterStart(() => setStep(0))
  }, [onRegisterStart])

  // Auto-start if pending flag is set (e.g. after VIP welcome claim)
  useEffect(() => {
    if (typeof window !== 'undefined' && localStorage.getItem('robomill_tour_pending') === '1') {
      localStorage.removeItem('robomill_tour_pending')
      setStep(0)
    }
  }, [])

  // Auto-start for brand-new users who arrive at the editor via the sign-up flow
  // (bypassing /welcome). Triggers within 24 hours of account creation if the
  // tour hasn't been completed or explicitly queued via robomill_tour_pending.
  useEffect(() => {
    if (!isLoaded || !user) return
    if (typeof window === 'undefined') return
    if (localStorage.getItem('robomill_tour_complete')) return
    if (localStorage.getItem('robomill_tour_pending')) return

    const createdAt = user.createdAt
    const NEW_USER_WINDOW_MS = 24 * 60 * 60 * 1000 // 24 hours
    if (createdAt && Date.now() - createdAt.getTime() < NEW_USER_WINDOW_MS) {
      setStep(0)
    }
  }, [isLoaded, user])

  // Measure target element whenever step changes
  useEffect(() => {
    if (step === null) {
      setTargetRect(null)
      return
    }
    const tourTarget = TOUR_STEPS[step]?.target
    if (!tourTarget) {
      setTargetRect(null)
      return
    }

    const el = document.querySelector<HTMLElement>(`[data-tour="${tourTarget}"]`)
    if (!el) {
      setTargetRect(null)
      return
    }

    const rect = el.getBoundingClientRect()
    setTargetRect({ top: rect.top, left: rect.left, width: rect.width, height: rect.height })
  }, [step])

  const completeTour = useCallback(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('robomill_tour_complete', '1')
    }
    setStep(null)
  }, [])

  const next = useCallback(() => {
    if (step === null) return
    if (step >= TOUR_STEPS.length - 1) {
      completeTour()
      return
    }
    setStep(step + 1)
  }, [step, completeTour])

  const back = useCallback(() => {
    if (step !== null && step > 0) setStep(step - 1)
  }, [step])

  if (step === null) return null

  const currentStep = TOUR_STEPS[step]
  const isFirst = step === 0
  const isLast = step === TOUR_STEPS.length - 1

  // ── Spotlight geometry ────────────────────────────────────────────────────

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1920
  const vh = typeof window !== 'undefined' ? window.innerHeight : 1080

  // Treat very-large targets (e.g. full-screen canvas) as centred — spotlight would be invisible anyway
  const targetIsFullscreen = targetRect
    ? targetRect.width > vw * 0.7 || targetRect.height > vh * 0.7
    : false
  const isCentred = !currentStep.target || !targetRect || targetIsFullscreen

  let highlightTop = 0
  let highlightLeft = 0
  let highlightWidth = 0
  let highlightHeight = 0

  if (targetRect && !isCentred) {
    highlightTop = targetRect.top - SPOTLIGHT_PAD
    highlightLeft = targetRect.left - SPOTLIGHT_PAD
    highlightWidth = targetRect.width + SPOTLIGHT_PAD * 2
    highlightHeight = targetRect.height + SPOTLIGHT_PAD * 2
  }

  // ── Popup positioning ─────────────────────────────────────────────────────

  const POPUP_WIDTH = 320
  const POPUP_OFFSET = 14

  let popupTop: number
  let popupLeft: number

  if (isCentred) {
    popupTop = vh / 2 - 150
    popupLeft = vw / 2 - POPUP_WIDTH / 2
  } else if (targetRect) {
    // Prefer below the target; flip above if too close to bottom
    const below = targetRect.top + targetRect.height + SPOTLIGHT_PAD + POPUP_OFFSET
    const above = targetRect.top - SPOTLIGHT_PAD - POPUP_OFFSET - 240 // approx card height

    // If target is so large it fills the viewport, centre the popup instead
    if (targetRect.height > vh * 0.7) {
      popupTop = vh / 2 - 150
    } else {
      popupTop = below + 240 < vh ? below : above
    }

    // Vertically clamp to within the viewport
    popupTop = Math.max(12, Math.min(popupTop, vh - 260))
    // Horizontally centred on the target, clamped to viewport with 12px margin
    popupLeft = Math.max(12, Math.min(targetRect.left + targetRect.width / 2 - POPUP_WIDTH / 2, vw - POPUP_WIDTH - 12))
  } else {
    popupTop = vh / 2 - 150
    popupLeft = vw / 2 - POPUP_WIDTH / 2
  }

  return (
    <>
      {/* ── Spotlight overlay (four rects surrounding the target) ── */}
      <div className="fixed inset-0 pointer-events-none" style={{ zIndex: 9998 }}>
        {isCentred ? (
          // Full dim for centred steps
          <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.55)', transition: 'all 200ms ease' }} />
        ) : (
          <>
            {/* Top */}
            <div
              className="absolute left-0 right-0 top-0"
              style={{
                height: highlightTop,
                background: 'rgba(0,0,0,0.55)',
                transition: 'all 200ms ease',
              }}
            />
            {/* Bottom */}
            <div
              className="absolute left-0 right-0"
              style={{
                top: highlightTop + highlightHeight,
                bottom: 0,
                background: 'rgba(0,0,0,0.55)',
                transition: 'all 200ms ease',
              }}
            />
            {/* Left */}
            <div
              className="absolute"
              style={{
                top: highlightTop,
                left: 0,
                width: highlightLeft,
                height: highlightHeight,
                background: 'rgba(0,0,0,0.55)',
                transition: 'all 200ms ease',
              }}
            />
            {/* Right */}
            <div
              className="absolute"
              style={{
                top: highlightTop,
                left: highlightLeft + highlightWidth,
                right: 0,
                height: highlightHeight,
                background: 'rgba(0,0,0,0.55)',
                transition: 'all 200ms ease',
              }}
            />
            {/* Highlight ring */}
            <div
              className="absolute rounded-xl ring-2 ring-blue-400/60"
              style={{
                top: highlightTop,
                left: highlightLeft,
                width: highlightWidth,
                height: highlightHeight,
                transition: 'all 200ms ease',
                pointerEvents: 'none',
              }}
            />
          </>
        )}
      </div>

      {/* ── Tour popup card ── */}
      <div
        ref={popupRef}
        className="fixed select-none"
        style={{
          zIndex: 9999,
          top: popupTop,
          left: popupLeft,
          width: POPUP_WIDTH,
          transition: 'top 200ms ease, left 200ms ease',
        }}
      >
        <div
          className="rounded-2xl px-6 py-5 shadow-2xl"
          style={{
            background: 'rgba(15, 23, 42, 0.97)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            border: '1px solid rgba(255,255,255,0.1)',
          }}
        >
          {/* Title */}
          <h3 className="text-base font-bold text-white mb-2 leading-snug">{currentStep.title}</h3>

          {/* Body */}
          <p className="text-sm text-slate-300 leading-relaxed">{currentStep.body}</p>

          {/* Footer */}
          <div className="flex items-center mt-5 gap-2">
            {/* Skip */}
            <button
              onClick={completeTour}
              className="text-xs text-slate-500 hover:text-slate-300 transition-colors flex-shrink-0"
            >
              Skip tour
            </button>

            {/* Step counter */}
            <span className="text-xs text-slate-600 flex-1 text-center">
              {step + 1} of {TOUR_STEPS.length}
            </span>

            {/* Back */}
            <button
              onClick={back}
              disabled={isFirst}
              className="px-3 py-1.5 text-xs text-slate-400 hover:text-white border border-slate-700 hover:border-slate-500 rounded-xl transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              ← Back
            </button>

            {/* Next / Finish */}
            <button
              onClick={next}
              className="px-4 py-1.5 text-xs font-bold text-white rounded-xl transition-all"
              style={{ background: 'linear-gradient(135deg, #3b82f6 0%, #6366f1 100%)' }}
            >
              {isLast ? 'Start building! 🚀' : 'Next →'}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
