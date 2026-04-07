import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Profile — Atomic Rig',
  description: 'Manage your Atomic Rig account, avatars, and creator settings.',
  openGraph: {
    title: 'Profile — Atomic Rig',
    description: 'Manage your Atomic Rig account, avatars, and creator settings.',
    url: 'https://atomicrig.com/profile',
    siteName: 'Atomic Rig',
    type: 'website',
    images: [{ url: '/og-image.png', width: 410, height: 372, alt: 'Atomic Rig' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Profile — Atomic Rig',
    description: 'Manage your Atomic Rig account, avatars, and creator settings.',
    images: ['/og-image.png'],
  },
}

export default function ProfileLayout({ children }: { children: React.ReactNode }) {
  return children
}
