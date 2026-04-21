'use client'

/**
 * ExportAvatarModal
 *
 * Allows users to select a target platform, see live validation results,
 * and download their avatar as a .glb file.
 *
 * Paid gate: if NEXT_PUBLIC_ENABLE_GLB_EXPORT is not 'true', show an upgrade CTA
 * (with validation panel still visible so users know what they'd get).
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import { useAvatarStore } from '@/lib/avatarStore'
import { exportAvatar, downloadGLB } from '@/lib/glbExport'
import { EXPORT_TARGETS } from '@/lib/exportTargets/index'
import type { ExportProcessingOptions } from '@/lib/exportProcessingOptions'
import type { ValidationIssue } from '@/lib/validators/vrchat'
import { matchingPatches, applySkeletonPatches } from '@/lib/skeletonPatcher'
import { getBoneObjects } from '@/lib/skeleton'
import { POSE_DEFINITIONS, type PoseId } from '@/lib/skeletonPoser'
import { isMeshoptReady, initMeshopt } from '@/lib/formatters/meshDecimator'
import { useSubscription } from '@/lib/hooks/useSubscription'

// ---------------------------------------------------------------------------
// Feature flag — bypass paid gate during development (env var takes precedence)
// ---------------------------------------------------------------------------
const DEV_EXPORT_OVERRIDE = process.env.NEXT_PUBLIC_ENABLE_GLB_EXPORT === 'true'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ExportAvatarModalProps {
  isOpen: boolean
  onClose: () => void
  onOneTimeDownload?: () => void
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

export default function ExportAvatarModal({ isOpen, onClose, onOneTimeDownload }: ExportAvatarModalProps) {
  const { maxExportResolution, atLeast, isSignedIn, isLoaded } = useSubscription()
  // DEV_EXPORT_OVERRIDE bypasses the tier check but NOT the auth check
  const exportEnabled = isSignedIn && (DEV_EXPORT_OVERRIDE || atLeast('pro'))

  const placedBits = useAvatarStore((state) => state.placedBits)
  const avatarName = useAvatarStore((state) => state.avatarName)

  // Keep refs so runValidation always reads the latest values without being
  // in its useCallback dep array — this prevents the validation useEffect from
  // re-running on every drag-frame position update (which would spam exportAvatar
  // and flood Clerk's token endpoint with re-renders → HTTP 429).
  const placedBitsRef = useRef(placedBits)
  const avatarNameRef = useRef(avatarName)
  useEffect(() => { placedBitsRef.current = placedBits }, [placedBits])
  useEffect(() => { avatarNameRef.current = avatarName }, [avatarName])

  const [selectedTargetId, setSelectedTargetId] = useState('vrchat-pc')
  const [validation, setValidation] = useState<ValidationState>(emptyValidation)
  const [isExporting, setIsExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [isPatching, setIsPatching] = useState(false)
  // Default bind pose — pre-select the target's recommendation (A-pose for VRChat)
  const [poseId, setPoseId] = useState<PoseId>(
    EXPORT_TARGETS.find((t) => t.id === 'vrchat-pc')?.recommendedPose ?? 'a-pose'
  )
  // Advanced processing options — initialised from the default target's preset
  const [processingOptions, setProcessingOptions] = useState<ExportProcessingOptions>(
    EXPORT_TARGETS.find((t) => t.id === 'vrchat-pc')!.defaultProcessing
  )
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [meshoptLoading, setMeshoptLoading] = useState(false)
  // Export format — auto-set from target.defaultFormat, user can override
  const [format, setFormat] = useState<'glb' | 'fbx' | 'usdz'>(
    EXPORT_TARGETS.find((t) => t.id === 'vrchat-pc')?.defaultFormat ?? 'fbx'
  )

  const selectedTarget = EXPORT_TARGETS.find((t) => t.id === selectedTargetId) ?? EXPORT_TARGETS[0]

  // Reset processing options and format to the new target's defaults when target changes
  useEffect(() => {
    const t = EXPORT_TARGETS.find((t) => t.id === selectedTargetId)
    if (t) {
      setProcessingOptions(t.defaultProcessing)
      const supported = t.supportedFormats ?? ['glb', 'fbx']
      const def = t.defaultFormat ?? 'glb'
      setFormat((supported.includes(def) ? def : supported[0]) as 'glb' | 'fbx' | 'usdz')
    }
  }, [selectedTargetId])

  // Preload meshoptimizer wasm when decimation is enabled (avoids blocking mid-export)
  useEffect(() => {
    if (!processingOptions.decimation.enabled || isMeshoptReady()) return
    setMeshoptLoading(true)
    initMeshopt().finally(() => setMeshoptLoading(false))
  }, [processingOptions.decimation.enabled])

  // Clamp atlas resolution to the user's tier cap whenever their tier changes
  useEffect(() => {
    if (processingOptions.atlasing.resolution > maxExportResolution) {
      setProcessingOptions(p => ({
        ...p,
        atlasing: { ...p.atlasing, resolution: maxExportResolution },
      }))
    }
  }, [maxExportResolution]) // eslint-disable-line react-hooks/exhaustive-deps

  // Determine which currently-failing errors have an available auto-fix patch.
  const fixablePatches = (() => {
    const targetPatches = selectedTarget.patches ?? []
    if (targetPatches.length === 0 || validation.errors.length === 0) return []
    const errorRuleIds = validation.errors.map((e) => e.rule)
    return matchingPatches(targetPatches, errorRuleIds)
  })()
  const hasFixableErrors = fixablePatches.length > 0

  // Patchable errors are auto-corrected during export — they should NOT block
  // the Download button.  Only errors WITHOUT a matching patch are truly blocking.
  const patchableRuleIds = new Set((selectedTarget.patches ?? []).map((p) => p.ruleId))
  const trueBlockingErrors = validation.errors.filter((e) => !patchableRuleIds.has(e.rule))

  // Run validation preview whenever the modal opens or the target changes.
  // Does NOT depend on placedBits/avatarName directly — reads from refs instead
  // to avoid recreating on every drag-frame store update.
  const runValidation = useCallback(async () => {
    setValidation((v) => ({ ...v, running: true, ran: false }))
    setExportError(null)

    const result = await exportAvatar(placedBitsRef.current, {
      targetId: selectedTargetId,
      avatarName: avatarNameRef.current,
      poseId,
      processing: processingOptions,
    })

    setValidation({
      errors: result.errors,
      warnings: result.warnings,
      formatterWarnings: [],
      ran: true,
      running: false,
    })
  }, [selectedTargetId, poseId, processingOptions])  // placedBits/avatarName intentionally excluded — read via refs above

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

  const hasBlockingErrors = trueBlockingErrors.length > 0
  const canDownload =
    exportEnabled &&
    (format === 'usdz' || (validation.ran && !hasBlockingErrors)) &&
    !isExporting

  // -------------------------------------------------------------------------
  // Handlers
  // -------------------------------------------------------------------------

  const handleAutoFix = async () => {
    if (!hasFixableErrors || isPatching) return
    setIsPatching(true)
    try {
      const boneMap = getBoneObjects() as Map<string, import('three').Object3D>
      const changed = applySkeletonPatches(boneMap, fixablePatches)
      if (changed > 0) {
        // Re-validate with the updated skeleton
        await runValidation()
      }
    } finally {
      setIsPatching(false)
    }
  }

  const handleDownload = async () => {
    if (!canDownload) return

    setIsExporting(true)
    setExportError(null)

    try {
      const result = await exportAvatar(placedBitsRef.current, {
        targetId: selectedTargetId,
        avatarName: avatarNameRef.current,
        poseId,
        processing: processingOptions,
        format,
      })

      if (result.success && result.blob) {
        downloadGLB(result.blob, result.filename ?? `${avatarName}.${format}`)
        onClose()
      } else {
        setExportError(result.errors.map((e) => e.message).join('\n') || 'Export failed for an unknown reason.')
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
            Download Avatar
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
              onChange={(e) => {
                const newTarget = EXPORT_TARGETS.find((t) => t.id === e.target.value)
                setSelectedTargetId(e.target.value)
                // Auto-select the recommended pose for the new target
                if (newTarget?.recommendedPose) setPoseId(newTarget.recommendedPose)
                // Reset processing options to the new target's defaults
                if (newTarget?.defaultProcessing) setProcessingOptions(newTarget.defaultProcessing)
              }}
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

          {/* Format selector */}
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1.5">
              Export Format
            </label>
            <div className="flex gap-2">
              {(selectedTarget.supportedFormats ?? ['glb', 'fbx']).map((fmt) => (
                <button
                  key={fmt}
                  onClick={() => setFormat(fmt as 'glb' | 'fbx' | 'usdz')}
                  className={`flex-1 rounded-xl border px-3 py-2 text-left transition-colors ${
                    format === fmt
                      ? 'border-blue-400 bg-blue-50 text-slate-800'
                      : 'border-blue-100 bg-white/60 text-slate-500 hover:border-blue-300 hover:text-slate-700'
                  }`}
                >
                  <div className="text-xs font-semibold uppercase">{fmt}</div>
                  <p className="mt-0.5 text-[10px] leading-snug text-slate-400">
                    {fmt === 'glb'
                      ? 'Web, Blender, Unity (with GLTFast)'
                      : fmt === 'fbx'
                      ? 'Unity native — required for VRChat SDK'
                      : 'Universal — Blender, Apple, DCC tools'}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Bind pose selector */}
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="text-sm font-medium text-slate-600">Bind Pose</span>
              {selectedTarget.recommendedPose && (
                <span className="text-[10px] font-medium px-1.5 py-0.5 bg-violet-100 text-violet-600 rounded-full leading-none">
                  {POSE_DEFINITIONS[selectedTarget.recommendedPose].recommendedBy ?? 'Recommended'} prefers{' '}
                  {POSE_DEFINITIONS[selectedTarget.recommendedPose].label}
                </span>
              )}
            </div>
            <div className="flex gap-2">
              {(Object.values(POSE_DEFINITIONS) as typeof POSE_DEFINITIONS[PoseId][]).map((pose) => {
                const isSelected = poseId === pose.id
                return (
                  <button
                    key={pose.id}
                    onClick={() => setPoseId(pose.id)}
                    className={`flex-1 rounded-xl border px-3 py-2 text-left transition-colors ${
                      isSelected
                        ? 'border-blue-400 bg-blue-50 text-slate-800'
                        : 'border-blue-100 bg-white/60 text-slate-500 hover:border-blue-300 hover:text-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">{pose.label}</span>
                      {selectedTarget.recommendedPose === pose.id && (
                        <svg className="w-3 h-3 text-violet-500 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                        </svg>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10px] leading-snug text-slate-400">{pose.description}</p>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Advanced processing options */}
          <div>
            <button
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-800 transition-colors"
            >
              <svg
                className={`w-3.5 h-3.5 transition-transform ${showAdvanced ? 'rotate-90' : ''}`}
                fill="none" stroke="currentColor" viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
              Advanced
            </button>

            {showAdvanced && (
              <div className="mt-3 space-y-4 bg-blue-50/60 border border-blue-100 rounded-2xl px-4 py-3">

                {/* Mesh Combining */}
                <div>
                  <span className="block text-xs font-semibold text-slate-600 mb-2">Mesh Combining</span>
                  <div className="flex gap-2">
                    {([
                      { value: 'full',         label: 'Full',         sublabel: '1 draw call' },
                      { value: 'per-material', label: 'Per-material', sublabel: 'group by mat' },
                      { value: 'per-bit',      label: 'Per-bit',      sublabel: 'no merging' },
                    ] as const).map(({ value, label, sublabel }) => (
                      <button
                        key={value}
                        onClick={() => setProcessingOptions((p) => ({ ...p, meshCombining: value }))}
                        className={`flex-1 rounded-xl border px-2 py-2 text-left transition-colors ${
                          processingOptions.meshCombining === value
                            ? 'border-blue-400 bg-blue-50 text-slate-800'
                            : 'border-blue-100 bg-white/60 text-slate-500 hover:border-blue-300'
                        }`}
                      >
                        <div className="text-xs font-semibold">{label}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">{sublabel}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Decimation */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-600">Decimation</span>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={processingOptions.decimation.enabled}
                        onChange={(e) => setProcessingOptions((p) => ({
                          ...p, decimation: { ...p.decimation, enabled: e.target.checked }
                        }))}
                        className="rounded"
                      />
                      <span className="text-xs text-slate-500">Enabled</span>
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-slate-500 whitespace-nowrap">Target triangles</label>
                    <input
                      type="number"
                      disabled={!processingOptions.decimation.enabled}
                      value={processingOptions.decimation.targetTriangles}
                      min={100}
                      step={1000}
                      onChange={(e) => setProcessingOptions((p) => ({
                        ...p, decimation: { ...p.decimation, targetTriangles: Number(e.target.value) }
                      }))}
                      className="w-28 text-xs bg-white/60 border border-blue-200 rounded-lg px-2 py-1 disabled:opacity-40"
                    />
                    {meshoptLoading && (
                      <span className="text-[10px] text-slate-400 flex items-center gap-1">
                        <svg className="animate-spin w-3 h-3" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                        Loading wasm…
                      </span>
                    )}
                  </div>
                </div>

                {/* Texture Atlas */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-600">Texture Atlas</span>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={processingOptions.atlasing.enabled}
                        onChange={(e) => setProcessingOptions((p) => ({
                          ...p, atlasing: { ...p.atlasing, enabled: e.target.checked }
                        }))}
                        className="rounded"
                      />
                      <span className="text-xs text-slate-500">Enabled</span>
                    </label>
                  </div>
                  <select
                    disabled={!processingOptions.atlasing.enabled}
                    value={processingOptions.atlasing.resolution}
                    onChange={(e) => setProcessingOptions((p) => ({
                      ...p, atlasing: { ...p.atlasing, resolution: Number(e.target.value) as 512 | 1024 | 2048 | 4096 }
                    }))}
                    className="w-full text-xs bg-white/60 border border-blue-200 rounded-lg px-2 py-1 disabled:opacity-40"
                  >
                    <option value={512}>512 × 512 (Quest)</option>
                    <option value={1024} disabled={maxExportResolution < 1024}>
                      1024 × 1024{maxExportResolution < 1024 ? ' (Pro+)' : ''}
                    </option>
                    <option value={2048} disabled={maxExportResolution < 2048}>
                      2048 × 2048{maxExportResolution < 2048 ? ' (Pro+)' : ''}
                    </option>
                    <option value={4096} disabled={maxExportResolution < 4096}>
                      4096 × 4096{maxExportResolution < 4096 ? ' (Dev+)' : ''}
                    </option>
                  </select>
                  {!atLeast('pro') && (
                    <p className="text-xs text-amber-600 mt-1">
                      Free exports are capped at 512px.{' '}
                      <a href="/upgrade" className="underline hover:text-amber-800">
                        Upgrade to Pro
                      </a>{' '}
                      for 2048px{onOneTimeDownload ? (
                        <>
                          {', or '}
                          <button
                            type="button"
                            className="underline hover:text-amber-800"
                            onClick={onOneTimeDownload}
                          >
                            pay $5 for a single export
                          </button>
                        </>
                      ) : null}
                      .
                    </p>
                  )}
                </div>

                {/* Warning: full combine without atlasing */}
                {processingOptions.meshCombining === 'full' && !processingOptions.atlasing.enabled && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-xs text-amber-700">
                    Full combining merges all bits into one mesh. With multiple materials and atlasing disabled, only the first material will be used. Enable atlasing to preserve all material colours.
                  </div>
                )}

              </div>
            )}
          </div>

          {/* Validation panel — hidden for USDZ (no target-specific constraints) */}
          {format !== 'usdz' && (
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

              {/* Auto-fix banner — shown when at least one error has a known structural fix */}
              {hasFixableErrors && !isPatching && (
                <div className="mb-2 flex items-center justify-between bg-amber-50 border border-amber-200 rounded-2xl px-3 py-2">
                  <p className="text-xs text-amber-700">
                    {fixablePatches.length === 1
                      ? '1 bone hierarchy issue can be fixed automatically.'
                      : `${fixablePatches.length} bone hierarchy issues can be fixed automatically.`}
                    {' '}World-space transforms are preserved.
                  </p>
                  <button
                    onClick={handleAutoFix}
                    className="ml-3 shrink-0 px-3 py-1 text-xs font-medium bg-amber-500 hover:bg-amber-600 text-white rounded-full transition-colors"
                  >
                    Auto-fix
                  </button>
                </div>
              )}
              {isPatching && (
                <div className="mb-2 flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-2xl px-3 py-2 text-xs text-amber-700">
                  <svg className="animate-spin w-3 h-3 shrink-0" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Applying fixes…
                </div>
              )}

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
          )}

          {/* Export error */}
          {exportError && (
            <div className="bg-red-50 border border-red-200 rounded-2xl px-3 py-2 text-xs text-red-600">
              {exportError}
            </div>
          )}

          {/* Gate notice — different messaging for signed-out vs free-tier */}
          {isLoaded && !exportEnabled && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl px-3 py-3 space-y-2">
              {!isSignedIn ? (
                <>
                  <p className="text-sm font-medium text-amber-700">Sign in to export</p>
                  <p className="text-xs text-amber-600">
                    Create a free account to save your work, or pay $5 for a one-time 2048px export — no subscription needed.
                  </p>
                  <div className="flex gap-2 mt-1">
                    <a
                      href="/sign-up"
                      className="flex-1 py-2 rounded-xl text-xs font-semibold text-center bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                    >
                      Create account →
                    </a>
                    {onOneTimeDownload && (
                      <button
                        type="button"
                        onClick={onOneTimeDownload}
                        className="flex-1 py-2 rounded-xl text-xs font-semibold border border-amber-300 text-amber-700 hover:bg-amber-100 transition-colors"
                      >
                        Pay $5 once
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-amber-700">Export requires Pro</p>
                  <p className="text-xs text-amber-600">
                    Upgrade for unlimited 2048px exports, or pay $5 for a single export right now.
                  </p>
                  <div className="flex gap-2 mt-1">
                    <button
                      onClick={() => {
                        window.dispatchEvent(new CustomEvent('openUpgradePanel'))
                        onClose()
                      }}
                      className="flex-1 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                    >
                      Upgrade to Pro →
                    </button>
                    {onOneTimeDownload && (
                      <button
                        type="button"
                        onClick={onOneTimeDownload}
                        className="flex-1 py-2 rounded-xl text-xs font-semibold border border-amber-300 text-amber-700 hover:bg-amber-100 transition-colors"
                      >
                        Pay $5 once
                      </button>
                    )}
                  </div>
                </>
              )}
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
                Download .{format}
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
