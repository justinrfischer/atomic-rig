import { auth, currentUser } from '@clerk/nextjs/server'
import type { Metadata } from 'next'
import Link from 'next/link'
import WelcomeClaim from './WelcomeClaim'

export const metadata: Metadata = {
  title: 'Welcome to Atomic Rig 🤖 — VIP Early Access',
  description: 'You\'re on the list! Claim your free 30-day Pro trial and 25 Image-to-3D credits.',
}

export default async function WelcomePage() {
  // Try to detect whether this user has already claimed — so we can pre-set the button state
  // without a flash. Falls through gracefully if not signed in.
  let alreadyClaimed = false
  try {
    const { userId } = await auth()
    if (userId) {
      const user = await currentUser()
      alreadyClaimed = user?.publicMetadata?.vip_claimed === true
    }
  } catch {
    // Ignore — client component will handle the claim state
  }

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-slate-50 to-blue-50">

      {/* Nav bar — matches marketplace/upgrade header style */}
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-sm border-b border-slate-200/60 flex items-center justify-between px-6 h-14">
        <span className="text-slate-800 font-bold text-base">Atomic Rig</span>
        <Link
          href="/"
          className="text-sm font-medium text-slate-600 hover:text-blue-600 transition-colors"
        >
          ← Back to Editor
        </Link>
      </header>

      {/* Main content */}
      <main className="flex-1 flex flex-col items-center px-4 py-14 sm:py-20">
        <div className="max-w-2xl w-full space-y-10">

          {/* Hero */}
          <div className="text-center space-y-4">
            <div className="inline-block px-3 py-1 rounded-full text-xs font-bold uppercase tracking-widest text-blue-600 border border-blue-200 bg-blue-50 mb-2">
              👋 VIP Early Access
            </div>
            <h1 className="text-4xl sm:text-5xl font-black text-slate-900 leading-tight">
              Welcome to Atomic Rig,<br />
              future robot overlord! 🤖
            </h1>
            <p className="text-slate-500 text-lg max-w-lg mx-auto">
              The modular 3D avatar builder that lets you bolt, snap, and screw your way
              to the perfect character — then export it ready for your favorite platform in seconds.
            </p>
          </div>

          {/* Concepts */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <ConceptCard
              emoji="🔩"
              title="Bits"
              description="The tiniest building blocks of your robotic empire. A helmet here. A shoulder plate there. A jet pack, because why not."
            />
            <ConceptCard
              emoji="📦"
              title="Collections"
              description={'"Mech Hand" = 15 Bits across every finger bone, zero fuss. Pre-assembled packs you can drop onto any skeleton instantly.'}
            />
            <ConceptCard
              emoji="🎭"
              title="Avatars"
              description="Your full creation — skeleton plus every Bit you've bolted on — exported as a platform-ready GLB, straight to your game engine of choice."
            />
          </div>

          {/* Marketplace section */}
          <MarketplaceSection />

          {/* VIP offer card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm">
            <div className="text-center mb-6">
              <p className="text-3xl mb-3">🎉</p>
              <h2 className="text-2xl font-black text-slate-900 mb-2">You&apos;re on the list</h2>
              <p className="text-slate-500 max-w-md mx-auto">
                We&apos;ve reserved a <strong className="text-slate-800">30-day Pro trial</strong> and{' '}
                <strong className="text-slate-800">25 Image-to-3D credits</strong> just for you.
                No credit card. No catch. Just robots.
              </p>
            </div>

            {/* Pro badge row */}
            <div className="flex items-center justify-center gap-6 mb-8 flex-wrap">
              <OfferBadge emoji="⭐" label="30-day Pro trial" />
              <OfferBadge emoji="✨" label="25 AI credits" />
              <OfferBadge emoji="🚀" label="Platform-ready GLB export" />
            </div>

            <WelcomeClaim initialAlreadyClaimed={alreadyClaimed} />
          </div>

          {/* Fine print */}
          <p className="text-center text-slate-400 text-xs">
            Pro trial activates on claim. No automatic charge when it expires — you&apos;ll simply return to the free tier.
            Made with ♥ and too much WD-40.
          </p>
        </div>
      </main>
    </div>
  )
}

// ── Sub-components ────────────────────────────────────────────────────────────

function ConceptCard({
  emoji,
  title,
  description,
}: {
  emoji: string
  title: string
  description: string
}) {
  return (
    <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex flex-col gap-3">
      <span className="text-3xl">{emoji}</span>
      <h3 className="text-slate-800 font-bold text-base">{title}</h3>
      <p className="text-slate-500 text-sm leading-relaxed">{description}</p>
    </div>
  )
}

function OfferBadge({ emoji, label }: { emoji: string; label: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span>{emoji}</span>
      <span className="text-slate-600 font-medium">{label}</span>
    </div>
  )
}

function MarketplaceSection() {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm">
      <div className="text-center mb-6">
        <p className="text-3xl mb-3">🏪</p>
        <h2 className="text-2xl font-black text-slate-900 mb-2">Sell what you build</h2>
        <p className="text-slate-500 max-w-md mx-auto">
          List your Bits and Collections on the Atomic Rig Marketplace — no storefront to set up,
          no hosting to wrangle. Build it once, earn every time someone snaps it onto their rig.
        </p>
      </div>

      <div className="flex items-start justify-center gap-8 flex-wrap mb-6">
        <MarketplacePerk
          emoji="💸"
          heading="70% revenue share"
          detail="You keep 70% of every sale — paid out monthly. We take just 30% to keep the platform running."
        />
        <MarketplacePerk
          emoji="🌍"
          heading="Instant global reach"
          detail="Publish once — your work is immediately discoverable by every builder on the platform."
        />
        <MarketplacePerk
          emoji="🔓"
          heading="Non-exclusive"
          detail="Sell here and anywhere else you want. Your creations are always yours."
        />
      </div>

      <div className="text-center">
        <Link
          href="/marketplace"
          className="text-sm font-medium text-blue-600 hover:text-blue-700 transition-colors"
        >
          Browse the Marketplace →
        </Link>
      </div>
    </div>
  )
}

function MarketplacePerk({
  emoji,
  heading,
  detail,
}: {
  emoji: string
  heading: string
  detail: string
}) {
  return (
    <div className="flex flex-col items-center text-center gap-1 max-w-[160px]">
      <span className="text-2xl mb-1">{emoji}</span>
      <span className="text-slate-800 font-bold text-sm">{heading}</span>
      <span className="text-slate-500 text-xs leading-relaxed">{detail}</span>
    </div>
  )
}
