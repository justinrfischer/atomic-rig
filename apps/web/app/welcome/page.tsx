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
    <div
      className="min-h-screen flex flex-col"
      style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 60%, #0f172a 100%)' }}
    >
      {/* Glow blob */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div
          className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full blur-[120px] opacity-30"
          style={{ width: '60vw', height: '60vh', background: 'radial-gradient(circle, #3b82f6, #6366f1)' }}
        />
      </div>

      {/* Nav bar */}
      <header className="relative z-10 flex items-center justify-between px-6 py-4 border-b border-white/10">
        <span className="text-white font-bold text-lg">Atomic Rig</span>
        <Link
          href="/"
          className="text-slate-400 hover:text-white text-sm transition-colors"
        >
          ← Back to Editor
        </Link>
      </header>

      {/* Main content */}
      <main className="relative z-10 flex-1 flex flex-col items-center px-4 py-16 sm:py-24">
        <div className="max-w-2xl w-full space-y-12">

          {/* Hero */}
          <div className="text-center space-y-4">
            <div
              className="inline-block px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-widest text-blue-300 border border-blue-500/40 mb-2"
              style={{ background: 'rgba(59,130,246,0.15)' }}
            >
              👋 VIP Early Access
            </div>
            <h1 className="text-4xl sm:text-5xl font-black text-white leading-tight">
              Welcome to Atomic Rig,<br />
              future robot overlord! 🤖
            </h1>
            <p className="text-slate-400 text-lg max-w-lg mx-auto">
              The modular 3D avatar builder that lets you bolt, snap, and screw your way
              to the perfect character — then export it VRChat-ready in seconds.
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
              description="Your full creation — skeleton plus every Bit you've bolted on — exported as a VRChat-ready GLB straight to Unity."
            />
          </div>

          {/* VIP offer card */}
          <div
            className="rounded-3xl p-8 border border-blue-500/30"
            style={{ background: 'rgba(59,130,246,0.1)', backdropFilter: 'blur(20px)' }}
          >
            <div className="text-center mb-6">
              <p className="text-3xl mb-3">🎉</p>
              <h2 className="text-2xl font-black text-white mb-2">You&apos;re on the list</h2>
              <p className="text-slate-400 max-w-md mx-auto">
                We&apos;ve reserved a <strong className="text-white">30-day Pro trial</strong> and{' '}
                <strong className="text-white">25 Image-to-3D credits</strong> just for you.
                No credit card. No catch. Just robots.
              </p>
            </div>

            {/* Pro badge row */}
            <div className="flex items-center justify-center gap-6 mb-8 flex-wrap">
              <OfferBadge emoji="⭐" label="30-day Pro trial" />
              <OfferBadge emoji="✨" label="25 AI credits" />
              <OfferBadge emoji="🚀" label="VRChat GLB export" />
            </div>

            <WelcomeClaim initialAlreadyClaimed={alreadyClaimed} />
          </div>

          {/* Fine print */}
          <p className="text-center text-slate-600 text-xs">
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
    <div
      className="rounded-2xl p-5 border border-white/10 flex flex-col gap-3"
      style={{ background: 'rgba(255,255,255,0.04)' }}
    >
      <span className="text-3xl">{emoji}</span>
      <h3 className="text-white font-bold text-base">{title}</h3>
      <p className="text-slate-400 text-sm leading-relaxed">{description}</p>
    </div>
  )
}

function OfferBadge({ emoji, label }: { emoji: string; label: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span>{emoji}</span>
      <span className="text-slate-300 font-medium">{label}</span>
    </div>
  )
}
