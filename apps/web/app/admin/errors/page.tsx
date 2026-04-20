import { redirect } from 'next/navigation'
import { NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/adminAuth'
import { fetchSentryIssues } from '@/lib/sentryClient'
import ErrorsClient from './ErrorsClient'
import type { SentryData } from '@/lib/sentryClient'

export const metadata = { title: 'Error Logs — Atomic Rig Admin' }

export default async function ErrorsPage() {
  const result = await requireAdminAuth()
  if (result instanceof NextResponse) return redirect('/')

  const authToken = process.env.SENTRY_AUTH_TOKEN
  const org = process.env.SENTRY_ORG
  const project = process.env.SENTRY_PROJECT

  let initialData: SentryData | null = null
  if (authToken && org && project) {
    initialData = await fetchSentryIssues('24h', authToken, org, project).catch((err) => {
      console.error('[admin/errors] Sentry fetch failed:', err)
      return null
    })
  }

  return <ErrorsClient initialData={initialData} sentryOrg={org ?? null} sentryProject={project ?? null} />
}
