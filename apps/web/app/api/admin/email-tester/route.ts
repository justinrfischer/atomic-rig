import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/adminAuth'
import { clerkClient } from '@clerk/nextjs/server'
import { sendEmail } from '@/lib/emailClient'
import {
  welcomeEmail,
  betaWaitlistEmail,
  betaApprovedEmail,
  betaDeniedEmail,
  listingSubmittedEmail,
  listingApprovedEmail,
  listingRejectedEmail,
  purchaseBuyerEmail,
  purchaseCreatorEmail,
  betaMigrationEmail,
} from '@/lib/emailTemplates'

// POST /api/admin/email-tester — send a test email to the calling admin
export async function POST(req: NextRequest) {
  const auth = await requireAdminAuth()
  if (auth instanceof NextResponse) return auth

  let body: { template: string; data: Record<string, string> }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }

  const { template, data } = body
  if (!template || typeof data !== 'object') {
    return NextResponse.json({ error: 'template and data required' }, { status: 400 })
  }

  // Look up the admin's email from Clerk
  const clerk = await clerkClient()
  const user = await clerk.users.getUser(auth.userId)
  const adminEmail = user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)
    ?.emailAddress ?? user.emailAddresses[0]?.emailAddress
  if (!adminEmail) {
    return NextResponse.json({ error: 'No email found for admin account' }, { status: 400 })
  }

  let subject: string
  let html: string

  try {
    switch (template) {
      case 'welcome': {
        const result = welcomeEmail({ name: data.name || 'Test User' })
        subject = result.subject
        html = result.html
        break
      }
      case 'betaWaitlist': {
        const result = betaWaitlistEmail({ name: data.name || 'Test User' })
        subject = result.subject
        html = result.html
        break
      }
      case 'betaApproved': {
        const result = betaApprovedEmail({ name: data.name || 'Test User' })
        subject = result.subject
        html = result.html
        break
      }
      case 'betaDenied': {
        const result = betaDeniedEmail({ name: data.name || 'Test User' })
        subject = result.subject
        html = result.html
        break
      }
      case 'listingApproved': {
        const result = listingApprovedEmail({
          creatorName: data.creatorName || 'Test Creator',
          listingTitle: data.listingTitle || 'Test Listing',
          listingId: data.listingId || 'test-id',
        })
        subject = result.subject
        html = result.html
        break
      }
      case 'listingRejected': {
        const result = listingRejectedEmail({
          creatorName: data.creatorName || 'Test Creator',
          listingTitle: data.listingTitle || 'Test Listing',
          listingId: data.listingId || 'test-id',
          rejectionReason: data.rejectionReason || 'Sample rejection reason.',
        })
        subject = result.subject
        html = result.html
        break
      }
      case 'listingSubmitted': {
        const result = listingSubmittedEmail({
          creatorName: data.creatorName || 'Test Creator',
          listingTitle: data.listingTitle || 'Test Listing',
          listingId: data.listingId || 'test-id',
        })
        subject = result.subject
        html = result.html
        break
      }
      case 'purchaseBuyer': {
        const result = purchaseBuyerEmail({
          buyerName: data.buyerName || 'Test Buyer',
          listingTitle: data.listingTitle || 'Test Listing',
          listingId: data.listingId || 'test-id',
          priceUsd: parseFloat(data.priceUsd || '4.99'),
        })
        subject = result.subject
        html = result.html
        break
      }
      case 'purchaseCreator': {
        const result = purchaseCreatorEmail({
          creatorName: data.creatorName || 'Test Creator',
          listingTitle: data.listingTitle || 'Test Listing',
          priceUsd: parseFloat(data.priceUsd || '4.99'),
          payoutUsd: parseFloat(data.payoutUsd || '3.49'),
        })
        subject = result.subject
        html = result.html
        break
      }
      case 'betaMigration': {
        const result = betaMigrationEmail({ name: data.name || 'Test User' })
        subject = result.subject
        html = result.html
        break
      }
      default:
        return NextResponse.json({ error: `Unknown template: ${template}` }, { status: 400 })
    }
  } catch (err) {
    return NextResponse.json({ error: 'Failed to render template' }, { status: 500 })
  }

  const result = await sendEmail({ to: adminEmail, subject: `[TEST] ${subject}`, html }, { throwOnError: true })
    .catch((err: Error) => ({ error: err.message }))

  if (result !== null && typeof result === 'object' && 'error' in result) {
    return NextResponse.json({ error: result.error }, { status: 500 })
  }

  return NextResponse.json({ success: true, sentTo: adminEmail, subject: `[TEST] ${subject}`, messageId: result })
}
