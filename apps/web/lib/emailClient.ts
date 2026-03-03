/**
 * Email Client — Resend
 *
 * Thin wrapper around the Resend SDK.
 * Reads RESEND_API_KEY and RESEND_FROM_EMAIL from environment.
 *
 * Add to .env.local:
 *   RESEND_API_KEY=re_xxxxxxxxxxxxxxxxxxxx
 *   RESEND_FROM_EMAIL=noreply@atomicrig.io
 */

import { Resend } from 'resend'

function getResend(): Resend {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    throw new Error('RESEND_API_KEY is not set')
  }
  return new Resend(apiKey)
}

export interface SendEmailOptions {
  to: string
  subject: string
  html: string
}

/**
 * Send a transactional email via Resend.
 * Returns the message ID on success.
 * Throws on hard failure; logs warning and swallows on soft failure so callers
 * don't have a broken API response just because email delivery failed.
 */
export async function sendEmail(
  options: SendEmailOptions,
  { throwOnError = false }: { throwOnError?: boolean } = {}
): Promise<string | null> {
  const from = process.env.RESEND_FROM_EMAIL || 'noreply@atomicrig.io'
  const resend = getResend()

  try {
    const { data, error } = await resend.emails.send({
      from,
      to: options.to,
      subject: options.subject,
      html: options.html,
    })

    if (error) {
      console.error('[emailClient] Resend error:', error)
      if (throwOnError) throw new Error(error.message)
      return null
    }

    return data?.id ?? null
  } catch (err) {
    console.error('[emailClient] Failed to send email:', err)
    if (throwOnError) throw err
    return null
  }
}
