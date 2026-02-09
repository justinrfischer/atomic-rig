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
  const [quality, setQuality] = useState<'fast' | 'balanced' | 'high'>('balanced')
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
    setQuality('balanced')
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
    <div className="flex flex-col h-full bg-gray-900">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-800">
        <div className="flex items-center gap-2">
          {view !== 'upload' && view !== 'history' && (
            <button
              onClick={() => {
                if (view === 'placement') setView('result')
                else if (view === 'result') setView(imageFile ? 'preview' : 'upload')
                else if (view === 'preview') handleClearImage()
                else if (view === 'processing' && !isPolling) resetPanel()
              }}
              className="p-1 hover:bg-gray-800 rounded"
              disabled={view === 'processing' && isPolling}
            >
              <ArrowLeft className="w-4 h-4 text-gray-500" />
            </button>
          )}
          <h2 className="text-sm font-medium text-gray-400 flex items-center gap-1.5">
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
                <Sparkles className="w-4 h-4 text-yellow-400" /> Model Ready!
              </>
            ) : view === 'placement' ? (
              <>
                <Sparkles className="w-4 h-4 text-blue-400" /> Place on Avatar
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-purple-400" /> Image to 3D
              </>
            )}
          </h2>
        </div>
        <div className="flex items-center gap-1">
          {view !== 'history' && (
            <button
              onClick={() => setView('history')}
              className="p-1 hover:bg-gray-800 rounded"
              title="Generation History"
            >
              <History className="w-4 h-4 text-gray-500" />
            </button>
          )}
          {onToggle && (
            <button onClick={onToggle} className="p-1 hover:bg-gray-800 rounded">
              <ChevronDown className="w-4 h-4 text-gray-500" />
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
              <p className="text-xs text-yellow-500/80 text-center">
                Purchase credits or claim your free trial to start generating
              </p>
            )}
            <div className="text-xs text-gray-600 space-y-1">
              <p className="font-medium text-gray-500">Tips:</p>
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
              <p className="text-xs text-gray-500 mb-2">Quality</p>
              <div className="space-y-1.5">
                {([
                  { value: 'fast' as const, label: 'Fast', time: '~30s', dots: 1 },
                  { value: 'balanced' as const, label: 'Balanced', time: '~45s', dots: 2 },
                  { value: 'high' as const, label: 'High', time: '~60s', dots: 3 },
                ]).map((q) => (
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
                    <span className="text-sm text-gray-300">
                      {q.label} ({q.time})
                    </span>
                    <span className="text-xs text-gray-600 ml-auto">
                      {'●'.repeat(q.dots)}{'○'.repeat(3 - q.dots)}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex gap-2 pt-2">
              <button
                onClick={handleClearImage}
                className="flex-1 px-3 py-2 text-sm text-gray-400 bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleGenerate}
                disabled={isSubmitting || !hasCredits}
                className="flex-1 px-3 py-2 text-sm text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
              >
                {isSubmitting ? 'Starting...' : 'Generate 3D Model'}
                <span className="text-yellow-300">1💎</span>
              </button>
            </div>
          </>
        )}

        {/* ── State 3: Processing ────────────────────── */}
        {view === 'processing' && (
          <>
            {imagePreview && (
              <div className="rounded-lg overflow-hidden border border-gray-700">
                <img
                  src={imagePreview}
                  alt="Source"
                  className="w-full aspect-video object-contain bg-gray-900"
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
                  className="flex-1 px-3 py-2 text-sm text-gray-400 bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleGenerate}
                  className="flex-1 px-3 py-2 text-sm text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors"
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
              <label className="text-xs text-gray-500 block mb-1">Model Name</label>
              <input
                type="text"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                className="w-full bg-gray-800 border border-gray-700 rounded-md px-3 py-2 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
                placeholder="My Custom Bit"
              />
            </div>

            {/* Stats */}
            {completedJob.stats && (
              <div className="text-xs text-gray-500 space-y-1">
                <p className="font-medium text-gray-400">Stats</p>
                <p>• Polygons: {completedJob.stats.polygons?.toLocaleString()}</p>
                <p>• Texture: {completedJob.stats.textureSize}×{completedJob.stats.textureSize}</p>
                {completedJob.stats.decimated && (
                  <p className="text-yellow-500/80">• Decimated to fit poly budget</p>
                )}
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-2 pt-2">
              <button
                onClick={handleRegenerate}
                className="flex-1 px-3 py-2 text-sm text-gray-400 bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors"
              >
                Regenerate
              </button>
              <button
                onClick={handleAddToAvatar}
                className="flex-1 px-3 py-2 text-sm text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors flex items-center justify-center gap-1"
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
                className="flex-1 px-3 py-2 text-sm text-gray-400 bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handlePlaceModel}
                disabled={!selectedBone || isPlacing}
                className="flex-1 px-3 py-2 text-sm text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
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
