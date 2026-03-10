'use client'

/**
 * ShareModal
 *
 * Captures a cinematic WebM clip or PNG screenshot of the avatar,
 * uploads it, and provides a shareable URL (atomicrig.io/share/[id]).
 *
 * Guests (not signed-in) skip the upload and trigger a local file download instead.
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import { useUser } from '@clerk/nextjs'
import { toast } from 'sonner'
import { captureAvatarHighlight, getEditorCanvas, type CaptureFormat } from '@/lib/avatarCapture'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ModalStage = 'idle' | 'capturing' | 'uploading' | 'done' | 'error'

interface ShareModalProps {
  isOpen: boolean
  onClose: () => void
  avatarName?: string
  avatarId?: string | null
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function ShareModal({ isOpen, onClose, avatarName = 'My Avatar', avatarId }: ShareModalProps) {
  const { isSignedIn: _isSignedIn, user } = useUser()
  const isSignedIn = !!_isSignedIn

  const [stage, setStage] = useState<ModalStage>('idle')
  const [format, setFormat] = useState<CaptureFormat>('webm')
  const [caption, setCaption] = useState('')
  const [progress, setProgress] = useState(0)
  const [shareUrl, setShareUrl] = useState('')
  const [mediaUrl, setMediaUrl] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [previewSrc, setPreviewSrc] = useState<string>('')
  const [copied, setCopied] = useState(false)
  const blobRef = useRef<Blob | null>(null)

  // Capture a static preview image whenever the modal opens
  useEffect(() => {
    if (!isOpen) return
    setStage('idle')
    setProgress(0)
    setShareUrl('')
    setMediaUrl('')
    setErrorMessage('')
    setCopied(false)
    blobRef.current = null

    const canvas = getEditorCanvas()
    if (canvas) {
      try {
        const src = canvas.toDataURL('image/png')
        setPreviewSrc(src)
      } catch {
        setPreviewSrc('')
      }
    }
  }, [isOpen])

  // ---------------------------------------------------------------------------
  // Capture + share
  // ---------------------------------------------------------------------------

  const handleExportAndShare = useCallback(async () => {
    const canvas = getEditorCanvas()
    if (!canvas) {
      toast.error('Canvas not ready — try again in a moment')
      return
    }

    setStage('capturing')
    setProgress(0)

    try {
      const blob = await captureAvatarHighlight(canvas, {
        format,
        durationMs: 4000,
        fps: 30,
        outputSize: 600,
        onProgress: (p) => setProgress(p),
      })
      blobRef.current = blob

      // Guests: download locally and stop
      if (!isSignedIn) {
        downloadLocally(blob, format)
        setStage('idle')
        onClose()
        toast.success('Downloaded! Sign in to get a shareable link.')
        return
      }

      // Authenticated: upload and create share record
      setStage('uploading')
      setProgress(0)

      const formData = new FormData()
      const ext = format === 'png' ? 'png' : 'webm'
      formData.append('file', blob, `avatar-${Date.now()}.${ext}`)
      formData.append('format', format)
      if (caption) formData.append('caption', caption)
      if (avatarId) formData.append('avatarId', avatarId)

      const res = await fetch('/api/share', {
        method: 'POST',
        body: formData,
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Upload failed' }))
        throw new Error(err.error ?? 'Upload failed')
      }

      const { shareId, shareUrl: url, mediaUrl: media } = await res.json()
      setShareUrl(url)
      setMediaUrl(media)
      setStage('done')
      // Auto-copy the link
      navigator.clipboard.writeText(url).catch(() => {})
      setCopied(true)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong'
      setErrorMessage(msg)
      setStage('error')
      // Cancel any in-progress camera animation
      window.dispatchEvent(new Event('cancelCameraChoreography'))
    }
  }, [format, caption, avatarId, isSignedIn, onClose])

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  const handleCopyLink = useCallback(() => {
    navigator.clipboard.writeText(shareUrl).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }, [shareUrl])

  const twitterUrl = shareUrl
    ? `https://twitter.com/intent/tweet?text=${encodeURIComponent(
        `Check out my avatar on Atomic Rig! ${shareUrl}`,
      )}`
    : ''

  const discordText = shareUrl
    ? `Check out my avatar on Atomic Rig!\n${shareUrl}`
    : ''

  // ---------------------------------------------------------------------------
  // Guard
  // ---------------------------------------------------------------------------

  if (!isOpen) return null

  const isWorking = stage === 'capturing' || stage === 'uploading'
  const progressPct = Math.round(progress * 100)

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backdropFilter: 'blur(8px)', background: 'rgba(30,41,59,0.35)' }}
    >
      {/* Modal pill */}
      <div
        className="relative w-full max-w-md rounded-3xl bg-white/95 shadow-2xl border border-blue-100/60 p-6"
        style={{ backdropFilter: 'blur(24px)' }}
      >
        {/* Close */}
        <button
          onClick={onClose}
          disabled={isWorking}
          className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-40"
          aria-label="Close"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        {/* ── Title ── */}
        <h2 className="text-lg font-bold text-slate-800 mb-1">Share your avatar</h2>
        <p className="text-sm text-slate-500 mb-4">
          {isSignedIn
            ? 'Capture a cinematic clip and get a shareable link.'
            : 'Capture and download your avatar highlight.'}
        </p>

        {/* ── Preview thumbnail ── */}
        <div className="relative rounded-2xl overflow-hidden bg-slate-50 border border-blue-100 mb-4 aspect-square">
          {previewSrc ? (
            <img src={previewSrc} alt="Avatar preview" className="w-full h-full object-cover" />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="w-8 h-8 rounded-full border-2 border-blue-300 border-t-transparent animate-spin" />
            </div>
          )}

          {/* Capture/upload overlay */}
          {isWorking && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/80 backdrop-blur-sm">
              <div className="w-8 h-8 rounded-full border-2 border-blue-500 border-t-transparent animate-spin mb-3" />
              <p className="text-sm font-medium text-slate-700">
                {stage === 'capturing' ? 'Recording…' : 'Uploading…'}
              </p>
              <div className="mt-3 w-48 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className="h-full rounded-full bg-blue-500 transition-all duration-150"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs text-slate-400">{progressPct}%</p>
            </div>
          )}

          {/* Done: show the captured media or confirm icon */}
          {stage === 'done' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-emerald-50/80 backdrop-blur-sm">
              <div className="w-12 h-12 rounded-full bg-emerald-100 flex items-center justify-center mb-2">
                <svg className="w-6 h-6 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <p className="text-xs font-semibold text-emerald-700">Ready to share!</p>
            </div>
          )}

          {/* Watermark badge preview */}
          {stage === 'idle' && (
            <div className="absolute bottom-2.5 right-2.5 bg-white/90 rounded-full px-2.5 py-1 text-xs font-semibold text-blue-800 shadow-sm">
              Atomic Rig
            </div>
          )}
        </div>

        {/* ── Format picker (only before capture) ── */}
        {stage === 'idle' && (
          <div className="mb-4">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Format</p>
            <div className="flex gap-2">
              {(['webm', 'png'] as CaptureFormat[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setFormat(f)}
                  className={`flex-1 py-2 rounded-full text-sm font-medium border transition-colors ${
                    format === f
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200'
                      : 'bg-white text-slate-600 border-blue-100 hover:bg-blue-50'
                  }`}
                >
                  {f === 'webm' ? '🎬 Video' : '🖼 Screenshot'}
                </button>
              ))}
            </div>
            {format === 'webm' && (
              <p className="mt-1.5 text-xs text-slate-400 text-center">
                4-second cinematic orbit · ~4 MB · WebM
              </p>
            )}
            {format === 'png' && (
              <p className="mt-1.5 text-xs text-slate-400 text-center">
                600 × 600 PNG snapshot
              </p>
            )}
          </div>
        )}

        {/* ── Caption (only before capture, signed-in only) ── */}
        {stage === 'idle' && isSignedIn && (
          <div className="mb-4">
            <input
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Add a caption (optional)"
              maxLength={120}
              className="w-full rounded-full border border-blue-100 px-4 py-2 text-sm text-slate-700 placeholder:text-slate-400 bg-white focus:outline-none focus:ring-2 focus:ring-blue-300"
            />
          </div>
        )}

        {/* ── Error ── */}
        {stage === 'error' && (
          <div className="mb-4 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            {errorMessage}
          </div>
        )}

        {/* ── Share URL section (done state) ── */}
        {stage === 'done' && shareUrl && (
          <div className="mb-4 space-y-3">
            {/* URL row */}
            <div className="flex items-center gap-2 rounded-full bg-slate-50 border border-blue-100 pl-4 pr-1.5 py-1.5">
              <span className="flex-1 text-sm text-slate-600 truncate">{shareUrl}</span>
              <button
                onClick={handleCopyLink}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  copied
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-blue-600 text-white hover:bg-blue-700'
                }`}
              >
                {copied ? 'Copied!' : 'Copy'}
              </button>
            </div>

            {/* Social buttons */}
            <div className="flex gap-2">
              <a
                href={twitterUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-medium transition-colors"
              >
                {/* X / Twitter icon */}
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.734l7.737-8.835L1.254 2.25H8.08l4.253 5.622 5.911-5.622Zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
                Tweet
              </a>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(discordText).then(() => {
                    toast.success('Copied for Discord!')
                  })
                }}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-medium transition-colors"
              >
                {/* Discord icon */}
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M20.317 4.492c-1.53-.69-3.17-1.2-4.885-1.49a.075.075 0 0 0-.079.036c-.21.369-.444.85-.608 1.23a18.566 18.566 0 0 0-5.487 0 12.36 12.36 0 0 0-.617-1.23A.077.077 0 0 0 8.562 3c-1.714.29-3.354.8-4.885 1.491a.07.07 0 0 0-.032.027C.533 9.093-.32 13.555.099 17.961a.08.08 0 0 0 .031.055 20.03 20.03 0 0 0 5.993 2.98.078.078 0 0 0 .084-.026c.462-.62.874-1.275 1.226-1.963a.075.075 0 0 0-.041-.104 13.201 13.201 0 0 1-1.872-.878.075.075 0 0 1-.008-.125c.126-.093.252-.19.372-.287a.075.075 0 0 1 .078-.01c3.927 1.764 8.18 1.764 12.061 0a.075.075 0 0 1 .079.009c.12.098.245.195.372.288a.075.075 0 0 1-.006.125c-.598.344-1.22.635-1.873.877a.075.075 0 0 0-.041.105c.36.687.772 1.341 1.225 1.962a.077.077 0 0 0 .084.028 19.963 19.963 0 0 0 6.002-2.981.076.076 0 0 0 .032-.054c.5-5.094-.838-9.52-3.549-13.442a.06.06 0 0 0-.031-.028ZM8.02 15.278c-1.182 0-2.157-1.069-2.157-2.38 0-1.312.956-2.38 2.157-2.38 1.21 0 2.176 1.077 2.157 2.38 0 1.312-.956 2.38-2.157 2.38Zm7.975 0c-1.183 0-2.157-1.069-2.157-2.38 0-1.312.955-2.38 2.157-2.38 1.21 0 2.176 1.077 2.157 2.38 0 1.312-.946 2.38-2.157 2.38Z" />
                </svg>
                Discord
              </button>
              <button
                onClick={() => {
                  if (mediaUrl) {
                    const a = document.createElement('a')
                    a.href = mediaUrl
                    a.download = `atomic-rig-avatar.${format === 'png' ? 'png' : 'webm'}`
                    a.click()
                  }
                }}
                disabled={!mediaUrl}
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-medium transition-colors disabled:opacity-40"
                title="Download file"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
              </button>
            </div>
          </div>
        )}

        {/* ── Action buttons ── */}
        <div className="flex gap-2">
          {(stage === 'idle' || stage === 'error') && (
            <>
              <button
                onClick={onClose}
                className="flex-1 py-2.5 rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-medium transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleExportAndShare}
                className="flex-1 py-2.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm shadow-blue-200 transition-colors"
              >
                {isSignedIn ? 'Export & Share' : 'Download'}
              </button>
            </>
          )}

          {isWorking && (
            <button
              disabled
              className="flex-1 py-2.5 rounded-full bg-blue-200 text-blue-500 text-sm font-semibold cursor-not-allowed"
            >
              Working…
            </button>
          )}

          {stage === 'done' && (
            <button
              onClick={onClose}
              className="flex-1 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium transition-colors"
            >
              Done
            </button>
          )}
        </div>

        {/* ── Guest nudge ── */}
        {!isSignedIn && stage === 'idle' && (
          <p className="mt-3 text-center text-xs text-slate-400">
            <span className="text-blue-500 font-medium">Sign in</span> to get a shareable link for Twitter, Discord & more.
          </p>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Local download helper
// ---------------------------------------------------------------------------

function downloadLocally(blob: Blob, format: CaptureFormat): void {
  const ext = format === 'png' ? 'png' : 'webm'
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `atomic-rig-avatar.${ext}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
