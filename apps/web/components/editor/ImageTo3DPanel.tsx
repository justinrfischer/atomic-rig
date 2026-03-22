'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { ChevronDown, Sparkles, History, ArrowLeft } from 'lucide-react'
import CreditDisplay from './CreditDisplay'
import ImageUploader from './ImageUploader'
import ProcessingStatus from './ProcessingStatus'
import ModelPreview3D from './ModelPreview3D'
import BoneSelector from './BoneSelector'
import GenerationHistory from './GenerationHistory'
import { useJobStatus } from '@/lib/hooks/useJobStatus'
import { useCredits } from '@/lib/hooks/useCredits'
import { startGeneration, addGeneratedBitToLibrary, type GenerationJob } from '@/lib/imageToModelService'
import { QUALITY_CREDIT_COSTS } from '@/lib/creditManager'
import { useAvatarStore } from '@/lib/avatarStore'
import { loadUserBitsClient } from '@/lib/bitCatalog'

type PanelView =
  | 'upload'       // State 1: Initial upload
  | 'preview'      // State 2: Image preview & settings
  | 'processing'   // State 3: Processing
  | 'result'       // State 4: 3D preview
  | 'placement'    // State 5: Bone selection
  | 'history'      // State 6: Generation history

interface ImageTo3DPanelProps {
  collapsed?: boolean
  onToggle?: () => void
}

