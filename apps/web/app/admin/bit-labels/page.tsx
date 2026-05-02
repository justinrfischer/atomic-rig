import { requireAdminAuth } from '@/lib/adminAuth'
import BitLabelsClient from './BitLabelsClient'

export const metadata = { title: 'Bit Labels — Admin' }

export default async function BitLabelsPage() {
  await requireAdminAuth()
  return <BitLabelsClient />
}
