import { redirect } from 'next/navigation'
import { requireAdminAuth } from '@/lib/adminAuth'
import Link from 'next/link'

export const metadata = {
  title: 'Admin — Atomic Rig',
}

const ADMIN_PAGES = [
  {
    href: '/admin/usage',
    emoji: '📈',
    title: 'Usage',
    description: 'Daily activity: avatars built, collections created, bits uploaded.',
  },
  {
    href: '/admin/errors',
    emoji: '🚨',
    title: 'Error Logs',
    description: 'Daily Sentry triage — severity stats and issue table for the previous 24 hours.',
  },
  {
    href: '/admin/beta-signups',
    emoji: '🧪',
    title: 'Beta Signups',
    description: 'Review access requests, approve or deny testers.',
  },
  {
    href: '/admin/marketplace',
    emoji: '🏪',
    title: 'Marketplace Moderation',
    description: 'Review pending listings and user reports.',
  },
  {
    href: '/admin/listings',
    emoji: '📋',
    title: 'Review Listings',
    description: 'Approve or reject pending marketplace submissions.',
  },
  {
    href: '/admin/starter-bits',
    emoji: '🔩',
    title: 'Starter Bits',
    description: 'Manage the starter bits included in the free starter kit for new users.',
  },
  {
    href: '/admin/starter-collections',
    emoji: '📦',
    title: 'Starter Bit Collections',
    description: 'Manage the starter Bit Collections seeded into new user accounts during onboarding.',
  },
  {
    href: '/admin/starter-avatars',
    emoji: '🤖',
    title: 'Starter Avatars',
    description: 'Manage the starter avatars seeded into new user accounts during onboarding.',
  },
  {
    href: '/admin/thumbnail-updater',
    emoji: '🖼️',
    title: 'Thumbnail Updater',
    description: 'Regenerate and upload catalog bit thumbnails to Supabase storage.',
  },
  {
    href: '/admin/feedback',
    emoji: '💬',
    title: 'User Feedback',
    description: 'Browse in-app feedback submitted by beta testers.',
  },
  {
    href: '/admin/email-tester',
    emoji: '✉️',
    title: 'Email Tester',
    description: 'Send any transactional email to yourself to preview it in a real inbox.',
  },
  {
    href: '/admin/tier-switcher',
    emoji: '🎚️',
    title: 'Tier Switcher',
    description: 'Switch your account between free / beta / pro / dev / studio tiers for local testing. Dev only.',
  },
  {
    href: '/admin/bit-labels',
    emoji: '🏷️',
    title: 'Bit Labels',
    description: 'Review and curate user-created bit labels from the upload modal.',
  },
]

export default async function AdminIndexPage() {
  const result = await requireAdminAuth()
  if (result instanceof Response) return redirect('/')

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Nav */}
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-sm border-b border-slate-200/60 flex items-center justify-between px-6 h-14">
        <Link href="/" className="text-slate-800 font-bold text-base hover:text-blue-600 transition-colors">
          Atomic Rig
        </Link>
        <span className="text-xs font-semibold uppercase tracking-widest text-slate-400 bg-slate-100 px-3 py-1 rounded-full">
          Admin
        </span>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-14">
        <div className="mb-10">
          <h1 className="text-4xl font-black text-slate-900 mb-2">Admin</h1>
          <p className="text-slate-500">Manage Atomic Rig — beta access, marketplace, and content.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {ADMIN_PAGES.map((page) => (
            <Link
              key={page.href}
              href={page.href}
              className="bg-white rounded-2xl border border-slate-200 p-7 flex flex-col gap-3 hover:border-blue-300 hover:shadow-md transition-all group"
            >
              <span className="text-3xl">{page.emoji}</span>
              <div>
                <h2 className="font-black text-slate-900 text-lg group-hover:text-blue-600 transition-colors">
                  {page.title}
                </h2>
                <p className="text-slate-500 text-sm mt-1 leading-relaxed">{page.description}</p>
              </div>
              <span className="text-xs font-semibold text-blue-600 mt-auto">
                Open →
              </span>
            </Link>
          ))}
        </div>
      </main>
    </div>
  )
}
