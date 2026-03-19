/**
 * Email Templates
 *
 * HTML email bodies for marketplace creator notifications.
 * All templates are plain HTML; no React components needed for server-side email rendering.
 */

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://atomicrig.com'

const baseStyle = `
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  line-height: 1.6;
  color: #1e293b;
`

function emailWrapper(content: string): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="margin:0;padding:0;background:#f8fafc;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;">
    <tr>
      <td align="center" style="padding:40px 20px;">
        <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#1e40af,#3b82f6);padding:28px 32px;">
              <span style="color:#ffffff;font-size:20px;font-weight:700;letter-spacing:-0.02em;">Atomic Rig</span>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="${baseStyle}padding:32px;">
              ${content}
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="padding:20px 32px;border-top:1px solid #e2e8f0;">
              <p style="margin:0;font-size:12px;color:#94a3b8;">
                © ${new Date().getFullYear()} Atomic Rig. All rights reserved.<br>
                <a href="${APP_URL}/marketplace" style="color:#3b82f6;text-decoration:none;">Visit Marketplace</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`
}

// ---------------------------------------------------------------------------

export interface ListingApprovedEmailData {
  creatorName: string
  listingTitle: string
  listingId: string
}

export function listingApprovedEmail(data: ListingApprovedEmailData): {
  subject: string
  html: string
} {
  const listingUrl = `${APP_URL}/marketplace/${data.listingId}`
  const html = emailWrapper(`
    <h2 style="margin:0 0 16px;font-size:22px;font-weight:700;color:#166534;">
      🎉 Your listing is live!
    </h2>
    <p>Hi ${data.creatorName},</p>
    <p>
      Great news — your listing <strong>"${data.listingTitle}"</strong> has been
      approved and is now live on the Atomic Rig marketplace.
    </p>
    <p>Buyers can now discover, preview, and purchase your work.</p>
    <a href="${listingUrl}" style="display:inline-block;margin:16px 0;background:#2563eb;color:#ffffff;font-size:14px;font-weight:600;padding:12px 24px;border-radius:10px;text-decoration:none;">
      View your listing →
    </a>
    <p style="color:#64748b;font-size:14px;">
      You can manage your listings any time from your
      <a href="${APP_URL}/creator/dashboard" style="color:#3b82f6;">Creator Dashboard</a>.
    </p>
  `)

  return {
    subject: `Your listing "${data.listingTitle}" is approved and live`,
    html,
  }
}

// ---------------------------------------------------------------------------

export interface ListingRejectedEmailData {
  creatorName: string
  listingTitle: string
  listingId: string
  rejectionReason: string
}

export function listingRejectedEmail(data: ListingRejectedEmailData): {
  subject: string
  html: string
} {
  const dashboardUrl = `${APP_URL}/creator/dashboard`
  const html = emailWrapper(`
    <h2 style="margin:0 0 16px;font-size:22px;font-weight:700;color:#991b1b;">
      Listing not approved
    </h2>
    <p>Hi ${data.creatorName},</p>
    <p>
      Unfortunately, your listing <strong>"${data.listingTitle}"</strong> was not
      approved at this time.
    </p>
    <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:16px;margin:16px 0;">
      <p style="margin:0;font-size:14px;font-weight:600;color:#991b1b;">Reason:</p>
      <p style="margin:8px 0 0;font-size:14px;color:#7f1d1d;">${data.rejectionReason}</p>
    </div>
    <p>
      Please address the feedback above and re-submit your listing from your
      Creator Dashboard. We review all listings within 1–2 business days.
    </p>
    <a href="${dashboardUrl}" style="display:inline-block;margin:16px 0;background:#2563eb;color:#ffffff;font-size:14px;font-weight:600;padding:12px 24px;border-radius:10px;text-decoration:none;">
      Go to Creator Dashboard →
    </a>
    <p style="color:#64748b;font-size:14px;">
      If you believe this decision was made in error, please contact us at
      <a href="mailto:support@atomicrig.com" style="color:#3b82f6;">support@atomicrig.com</a>.
    </p>
  `)

  return {
    subject: `Action needed: Your listing "${data.listingTitle}" was not approved`,
    html,
  }
}

// ---------------------------------------------------------------------------

export interface BetaWaitlistEmailData {
  name: string
}

export function betaWaitlistEmail(data: BetaWaitlistEmailData): {
  subject: string
  html: string
} {
  const html = emailWrapper(`
    <h2 style="margin:0 0 16px;font-size:22px;font-weight:700;color:#1e40af;">
      You're on the list!
    </h2>
    <p>Hi ${data.name},</p>
    <p>
      Thanks for signing up for the <strong>Atomic Rig</strong> beta. You're officially on the
      waitlist — we're reviewing applications and will be in touch as soon as a spot opens up for you.
    </p>
    <p>
      In the meantime, you can explore the public marketplace and get a feel for what
      Atomic Rig has to offer.
    </p>
    <a href="${APP_URL}/marketplace" style="display:inline-block;margin:16px 0;background:#2563eb;color:#ffffff;font-size:14px;font-weight:600;padding:12px 24px;border-radius:10px;text-decoration:none;">
      Browse the marketplace →
    </a>
    <p style="color:#64748b;font-size:14px;">
      Questions? Reach us at
      <a href="mailto:support@atomicrig.com" style="color:#3b82f6;">support@atomicrig.com</a>.
    </p>
  `)

  return {
    subject: `You're on the Atomic Rig beta waitlist`,
    html,
  }
}

// ---------------------------------------------------------------------------

export interface BetaApprovedEmailData {
  name: string
}

export function betaApprovedEmail(data: BetaApprovedEmailData): {
  subject: string
  html: string
} {
  const html = emailWrapper(`
    <h2 style="margin:0 0 16px;font-size:22px;font-weight:700;color:#166534;">
      You're in! Welcome to the Atomic Rig beta 🎉
    </h2>
    <p>Hi ${data.name},</p>
    <p>
      Great news — your application has been accepted. You now have full access to
      <strong>Atomic Rig</strong>. Sign in (or create your account) using the same email address
      you used to apply and your access will be activated automatically.
    </p>
    <a href="${APP_URL}" style="display:inline-block;margin:16px 0;background:#2563eb;color:#ffffff;font-size:14px;font-weight:600;padding:12px 24px;border-radius:10px;text-decoration:none;">
      Start building →
    </a>
    <p style="color:#64748b;font-size:14px;">
      As a beta user you have access to all features of Atomic Rig. We'd love your feedback —
      send it to <a href="mailto:feedback@atomicrig.com" style="color:#3b82f6;">feedback@atomicrig.com</a>
      or use the in-app feedback button.
    </p>
  `)

  return {
    subject: `You're in — welcome to the Atomic Rig beta!`,
    html,
  }
}
