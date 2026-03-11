import { redirect } from 'next/navigation'
import { requireAdminAuth } from '@/lib/adminAuth'
import Link from 'next/link'
import ThumbnailUpdaterClient from './ThumbnailUpdaterClient'

export const metadata = {
  title: 'Thumbnail Updater — Admin — Atomic Rig',
}

export default async function ThumbnailUpdaterPage() {
  const result = await requireAdminAuth()
  if (result instanceof Response) return redirect('/')

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-gradient-to-br from-slate-50 to-blue-50">
      <header className="shrink-0 bg-white/80 backdrop-blur-sm border-b border-slate-200/60 flex items-center gap-3 px-6 h-14">
        <Link href="/admin" className="text-slate-400 hover:text-slate-700 text-sm transition-colors">
          ← Admin
        </Link>
        <span className="text-slate-300">/</span>
        <span className="text-slate-800 font-semibold text-sm">Thumbnail Updater</span>
      </header>

      <main className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-4 py-14">
          <div className="mb-10">
            <h1 className="text-4xl font-black text-slate-900 mb-2">Thumbnail Updater</h1>
            <p className="text-slate-500">
              Regenerate and upload catalog bit thumbnails to Supabase storage.
            </p>
          </div>

          <ThumbnailUpdaterClient />
        </div>
      </main>
    </div>
  )
}
