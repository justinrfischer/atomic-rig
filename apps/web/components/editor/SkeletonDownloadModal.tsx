'use client'

import { useState } from 'react'
import { exportAvatar, downloadGLB } from '@/lib/glbExport'
import { POSE_DEFINITIONS, type PoseId } from '@/lib/skeletonPoser'

interface SkeletonDownloadModalProps {
  isOpen: boolean
  onClose: () => void
}

type Format = 'glb' | 'fbx' | 'usdz'

const FORMAT_DESCRIPTIONS: Record<Format, string> = {
  glb: 'Web, Blender, Unity (with GLTFast)',
  fbx: 'Unity native — required for VRChat SDK',
  usdz: 'Universal — Blender, Apple, DCC tools',
}

export default function SkeletonDownloadModal({ isOpen, onClose }: SkeletonDownloadModalProps) {
  const [format, setFormat] = useState<Format>('glb')
  const [poseId, setPoseId] = useState<PoseId>('a-pose')
  const [isDownloading, setIsDownloading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!isOpen) return null

  const handleDownload = async () => {
    setIsDownloading(true)
    setError(null)
    try {
      const result = await exportAvatar([], {
        targetId: 'generic',
        avatarName: 'mixamo_skeleton',
        format,
        poseId,
        allowSkeletonOnly: true,
      })
      if (result.success && result.blob) {
        downloadGLB(result.blob, result.filename ?? `mixamo_skeleton.${format}`)
      } else {
        throw new Error(result.errors.map((e) => e.message).join('\n') || 'Export failed')
      }
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setIsDownloading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-blue-950/20 backdrop-blur-sm">
      <div className="glass-panel rounded-[2rem] w-full max-w-md mx-4 shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-blue-100/40">
          <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
            <svg className="w-5 h-5 neon-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Download Skeleton Guide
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

        <div className="px-5 py-4 space-y-4">
          <p className="text-sm text-slate-500">
            Mixamo-compatible humanoid rig. Import into Blender, Unity, or upload to Mixamo for animations.
          </p>

          {/* Format selector */}
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1.5">Export Format</label>
            <div className="flex gap-2">
              {(['glb', 'fbx', 'usdz'] as Format[]).map((fmt) => (
                <button
                  key={fmt}
                  data-testid={`format-btn-${fmt}`}
                  onClick={() => setFormat(fmt)}
                  className={`flex-1 rounded-xl border px-3 py-2 text-left transition-colors ${
                    format === fmt
                      ? 'border-blue-400 bg-blue-50 text-slate-800'
                      : 'border-blue-100 bg-white/60 text-slate-500 hover:border-blue-300 hover:text-slate-700'
                  }`}
                >
                  <div className="text-xs font-semibold uppercase">{fmt}</div>
                  <p className="mt-0.5 text-[10px] leading-snug text-slate-400">{FORMAT_DESCRIPTIONS[fmt]}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Pose selector */}
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1.5">Bind Pose</label>
            <div className="flex gap-2">
              {(Object.values(POSE_DEFINITIONS) as (typeof POSE_DEFINITIONS)[PoseId][]).map((pose) => (
                <button
                  key={pose.id}
                  onClick={() => setPoseId(pose.id)}
                  className={`flex-1 rounded-xl border px-3 py-2 text-left transition-colors ${
                    poseId === pose.id
                      ? 'border-blue-400 bg-blue-50 text-slate-800'
                      : 'border-blue-100 bg-white/60 text-slate-500 hover:border-blue-300 hover:text-slate-700'
                  }`}
                >
                  <div className="text-xs font-semibold">{pose.label}</div>
                  <p className="mt-0.5 text-[10px] leading-snug text-slate-400">{pose.description}</p>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-2xl px-3 py-2 text-xs text-red-600">
              {error}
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
            disabled={isDownloading}
            data-testid="download-btn"
            className="blue-glow-btn px-4 py-2 text-sm font-medium rounded-full disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
          >
            {isDownloading ? (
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
