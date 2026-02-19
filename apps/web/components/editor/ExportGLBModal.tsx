'use client'

/**
 * ExportGLBModal
 *
 * Allows users to select a target platform, see live validation results,
 * and download their avatar as a .glb file.
 *
 * Paid gate: if NEXT_PUBLIC_ENABLE_GLB_EXPORT is not 'true', show an upgrade CTA
 * (with validation panel still visible so users know what they'd get).
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import { useAvatarStore } from '@/lib/avatarStore'
import { exportAvatarGLB, downloadGLB } from '@/lib/glbExport'
import { EXPORT_TARGETS } from '@/lib/exportTargets/index'
import type { ValidationIssue } from '@/lib/validators/vrchat'

// ---------------------------------------------------------------------------
// Feature flag — bypass paid gate during development
// ---------------------------------------------------------------------------
const EXPORT_ENABLED = process.env.NEXT_PUBLIC_ENABLE_GLB_EXPORT === 'true'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ExportGLBModalProps {
  isOpen: boolean
  onClose: () => void
}

interface ValidationState {
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
  formatterWarnings: string[]
  ran: boolean
  running: boolean
}

const emptyValidation: ValidationState = {
  errors: [],
  warnings: [],
  formatterWarnings: [],
  ran: false,
  running: false,
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function ExportGLBModal({ isOpen, onClose }: ExportGLBModalProps) {
  const placedBits = useAvatarStore((state) => state.placedBits)
  const avatarName = useAvatarStore((state) => state.avatarName)

  // Keep refs so runValidation always reads the latest values without being
  // in its useCallback dep array — this prevents the validation useEffect from
  // re-running on every drag-frame position update (which would spam exportAvatarGLB
  // and flood Clerk's token endpoint with re-renders → HTTP 429).
  const placedBitsRef = useRef(placedBits)
  const avatarNameRef = useRef(avatarName)
  useEffect(() => { placedBitsRef.current = placedBits }, [placedBits])
  useEffect(() => { avatarNameRef.current = avatarName }, [avatarName])

  const [selectedTargetId, setSelectedTargetId] = useState('vrchat-pc')
  const [validation, setValidation] = useState<ValidationState>(emptyValidation)
  const [isExporting, setIsExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  const selectedTarget = EXPORT_TARGETS.find((t) => t.id === selectedTargetId) ?? EXPORT_TARGETS[0]

  // Run validation preview whenever the modal opens or the target changes.
  // Does NOT depend on placedBits/avatarName directly — reads from refs instead
  // to avoid recreating on every drag-frame store update.
  const runValidation = useCallback(async () => {
    setValidation((v) => ({ ...v, running: true, ran: false }))
    setExportError(null)

    const result = await exportAvatarGLB(placedBitsRef.current, {
      targetId: selectedTargetId,
      avatarName: avatarNameRef.current,
    })

    setValidation({
      errors: result.errors.map((msg) => ({ rule: 'export', message: msg, severity: 'error' as const })),
      warnings: result.warnings.map((msg) => ({ rule: 'export', message: msg, severity: 'warning' as const })),
      formatterWarnings: [],
      ran: true,
      running: false,
    })
  }, [selectedTargetId])  // placedBits/avatarName intentionally excluded — read via refs above

  // Re-run validation when modal opens or target changes
  useEffect(() => {
    if (!isOpen) return
    runValidation()
  }, [isOpen, selectedTargetId, runValidation])

  // Reset state when modal closes
  useEffect(() => {
    if (!isOpen) {
      setValidation(emptyValidation)
      setExportError(null)
      setIsExporting(false)
    }
  }, [isOpen])

  if (!isOpen) return null

  const hasBlockingErrors = validation.errors.length > 0
  const canDownload = EXPORT_ENABLED && validation.ran && !hasBlockingErrors && !isExporting

  // -------------------------------------------------------------------------
  // Handlers
  // -------------------------------------------------------------------------

  const handleDownload = async () => {
    if (!canDownload) return

    setIsExporting(true)
    setExportError(null)

    try {
      const result = await exportAvatarGLB(placedBitsRef.current, {
        targetId: selectedTargetId,
        avatarName: avatarNameRef.current,
      })

      if (result.success && result.blob) {
        downloadGLB(result.blob, avatarName)
        onClose()
      } else {
        setExportError(result.errors.join('\n') || 'Export failed for an unknown reason.')
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : String(err))
    } finally {
      setIsExporting(false)
    }
  }

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-blue-950/20 backdrop-blur-sm">
      <div className="glass-panel rounded-[2rem] w-full max-w-lg mx-4 shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-blue-100/40">
          <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
            <svg className="w-5 h-5 neon-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Download GLB
          </h2>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 transition-colors"
            aria-label="Close"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="px-5 py-4 space-y-5">
          {/* Target selector */}
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1.5">
              Export Target
            </label>
            <select
              value={selectedTargetId}
              onChange={(e) => setSelectedTargetId(e.target.value)}
              className="w-full bg-white/60 border border-blue-200 text-slate-800 text-sm rounded-xl px-3 py-2 focus:outline-none focus:ring-1 focus:ring-blue-400"
            >
              {EXPORT_TARGETS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-slate-400">{selectedTarget.description}</p>
          </div>

          {/* Validation panel */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-slate-600">Validation</span>
              {validation.running && (
                <span className="text-xs text-slate-400 flex items-center gap-1">
                  <svg className="animate-spin w-3 h-3" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Running…
                </span>
              )}
              {validation.ran && !validation.running && (
                <button
                  onClick={runValidation}
                  className="text-xs text-blue-500 hover:text-blue-600 transition-colors"
                >
                  Re-check
                </button>
              )}
            </div>

            <div className="bg-blue-50/60 border border-blue-100 rounded-2xl divide-y divide-blue-100 max-h-52 overflow-y-auto">
              {!validation.ran && !validation.running && (
                <div className="px-3 py-2 text-xs text-slate-400">Waiting to run…</div>
              )}

              {validation.ran && validation.errors.length === 0 && validation.warnings.length === 0 && (
                <div className="px-3 py-2.5 flex items-center gap-2 text-sm text-emerald-600">
                  <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  All checks passed — ready to download
                </div>
              )}

              {validation.errors.map((issue, i) => (
                <IssueRow key={`err-${i}`} issue={issue} />
              ))}
              {validation.warnings.map((issue, i) => (
                <IssueRow key={`warn-${i}`} issue={issue} />
              ))}
            </div>
          </div>

          {/* Export error */}
          {exportError && (
            <div className="bg-red-50 border border-red-200 rounded-2xl px-3 py-2 text-xs text-red-600">
              {exportError}
            </div>
          )}

          {/* Paid gate notice */}
          {!EXPORT_ENABLED && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl px-3 py-3">
              <p className="text-sm font-medium text-amber-700">PRO Feature</p>
              <p className="mt-0.5 text-xs text-amber-600">
                GLB export requires a paid plan. Upgrade to download your avatar as a .glb file compatible with VRChat, Unity, and more.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 px-5 py-4 border-t border-blue-100/40">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleDownload}
            disabled={!canDownload}
            className="blue-glow-btn px-4 py-2 text-sm font-medium rounded-full disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
          >
            {isExporting ? (
              <>
                <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                Exporting…
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Download .glb
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sub-component
// ---------------------------------------------------------------------------

function IssueRow({ issue }: { issue: ValidationIssue }) {
  const isError = issue.severity === 'error'
  return (
    <div
      className={`px-3 py-2 flex items-start gap-2 text-xs ${
        isError ? 'text-red-600' : 'text-amber-600'
      }`}
    >
      {isError ? (
        <svg className="w-3.5 h-3.5 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ) : (
        <svg className="w-3.5 h-3.5 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
        </svg>
      )}
      <span>{issue.message}</span>
    </div>
  )
}
