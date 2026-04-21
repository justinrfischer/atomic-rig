/**
 * Email Templates
 *
 * HTML email bodies for transactional notifications.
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
                <a href="${APP_URL}/marketplace" style="color:#3b82f6;text-decoration:none;">Explore the Marketplace</a>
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

export interface BetaWaitlistEmailData {
  name: string
}

export function betaWaitlistEmail(data: BetaWaitlistEmailData): {
  subject: string
  html: string
} {
  const html = emailWrapper(`
    <h2 style="margin:0 0 16px;font-size:22px;font-weight:700;color:#1e40af;">
      Particles in motion.
    </h2>
    <p>Hi ${data.name},</p>
    <p>
      Thanks for applying to the <strong>Atomic Rig</strong> beta. Your application is in
      the accelerator — we admit users in controlled batches to keep the reactor stable,
      and we'll reach out the moment a slot opens up for you.
    </p>
    <p style="color:#64748b;font-size:14px;">
      Questions? Reach us at
      <a href="mailto:justin@atomicrig.com" style="color:#3b82f6;">justin@atomicrig.com</a>.
    </p>
  `)

  return {
    subject: `You're in the accelerator — Atomic Rig beta`,
    html,
  }
}

// ---------------------------------------------------------------------------

export interface BetaApprovedEmailData {
  name: string
  signUpUrl?: string  // Clerk invitation URL for new users; omit if they already have an account
}

// ---------------------------------------------------------------------------

export interface WelcomeEmailData {
  name: string
}

export function welcomeEmail(data: WelcomeEmailData): {
  subject: string
  html: string
} {
  const html = emailWrapper(`
    <h2 style="margin:0 0 16px;font-size:22px;font-weight:700;color:#1e40af;">
      The nucleus is yours.
    </h2>
    <p>Hi ${data.name},</p>
    <p>
      Welcome to <strong>Atomic Rig</strong>. Your build station is set up and ready to go.
      Start assembling your avatar from bits, or explore what other builders have contributed
      to the marketplace.
    </p>
    <div style="margin:20px 0;display:flex;gap:12px;">
      <a href="${APP_URL}/editor" style="display:inline-block;background:#2563eb;color:#ffffff;font-size:14px;font-weight:600;padding:12px 24px;border-radius:10px;text-decoration:none;">
        Open the editor →
      </a>
    </div>
    <p style="color:#64748b;font-size:14px;">
      Questions? Reach us at
      <a href="mailto:justin@atomicrig.com" style="color:#3b82f6;">justin@atomicrig.com</a>.
    </p>
  `)

  return {
    subject: `Your build station is ready — Atomic Rig`,
    html,
  }
}

// ---------------------------------------------------------------------------

export interface ListingSubmittedEmailData {
  creatorName: string
  listingTitle: string
  listingId: string
}

export function listingSubmittedEmail(data: ListingSubmittedEmailData): {
  subject: string
  html: string
} {
  const dashboardUrl = `${APP_URL}/creator/dashboard`
  const html = emailWrapper(`
    <h2 style="margin:0 0 16px;font-size:22px;font-weight:700;color:#1e40af;">
      Submission received.
    </h2>
    <p>Hi ${data.creatorName},</p>
    <p>
      Your listing <strong>"${data.listingTitle}"</strong> has entered the review queue.
      We evaluate all submissions within 1–2 business days and will notify you once a
      decision is made.
    </p>
    <p style="color:#64748b;font-size:14px;">
      Until then, you can manage your submission from your
      <a href="${dashboardUrl}" style="color:#3b82f6;">Creator Dashboard</a>.
    </p>
  `)

  return {
    subject: `Submission received — "${data.listingTitle}" is in the queue`,
    html,
  }
}

// ---------------------------------------------------------------------------

export interface PurchaseBuyerEmailData {
  buyerName: string
  listingTitle: string
  listingId: string
  priceUsd: number
}

export function purchaseBuyerEmail(data: PurchaseBuyerEmailData): {
  subject: string
  html: string
} {
  const listingUrl = `${APP_URL}/marketplace/${data.listingId}`
  const formattedPrice = `$${data.priceUsd.toFixed(2)}`
  const html = emailWrapper(`
    <h2 style="margin:0 0 16px;font-size:22px;font-weight:700;color:#166534;">
      Element acquired.
    </h2>
    <p>Hi ${data.buyerName},</p>
    <p>
      You've successfully purchased <strong>"${data.listingTitle}"</strong>
      for <strong>${formattedPrice}</strong>. It's now in your library and ready
      to use in your builds.
    </p>
    <a href="${APP_URL}/editor" style="display:inline-block;margin:16px 0;background:#2563eb;color:#ffffff;font-size:14px;font-weight:600;padding:12px 24px;border-radius:10px;text-decoration:none;">
      Open the editor →
    </a>
    <p style="color:#64748b;font-size:14px;">
      You can view the original listing at
      <a href="${listingUrl}" style="color:#3b82f6;">atomicrig.com/marketplace</a>.
      Questions? <a href="mailto:justin@atomicrig.com" style="color:#3b82f6;">justin@atomicrig.com</a>
    </p>
  `)

  return {
    subject: `Element acquired — "${data.listingTitle}"`,
    html,
  }
}

// ---------------------------------------------------------------------------

export interface PurchaseCreatorEmailData {
  creatorName: string
  listingTitle: string
  priceUsd: number
  payoutUsd: number
}

export function purchaseCreatorEmail(data: PurchaseCreatorEmailData): {
  subject: string
  html: string
} {
  const dashboardUrl = `${APP_URL}/creator/dashboard`
  const formattedPrice = `$${data.priceUsd.toFixed(2)}`
  const formattedPayout = `$${data.payoutUsd.toFixed(2)}`
  const html = emailWrapper(`
    <h2 style="margin:0 0 16px;font-size:22px;font-weight:700;color:#166534;">
      Reaction triggered.
    </h2>
    <p>Hi ${data.creatorName},</p>
    <p>
      Your listing <strong>"${data.listingTitle}"</strong> just sold for
      <strong>${formattedPrice}</strong>. Your payout of
      <strong>${formattedPayout}</strong> will be reflected in your Creator Dashboard.
    </p>
    <a href="${dashboardUrl}" style="display:inline-block;margin:16px 0;background:#2563eb;color:#ffffff;font-size:14px;font-weight:600;padding:12px 24px;border-radius:10px;text-decoration:none;">
      View Creator Dashboard →
    </a>
  `)

  return {
    subject: `Reaction triggered — "${data.listingTitle}" just sold`,
    html,
  }
}

// ---------------------------------------------------------------------------

export function betaApprovedEmail(data: BetaApprovedEmailData): {
  subject: string
  html: string
} {
  const isNewUser = !!data.signUpUrl
  const ctaUrl = data.signUpUrl ?? `${APP_URL}/editor`
  const ctaLabel = isNewUser ? 'Create your account →' : 'Open Atomic Rig →'
  const body = isNewUser
    ? `Your beta application has been accepted. Click below to create your account — your access is activated automatically. No codes, no reconfiguration. You're fully charged.`
    : `Your beta application has been accepted. Sign in to your existing account and you're in — access is already active. You're fully charged.`

  const html = emailWrapper(`
    <h2 style="margin:0 0 16px;font-size:22px;font-weight:700;color:#166534;">
      Critical mass achieved.
    </h2>
    <p>Hi ${data.name},</p>
    <p>${body}</p>
    <a href="${ctaUrl}" style="display:inline-block;margin:16px 0;background:#2563eb;color:#ffffff;font-size:14px;font-weight:600;padding:12px 24px;border-radius:10px;text-decoration:none;">
      ${ctaLabel}
    </a>
    <p style="color:#64748b;font-size:14px;">
      As a beta user you have access to all Pro features. We'd love your feedback —
      send it to <a href="mailto:justin@atomicrig.com" style="color:#3b82f6;">justin@atomicrig.com</a>
      or use the in-app feedback button.
    </p>
  `)

  return {
    subject: `Critical mass — welcome to the Atomic Rig beta`,
    html,
  }
}

// ---------------------------------------------------------------------------

export interface BetaDeniedEmailData {
  name: string
}

export function betaDeniedEmail(data: BetaDeniedEmailData): {
  subject: string
  html: string
} {
  const html = emailWrapper(`
    <h2 style="margin:0 0 16px;font-size:22px;font-weight:700;color:#475569;">
      Not this cycle.
    </h2>
    <p>Hi ${data.name},</p>
    <p>
      Your application didn't make it into this cohort. We're admitting users in small,
      controlled batches — you'll remain in the queue and we'll re-evaluate as capacity
      opens up in future cycles.
    </p>
    <p>No action needed on your end.</p>
    <p style="color:#64748b;font-size:14px;">
      Questions? Reach us at
      <a href="mailto:justin@atomicrig.com" style="color:#3b82f6;">justin@atomicrig.com</a>.
    </p>
  `)

  return {
    subject: `Your Atomic Rig beta application`,
    html,
  }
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
      New element confirmed.
    </h2>
    <p>Hi ${data.creatorName},</p>
    <p>
      Your listing <strong>"${data.listingTitle}"</strong> has been verified and is now
      live on the Atomic Rig marketplace. Builders can discover, preview, and purchase
      your work.
    </p>
    <a href="${listingUrl}" style="display:inline-block;margin:16px 0;background:#2563eb;color:#ffffff;font-size:14px;font-weight:600;padding:12px 24px;border-radius:10px;text-decoration:none;">
      View your listing →
    </a>
    <p style="color:#64748b;font-size:14px;">
      Manage your listings any time from your
      <a href="${APP_URL}/creator/dashboard" style="color:#3b82f6;">Creator Dashboard</a>.
    </p>
  `)

  return {
    subject: `New element confirmed — "${data.listingTitle}" is live`,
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
      Unstable configuration.
    </h2>
    <p>Hi ${data.creatorName},</p>
    <p>
      Your listing <strong>"${data.listingTitle}"</strong> didn't pass review in its
      current state. See the lab notes below, address the feedback, and resubmit from
      your Creator Dashboard.
    </p>
    <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:16px;margin:16px 0;">
      <p style="margin:0;font-size:14px;font-weight:600;color:#991b1b;">Lab notes:</p>
      <p style="margin:8px 0 0;font-size:14px;color:#7f1d1d;">${data.rejectionReason}</p>
    </div>
    <p>
      We review all resubmissions within 1–2 business days.
    </p>
    <a href="${dashboardUrl}" style="display:inline-block;margin:16px 0;background:#2563eb;color:#ffffff;font-size:14px;font-weight:600;padding:12px 24px;border-radius:10px;text-decoration:none;">
      Go to Creator Dashboard →
    </a>
    <p style="color:#64748b;font-size:14px;">
      If you believe this decision was made in error, contact us at
      <a href="mailto:justin@atomicrig.com" style="color:#3b82f6;">justin@atomicrig.com</a>.
    </p>
  `)

  return {
    subject: `Unstable configuration — "${data.listingTitle}" needs changes`,
    html,
  }
}

// ---------------------------------------------------------------------------

export interface SubscriptionConfirmationEmailData {
  name: string
  tier: 'pro' | 'dev'
}

export function subscriptionConfirmationEmail(data: SubscriptionConfirmationEmailData): {
  subject: string
  html: string
} {
  const isPro = data.tier === 'pro'

  const headline = isPro ? 'You just went Pro. ⚡' : 'Dev tier activated. Let\'s ship something.'
  const intro = isPro
    ? `You're now on <strong>Atomic Rig Pro</strong> — and your build station just got a serious upgrade.`
    : `You're now on <strong>Atomic Rig Dev</strong>. Commercial use, Roblox R15 export, and the full kit are unlocked.`

  const features = isPro
    ? [
        '🔓 <strong>Unlimited 2048px exports</strong> — GLB, FBX, USDZ, all yours',
        '🤖 <strong>AI assistant</strong> — build from a text prompt or bulk-change your rig in seconds',
        '✨ <strong>5 AI generation credits / month</strong> — turn reference images into 3D bits',
        '🧩 <strong>Early access to new bits</strong> — first look at everything added to the platform',
      ]
    : [
        '🔓 <strong>Commercial use license</strong> on all downloads and marketplace purchases',
        '📦 <strong>Roblox R15 FBX export</strong> — validated and ready to import',
        '🚀 <strong>Send to Roblox</strong> — 10 platform pushes / month included',
        '🖼️ <strong>4096px texture option</strong> for maximum quality exports',
        '🤖 <strong>15 AI generation credits / month</strong>',
      ]

  const featureRows = features
    .map(f => `<tr><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;font-size:14px;color:#1e293b;">${f}</td></tr>`)
    .join('')

  const ctaLabel = isPro ? 'Start building →' : 'Open the editor →'

  const html = emailWrapper(`
    <h2 style="margin:0 0 16px;font-size:24px;font-weight:700;color:#1e40af;">
      ${headline}
    </h2>
    <p>Hi ${data.name},</p>
    <p>${intro}</p>
    <p style="font-weight:600;color:#475569;margin-bottom:4px;">What's unlocked:</p>
    <table cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 20px;">
      ${featureRows}
    </table>
    <div style="margin:20px 0;">
      <a href="${APP_URL}/editor" style="display:inline-block;background:#2563eb;color:#ffffff;font-size:14px;font-weight:700;padding:14px 28px;border-radius:12px;text-decoration:none;">
        ${ctaLabel}
      </a>
    </div>
    <p style="color:#64748b;font-size:13px;border-top:1px solid #e2e8f0;padding-top:16px;margin-top:8px;">
      You're billed monthly — cancel any time from your account settings. Questions?
      Reply to this email or reach us at
      <a href="mailto:justin@atomicrig.com" style="color:#3b82f6;">justin@atomicrig.com</a>.
    </p>
  `)

  const subjectLine = isPro
    ? `You're on Pro ⚡ — Atomic Rig`
    : `Dev tier activated — Atomic Rig`

  return { subject: subjectLine, html }
}

// ---------------------------------------------------------------------------

export interface BetaMigrationEmailData {
  name: string
}

export function betaMigrationEmail(data: BetaMigrationEmailData): {
  subject: string
  html: string
} {
  const signUpUrl = `${APP_URL}/sign-in`
  const html = emailWrapper(`
    <h2 style="margin:0 0 16px;font-size:22px;font-weight:700;color:#1e40af;">
      We've gone live — and we want you back.
    </h2>
    <p>Hi ${data.name},</p>
    <p>
      Atomic Rig is progressing and during our beta we migrated to a new
      authentication system, which means beta accounts weren't carried over automatically.
      <strong>You'll need to create a new account</strong> to pick up where you left off.
    </p>
    <p>
      We know that's friction and we're sorry for it. Beta testing is exactly what it
      says on the tin: growing pains included. Your feedback during that phase directly
      shaped what launched, and we're grateful for it.
    </p>
    <p>
      Here's what's new since you last built:
    </p>
    <ul style="padding-left:20px;margin:0 0 16px;">
      <li style="margin-bottom:8px;"><strong>FBX export</strong> — download your avatar as a binary FBX 7.4 file, ready to import into Blender, Unity, or Unreal.</li>
      <li style="margin-bottom:8px;"><strong>Marketplace</strong> — buy and sell bits with other builders.</li>
      <li style="margin-bottom:8px;"><strong>Collections</strong> — organise your bits into named sets.</li>
      <li style="margin-bottom:8px;">Get a tour in the app under <strong>Menu → Take the Tour</strong>.</li>
    </ul>
    <a href="${signUpUrl}" style="display:inline-block;margin:16px 0;background:#2563eb;color:#ffffff;font-size:14px;font-weight:600;padding:12px 24px;border-radius:10px;text-decoration:none;">
      Create your account →
    </a>
    <p style="color:#64748b;font-size:14px;">
      Questions or feedback? We're always at
      <a href="mailto:justin@atomicrig.com" style="color:#3b82f6;">justin@atomicrig.com</a>.
    </p>
  `)

  return {
    subject: `Atomic Rig is live — create your account to continue building`,
    html,
  }
}
