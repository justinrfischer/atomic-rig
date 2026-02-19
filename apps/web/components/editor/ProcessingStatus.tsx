'use client'

import { useMemo } from 'react'
import { Check, Loader2, Pause, AlertCircle } from 'lucide-react'

interface ProcessingStatusProps {
  progress: number
  status: 'pending' | 'processing' | 'completed' | 'failed'
  error?: string
  onMinimize?: () => void
}

// Robot-themed processing step messages — cycles through variants
const STEP_VARIANTS = {
  step1: [
    'Scanning blueprints...',
    'Analyzing human imagery...',
    'Initializing optical sensors...',
    'Downloading visual data...',
  ],
  step2: [
    'Welding meshy bits...',
    'Forging polygons...',
    'Assembling micro-components...',
    'Bending metal vertices...',
  ],
  step3: [
    'Bolting on textures...',
    'Spray-painting surfaces...',
    'Applying robo-finish...',
    'UV-mapping the thingamajig...',
  ],
  step4: [
    'Final factory inspection...',
    'Quality control scan...',
    'Running diagnostics...',
    'Polishing output buffer...',
  ],
}

function getStepMessage(stepKey: keyof typeof STEP_VARIANTS): string {
  const variants = STEP_VARIANTS[stepKey]
  // Use a "random" index that's stable within a given second
  const index = Math.floor(Date.now() / 8000) % variants.length
  return variants[index]
}

interface Step {
  key: keyof typeof STEP_VARIANTS
  icon: string
  threshold: number // progress threshold to start this step
}

const STEPS: Step[] = [
  { key: 'step1', icon: '🔧', threshold: 0 },
  { key: 'step2', icon: '⚙️', threshold: 25 },
  { key: 'step3', icon: '🔩', threshold: 55 },
  { key: 'step4', icon: '🛠️', threshold: 80 },
]

export default function ProcessingStatus({
  progress,
  status,
  error,
  onMinimize,
}: ProcessingStatusProps) {
  const estimatedTimeRemaining = useMemo(() => {
    if (progress <= 0) return 'Calculating...'
    if (progress >= 95) return 'Almost done...'
    // Rough estimate: assume 45s total for balanced quality
    const totalSeconds = 45
    const remaining = Math.round(totalSeconds * (1 - progress / 100))
    return `${remaining}s`
  }, [progress])

  if (status === 'failed') {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-red-500">
          <AlertCircle className="w-5 h-5" />
          <span className="font-medium">Generation Failed</span>
        </div>
        {error && (
          <p className="text-sm text-red-600 bg-red-50 rounded-2xl p-3 border border-red-200">
            {error}
          </p>
        )}
        <p className="text-xs text-slate-400">
          Your credit has been refunded, human. Try again with a different image.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Steps */}
      <div className="space-y-2">
        {STEPS.map((step) => {
          const isComplete = progress > step.threshold + 20
          const isActive =
            progress >= step.threshold && progress <= step.threshold + 20
          const isPending = progress < step.threshold

          return (
            <div
              key={step.key}
              className={`flex items-center gap-3 text-sm transition-opacity ${
                isPending ? 'opacity-40' : 'opacity-100'
              }`}
            >
              <span className="text-base">{step.icon}</span>
              <span className={`flex-1 ${isActive ? 'text-slate-700' : 'text-slate-500'}`}>
                {getStepMessage(step.key)}
              </span>
              {isComplete && <Check className="w-4 h-4 text-emerald-500" />}
              {isActive && <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />}
              {isPending && <Pause className="w-4 h-4 text-slate-300" />}
            </div>
          )
        })}
      </div>

      {/* Progress bar */}
      <div>
        <div className="h-2 bg-blue-100/60 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-full transition-all duration-500 ease-out"
            style={{ width: `${Math.min(progress, 100)}%` }}
          />
        </div>
        <div className="flex justify-between mt-1.5">
          <span className="text-xs text-slate-400">{progress}%</span>
          <span className="text-xs text-slate-400">
            Est. remaining: {estimatedTimeRemaining}
          </span>
        </div>
      </div>

      {/* Robot quip */}
      <p className="text-sm text-slate-400 italic">
        Continue building robots, human. I&apos;ll beep when your part is ready.
      </p>

      {/* Minimize button */}
      {onMinimize && (
        <button
          onClick={onMinimize}
          className="w-full px-3 py-2 text-sm text-slate-500 hover:text-slate-700 bg-blue-50/60 hover:bg-blue-100/40 rounded-xl transition-colors"
        >
          Minimize to Background
        </button>
      )}
    </div>
  )
}
