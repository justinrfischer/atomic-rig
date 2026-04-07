import { Suspense } from 'react'
import type { Metadata } from 'next'
import EditorContent from '@/components/editor/EditorContent'

export const metadata: Metadata = {
  title: 'Atomic Rig — Avatar Editor',
  description: 'Build modular 3D avatars from bits on a Mixamo-compatible humanoid skeleton. Export ready-to-use GLBs for VRChat, games, and more.',
  openGraph: {
    title: 'Atomic Rig — Avatar Editor',
    description: 'Build modular 3D avatars from bits on a Mixamo-compatible humanoid skeleton.',
    url: 'https://atomicrig.com/editor',
    siteName: 'Atomic Rig',
    type: 'website',
    images: [{ url: '/og-image.png', width: 410, height: 372, alt: 'Atomic Rig' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Atomic Rig — Avatar Editor',
    description: 'Build modular 3D avatars from bits on a Mixamo-compatible humanoid skeleton.',
    images: ['/og-image.png'],
  },
}

export default function EditorPage() {
  return (
    <Suspense fallback={
      <div className="h-screen w-screen flex items-center justify-center bg-black">
        <div className="text-white text-lg">Loading editor...</div>
      </div>
    }>
      <EditorContent />
    </Suspense>
  )
}
