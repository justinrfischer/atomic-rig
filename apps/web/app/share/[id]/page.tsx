/**
 * /share/[id]  — Public shareable avatar highlight page.
 *
 * Open Graph + Twitter Card meta is generated server-side so embeds
 * work natively on Twitter/X, Discord, Reddit, and iMessage.
 */

import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import Link from 'next/link'
import { format as formatDate } from 'date-fns'

// ---------------------------------------------------------------------------
// Data fetch
// ---------------------------------------------------------------------------

interface ShareData {
  id: string
  user_id: string
  format: 'webm' | 'png'
  media_url: string
  thumbnail_url: string
  caption: string | null
  created_at: string
  view_count: number
  username: string
}

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://atomicrig.io'

async function getShare(id: string): Promise<ShareData | null> {
  try {
    const res = await fetch(`${BASE_URL}/api/share/${id}`, {
      next: { revalidate: 60 }, // cache for 1 min, fresh enough for view counts
    })
    if (!res.ok) return null
    return res.json()
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Metadata (Open Graph + Twitter Card)
// ---------------------------------------------------------------------------

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const share = await getShare(id)

  if (!share) {
    return { title: 'Share not found — Atomic Rig' }
  }

  const title = `${share.username}'s Avatar — Atomic Rig`
  const description =
    share.caption?.trim() ||
    'Check out this avatar built on Atomic Rig — the modular 3D avatar builder.'
  const shareUrl = `${BASE_URL}/share/${id}`

  // Use thumbnail for images; for video we also register the player card
  const isVideo = share.format === 'webm'
  const previewImage = share.thumbnail_url || share.media_url

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: shareUrl,
      siteName: 'Atomic Rig',
      type: 'website',
      images: previewImage
        ? [{ url: previewImage, width: 600, height: 600, alt: title }]
        : [],
      videos: isVideo ? [{ url: share.media_url, type: 'video/webm' }] : undefined,
    },
    twitter: {
      card: isVideo ? 'player' : 'summary_large_image',
      title,
      description,
      images: previewImage ? [previewImage] : [],
      // Twitter player card fields (only used when card = 'player')
      ...(isVideo
        ? {
            players: [
              {
                playerUrl: share.media_url,
                streamUrl: share.media_url,
                width: 600,
                height: 600,
              },
            ],
          }
        : {}),
    },
    alternates: { canonical: shareUrl },
  }
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default async function SharePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const share = await getShare(id)

  if (!share) notFound()

  // Fire view-count increment (fire-and-forget, don't await)
  fetch(`${BASE_URL}/api/share/${id}`, { method: 'PATCH' }).catch(() => {})

  const isVideo = share.format === 'webm'
  const dateStr = formatDate(new Date(share.created_at), 'MMM d, yyyy')

  return (
    <main className="min-h-screen bg-gradient-to-b from-[#f0f4ff] to-white flex flex-col items-center justify-center p-4">
      {/* Card */}
      <div className="w-full max-w-sm rounded-3xl bg-white/90 shadow-2xl border border-blue-100/60 overflow-hidden"
           style={{ backdropFilter: 'blur(20px)' }}>

        {/* Media */}
        <div className="relative bg-white aspect-square">
          {isVideo ? (
            <video
              src={share.media_url}
              autoPlay
              loop
              muted
              playsInline
              className="w-full h-full object-cover"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={share.media_url}
              alt={`${share.username}'s avatar`}
              className="w-full h-full object-cover"
            />
          )}

          {/* "Atomic Rig" watermark pill — mirrors what's baked into the capture */}
          <div className="absolute bottom-3 right-3 bg-white/90 rounded-full px-3 py-1 text-xs font-semibold text-blue-800 shadow-sm">
            Atomic Rig
          </div>
        </div>

        {/* Info */}
        <div className="px-5 pt-4 pb-5 space-y-3">
          {/* Header row */}
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-semibold text-slate-800 text-base leading-tight">
                {share.username}&apos;s Avatar
              </p>
              <p className="text-xs text-slate-400 mt-0.5">{dateStr}</p>
            </div>
            {share.view_count > 0 && (
              <span className="shrink-0 text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
                {share.view_count.toLocaleString()}
              </span>
            )}
          </div>

          {/* Caption */}
          {share.caption && (
            <p className="text-sm text-slate-600 leading-relaxed">{share.caption}</p>
          )}

          {/* CTA */}
          <Link
            href="/"
            className="mt-1 flex items-center justify-center gap-2 w-full py-3 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm shadow-blue-200 transition-colors"
          >
            Build your own avatar
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
            </svg>
          </Link>
        </div>
      </div>

      {/* Subtle footer */}
      <p className="mt-6 text-xs text-slate-400">
        Made with{' '}
        <Link href="/" className="text-blue-500 hover:underline">
          Atomic Rig
        </Link>
        {' '}— the modular 3D avatar builder
      </p>
    </main>
  )
}