export default function ImageTo3DPanel({ collapsed, onToggle }: ImageTo3DPanelProps) {
  const [view, setView] = useState<PanelView>('upload')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [quality, setQuality] = useState<'fast' | 'balanced' | 'high'>('fast')
  const [activeJobId, setActiveJobId] = useState<string | null>(null)
  const [modelName, setModelName] = useState('My Custom Bit')
  const [selectedBone, setSelectedBone] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isPlacing, setIsPlacing] = useState(false)
  const [completedJob, setCompletedJob] = useState<{
    modelUrl: string
    thumbnailUrl?: string
    stats?: { polygons: number; vertices: number; textureSize: number; decimated?: boolean }
    jobId: string
  } | null>(null)

  const { status: jobStatus, isPolling } = useJobStatus(activeJobId)
  const { refresh: refreshCredits, hasCredits } = useCredits()
  const placeBit = useAvatarStore((state) => state.placeBit)

  // Track whether we've already handled the current job result
  const handledJobRef = useRef<string | null>(null)

  // Watch for job completion / failure (via useEffect, not in render)
  useEffect(() => {
    if (!jobStatus || !activeJobId) return

    // Prevent duplicate handling
    if (handledJobRef.current === activeJobId) return

    if (jobStatus.status === 'completed' && view === 'processing') {
      handledJobRef.current = activeJobId
      setCompletedJob({
        modelUrl: jobStatus.modelUrl!,
        thumbnailUrl: jobStatus.thumbnailUrl,
        stats: jobStatus.stats,
        jobId: activeJobId,
      })
      setActiveJobId(null)
      setView('result')
      toast.success('🤖 Part fabrication complete, human!')
    }

    if (jobStatus.status === 'failed' && view === 'processing') {
      handledJobRef.current = activeJobId
      setActiveJobId(null) // Stop polling
      refreshCredits() // Credit was refunded
      toast.error(jobStatus.error || '🤖 Generation failed — credit refunded')
      setView('upload')
    }
  }, [jobStatus, activeJobId, view, refreshCredits])

  // Handle image selected from uploader
  // Convert to data URL so the preview survives ImageUploader unmounting
  // (Object URLs get revoked when the component unmounts)
  const handleImageSelected = useCallback((file: File, _preview: string) => {
    setImageFile(file)
    const reader = new FileReader()
    reader.onloadend = () => {
      setImagePreview(reader.result as string)
    }
    reader.readAsDataURL(file)
    setView('preview')
  }, [])

  // Clear image and go back to upload
  const handleClearImage = useCallback(() => {
    setImageFile(null)
    setImagePreview(null)
    setView('upload')
  }, [])

  // Start generation
  const handleGenerate = useCallback(async () => {
    if (!imageFile) return

    setIsSubmitting(true)
    handledJobRef.current = null // Reset so we handle the new job
    const result = await startGeneration({
      image: imageFile,
      quality,
    })

    if (result.success && result.jobId) {
      setActiveJobId(result.jobId)
      setView('processing')
      refreshCredits()
      toast.success('🤖 Robo-Convertinator activated!')
    } else {
      toast.error(result.error || 'Generation failed')
    }
    setIsSubmitting(false)
  }, [imageFile, quality, refreshCredits])

  // Full reset
  const resetPanel = useCallback(() => {
    setView('upload')
    setImageFile(null)
    setImagePreview(null)
    setActiveJobId(null)
    setCompletedJob(null)
    setSelectedBone(null)
    setModelName('My Custom Bit')
    setQuality('fast')
  }, [])

  // Handle "Add to Avatar" → go to bone selection
  const handleAddToAvatar = useCallback(() => {
    setView('placement')
  }, [])

  // Place model on bone
  const handlePlaceModel = useCallback(async () => {
    if (!selectedBone || !completedJob || isPlacing) return

    setIsPlacing(true)
    try {
      // Save to bit library first
      const saveResult = await addGeneratedBitToLibrary(
        completedJob.jobId,
        modelName
      )

      if (!saveResult.success || !saveResult.bitId) {
        toast.error(saveResult.error || 'Failed to save bit')
        return
      }

      // Refresh the user's bit cache
      await loadUserBitsClient()

      // Place the bit on the selected bone
      placeBit(saveResult.bitId, selectedBone)
      toast.success(`🤖 "${modelName}" welded to ${selectedBone}, human!`)

      // Reset to upload state
      resetPanel()
    } finally {
      setIsPlacing(false)
    }
  }, [selectedBone, completedJob, modelName, placeBit, isPlacing, resetPanel])

  // Select a completed job from history
  const handleHistorySelect = useCallback((job: GenerationJob) => {
    if (job.modelUrl) {
      setCompletedJob({
        modelUrl: job.modelUrl,
        thumbnailUrl: job.thumbnailUrl,
        stats: job.stats,
        jobId: job.id,
      })
      setModelName(job.modelName || 'My Custom Bit')
      setView('result')
    }
  }, [])

  // Regenerate (go back to upload with same image)
  const handleRegenerate = useCallback(() => {
    setCompletedJob(null)
    setView(imageFile ? 'preview' : 'upload')
  }, [imageFile])

  // Collapsed state
  if (collapsed) {
    return null
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-blue-100/40">
        <div className="flex items-center gap-2">
          {view !== 'upload' && view !== 'history' && (
            <button
              onClick={() => {
                if (view === 'placement') setView('result')
                else if (view === 'result') setView(imageFile ? 'preview' : 'upload')
                else if (view === 'preview') handleClearImage()
                else if (view === 'processing' && !isPolling) resetPanel()
              }}
              className="p-1 hover:bg-slate-100 rounded-lg"
              disabled={view === 'processing' && isPolling}
            >
              <ArrowLeft className="w-4 h-4 text-slate-400" />
            </button>
          )}
          <h2 className="text-sm font-medium text-slate-600 flex items-center gap-1.5">
            {view === 'history' ? (
              <>
                <span className="text-base">🤖</span> Generation Lab
              </>
            ) : view === 'processing' ? (
              <>
                <span className="text-base">🤖</span> Robo-Convertinator
              </>
            ) : view === 'result' ? (
              <>
                <Sparkles className="w-4 h-4 text-amber-400" /> Model Ready!
              </>
            ) : view === 'placement' ? (
              <>
                <Sparkles className="w-4 h-4 text-blue-500" /> Place on Avatar
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-blue-500" /> Image to 3D
              </>
            )}
          </h2>
        </div>
        <div className="flex items-center gap-1">
          {view !== 'history' && (
            <button
              onClick={() => setView('history')}
              className="p-1 hover:bg-slate-100 rounded-lg"
              title="Generation History"
            >
              <History className="w-4 h-4 text-slate-400" />
            </button>
          )}
          {onToggle && (
            <button onClick={onToggle} className="p-1 hover:bg-slate-100 rounded-lg">
              <ChevronDown className="w-4 h-4 text-slate-400" />
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* ── State 1: Upload ────────────────────────── */}
        {view === 'upload' && (
          <>
            <CreditDisplay onCreditsChanged={refreshCredits} />
            <ImageUploader
              onImageSelected={handleImageSelected}
              onClear={handleClearImage}
              disabled={!hasCredits}
            />
            {!hasCredits && (
              <p className="text-xs text-amber-600/80 text-center">
                Purchase credits or claim your free trial to start generating
              </p>
            )}
            {!hasCredits && (
              <button
                onClick={() => window.dispatchEvent(new CustomEvent('openUpgradePanel'))}
                className="w-full py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors"
              >
                Upgrade for more credits →
              </button>
            )}
            <div className="text-xs text-slate-400 space-y-1">
              <p className="font-medium text-slate-500">Tips:</p>
              <p>• Use images with clear subjects</p>
              <p>• Transparent backgrounds work best</p>
              <p>• Higher resolution = better detail</p>
            </div>
          </>
        )}

        {/* ── State 2: Image Preview & Settings ──────── */}
        {view === 'preview' && imagePreview && (
          <>
            <ImageUploader
              onImageSelected={handleImageSelected}
              onClear={handleClearImage}
            />

            {/* Quality */}
            <div>
              <p className="text-xs text-slate-500 mb-2">Quality</p>
              <div className="space-y-1.5">
                {([
                  { value: 'fast' as const, label: 'Fast', time: '~90s', credits: QUALITY_CREDIT_COSTS.fast },
                  // balanced + high temporarily disabled — timeout on current Modal config
                  // { value: 'balanced' as const, label: 'Balanced', time: '~3 min', credits: QUALITY_CREDIT_COSTS.balanced },
                  // { value: 'high' as const,     label: 'High',     time: '~5 min', credits: QUALITY_CREDIT_COSTS.high },
                ] as const).map((q) => (
                  <label
                    key={q.value}
                    className="flex items-center gap-2 cursor-pointer"
                  >
                    <input
                      type="radio"
                      name="quality"
                      value={q.value}
                      checked={quality === q.value}
                      onChange={() => setQuality(q.value)}
                      className="accent-blue-500"
                    />
                    <span className="text-sm text-slate-700">
                      {q.label} ({q.time})
                    </span>
                    <span className="text-xs text-amber-500 ml-auto">
                      {q.credits}💎
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex gap-2 pt-2">
              <button
                onClick={handleClearImage}
                className="flex-1 px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleGenerate}
                disabled={isSubmitting || !hasCredits}
                className="flex-1 blue-glow-btn px-3 py-2 text-sm rounded-full transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
              >
                {isSubmitting ? 'Starting...' : 'Generate 3D Model'}
                <span className="text-amber-500">{QUALITY_CREDIT_COSTS[quality]}💎</span>
              </button>
            </div>
          </>
        )}

        {/* ── State 3: Processing ────────────────────── */}
        {view === 'processing' && (
          <>
            {imagePreview && (
              <div className="rounded-2xl overflow-hidden border border-blue-100">
                <img
                  src={imagePreview}
                  alt="Source"
                  className="w-full aspect-video object-contain bg-slate-50"
                />
              </div>
            )}
            <ProcessingStatus
              progress={jobStatus?.progress ?? 0}
              status={jobStatus?.status ?? 'pending'}
              error={jobStatus?.error}
              onMinimize={() => {
                // Keep polling in background, return to upload view
                setView('upload')
              }}
            />
            {jobStatus?.status === 'failed' && (
              <div className="flex gap-2">
                <button
                  onClick={resetPanel}
                  className="flex-1 px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleGenerate}
                  className="flex-1 blue-glow-btn px-3 py-2 text-sm rounded-full transition-colors"
                >
                  Retry
                </button>
              </div>
            )}
          </>
        )}

        {/* ── State 4: 3D Preview & Review ───────────── */}
        {view === 'result' && completedJob && (
          <>
            <ModelPreview3D modelUrl={completedJob.modelUrl} />

            {/* Model name input */}
            <div>
              <label className="text-xs text-slate-500 block mb-1">Model Name</label>
              <input
                type="text"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                className="w-full bg-white/60 border border-blue-200 rounded-xl px-3 py-2 text-sm text-slate-800 focus:border-blue-400 focus:outline-none"
                placeholder="My Custom Bit"
              />
            </div>

            {/* Stats */}
            {completedJob.stats && (
              <div className="text-xs text-slate-500 space-y-1">
                <p className="font-medium text-slate-600">Stats</p>
                <p>• Polygons: {completedJob.stats.polygons?.toLocaleString()}</p>
                <p>• Texture: {completedJob.stats.textureSize}×{completedJob.stats.textureSize}</p>
                {completedJob.stats.decimated && (
                  <p className="text-amber-600/80">• Decimated to fit poly budget</p>
                )}
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-2 pt-2">
              <button
                onClick={handleRegenerate}
                className="flex-1 px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
              >
                Regenerate
              </button>
              <button
                onClick={handleAddToAvatar}
                className="flex-1 blue-glow-btn px-3 py-2 text-sm rounded-full transition-colors flex items-center justify-center gap-1"
              >
                Add to Avatar →
              </button>
            </div>
          </>
        )}

        {/* ── State 5: Bone Selection ────────────────── */}
        {view === 'placement' && completedJob && (
          <>
            <BoneSelector
              onBoneSelected={setSelectedBone}
              selectedBone={selectedBone}
            />

            {/* Actions */}
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setView('result')}
                className="flex-1 px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handlePlaceModel}
                disabled={!selectedBone || isPlacing}
                className="flex-1 blue-glow-btn px-3 py-2 text-sm rounded-full transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isPlacing ? 'Placing...' : 'Place Model'}
              </button>
            </div>
          </>
        )}

        {/* ── State 6: Generation History ────────────── */}
        {view === 'history' && (
          <>
            <CreditDisplay onCreditsChanged={refreshCredits} />
            <GenerationHistory
              onSelectJob={handleHistorySelect}
              onNewGeneration={() => setView('upload')}
            />
          </>
        )}
      </div>
    </div>
  )
}
