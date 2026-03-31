import { redirect } from 'next/navigation'
import { requireAdminAuth } from '@/lib/adminAuth'
import { clerkClient } from '@clerk/nextjs/server'
import Link from 'next/link'
import EmailTesterClient from './EmailTesterClient'

export const metadata = {
  title: 'Email Tester — Admin — Atomic Rig',
}

export default async function EmailTesterPage() {
  const auth = await requireAdminAuth()
  if (auth instanceof Response) return redirect('/')

  const clerk = await clerkClient()
  const user = await clerk.users.getUser(auth.userId)
  const adminEmail =
    user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress ??
    user.emailAddresses[0]?.emailAddress ??
    ''

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-sm border-b border-slate-200/60 flex items-center justify-between px-6 h-14">
        <div className="flex items-center gap-3">
          <Link href="/admin" className="text-slate-500 hover:text-slate-800 transition-colors text-sm">
            ← Admin
          </Link>
          <span className="text-slate-300">/</span>
          <span className="text-slate-800 font-semibold text-sm">Email Tester</span>
        </div>
        <span className="text-xs font-semibold uppercase tracking-widest text-slate-400 bg-slate-100 px-3 py-1 rounded-full">
          Admin
        </span>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-14">
        <div className="mb-10">
          <h1 className="text-4xl font-black text-slate-900 mb-2">Email Tester</h1>
          <p className="text-slate-500">
            Send any transactional email to yourself to preview it in a real inbox.
          </p>
        </div>

        <EmailTesterClient adminEmail={adminEmail} />
      </main>
    </div>
  )
}
