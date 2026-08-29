import type { Metadata } from 'next'
import Link from 'next/link'
import Image from 'next/image'
import HomeAuthButton from '@/app/_components/HomeAuthButton'
import { ThemeToggleButton } from '@/components/ui/ThemeToggleButton'

export const metadata: Metadata = {
  title: 'Atomic Rig — Modular 3D Avatar Builder',
  description:
    'Atomic Rig is a browser-based modular 3D avatar builder. Snap bits onto a live skeleton, tune materials, and export a production-ready GLB — free, no install required.',
}

export default function HomePage() {
  return (
    <div className="h-screen overflow-y-auto flex flex-col bg-gradient-to-br from-slate-50 to-blue-50">

      {/* ── Nav ──────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-sm border-b border-slate-200/60 flex items-center justify-between px-6 h-14">
        <span className="text-slate-800 font-bold text-base">Atomic Rig</span>
        <nav aria-label="Main navigation" className="flex items-center gap-4">
          <Link
            href="/marketplace"
            className="text-sm font-medium text-slate-600 hover:text-blue-600 transition-colors hidden sm:block"
          >
            Marketplace
          </Link>
          <Link
            href="/editor"
            className="text-sm font-bold bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 rounded-lg transition-colors"
          >
            Open Editor
          </Link>
          <HomeAuthButton />
          <ThemeToggleButton />
        </nav>
      </header>

      <main className="flex-1 flex flex-col">

        {/* ── Hero ─────────────────────────────────────────────────── */}
        <section className="flex flex-col items-center text-center px-4 pt-20 pb-16 sm:pt-28 sm:pb-20">
          <h1 className="text-5xl sm:text-7xl font-black text-slate-900 leading-[1.05] tracking-tight max-w-4xl mb-6">
            Build any avatar.<br />
            <span className="text-blue-600">Bit by bit.</span>
          </h1>

          <p className="text-slate-500 text-lg sm:text-xl max-w-2xl leading-relaxed mb-10">
            Snap 3D parts onto a live skeleton, tune materials, and export a
            production-ready GLB — all in your browser. Free to use.
          </p>

          <Link
            href="/editor"
            className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white font-bold text-base px-8 py-4 rounded-2xl transition-all shadow-lg shadow-blue-200"
          >
            Start Building — Free
            <svg className="w-4 h-4" aria-hidden="true" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
            </svg>
          </Link>

          <Link
            href="/marketplace"
            className="mt-4 text-sm text-slate-500 hover:text-blue-600 transition-colors"
          >
            Browse the Marketplace →
          </Link>
        </section>

        {/* ── Editor Screenshot ───────────────────────────────────── */}
        <section className="px-4 pb-16 max-w-5xl mx-auto w-full">
          <div className="relative bg-slate-900 rounded-2xl overflow-hidden shadow-2xl">
            <Image
              src="/editor-screenshot.webp"
              alt="Atomic Rig editor — 3D avatar viewport with bit library and transform controls"
              width={2048}
              height={1105}
              className="w-full h-auto opacity-90"
            />
            <AnnotationBadge label="Live preview" className="top-[20%] left-[40%]" />
            <AnnotationBadge label="Bit library" className="top-[4%] right-[12%]" />
            <AnnotationBadge label="Bone handles" className="top-[55%] left-[52%]" />
            <AnnotationBadge label="Take the tours!" className="top-[21%] left-[0%]" />
          </div>
          <p className="text-center text-slate-400 text-sm mt-4">
            What you see is what exports.
          </p>
        </section>

        {/* ── Core Concepts ────────────────────────────────────────── */}
        <section className="px-4 pb-20 max-w-5xl mx-auto w-full">
          <div className="text-center mb-10">
            <h2 className="text-3xl sm:text-4xl font-black text-slate-900 mb-3">How it works</h2>
            <p className="text-slate-500 max-w-xl mx-auto">
              Everything is modular. Every part connects to a bone. Every export is production-ready.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <ConceptCard
              emoji="🔩"
              color="blue"
              title="Bits"
              description="A bit is a single 3D mesh — a helmet, a shoulder pad, a jet pack. Every bit snaps to a bone on any Mixamo-compatible skeleton. Mix bits from any source, stack them freely."
            />
            <ConceptCard
              emoji="📦"
              color="indigo"
              title="Collections"
              description='Pre-assembled sets of bits — like &quot;Cyberpunk Hand&quot; covering every finger bone. Drop a collection onto any skeleton instantly. Collections are the fastest way to assemble a full rig.'
            />
            <ConceptCard
              emoji="🎭"
              color="violet"
              title="Avatars"
              description="Your full creation. Skeleton plus every bit you've bolted on, exported as a GLB, straight from the browser. No game engine required to build."
            />
          </div>
        </section>

        {/* ── Why Atomic Rig ───────────────────────────────────────── */}
        <section className="bg-white border-y border-slate-100 py-20 px-4">
          <div className="max-w-5xl mx-auto">
            <div className="text-center mb-12">
              <h2 className="text-3xl sm:text-4xl font-black text-slate-900 mb-3">
                Why Atomic Rig
              </h2>
              <p className="text-slate-500 max-w-xl mx-auto">
                Built for the people who ship.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="bg-slate-50 rounded-2xl border border-slate-200 p-8">
                <h3 className="font-black text-slate-900 text-lg mb-5">For avatar creators</h3>
                <ul className="space-y-4">
                  <AudienceBullet text="Export GLBs that work in VRChat, Unity, and Unreal out of the box" />
                  <AudienceBullet text="Mixamo-compatible skeleton — drop it into any project" />
                  <AudienceBullet text="Materials baked into the export — no post-processing needed" />
                </ul>
              </div>
              <div className="bg-slate-50 rounded-2xl border border-slate-200 p-8">
                <h3 className="font-black text-slate-900 text-lg mb-5">For artists &amp; devs</h3>
                <ul className="space-y-4">
                  <AudienceBullet text="Full transform controls: move, rotate, scale per-bit with precision handles" />
                  <AudienceBullet text="Per-material PBR editor — color, metalness, roughness, transparency" />
                  <AudienceBullet text="Non-destructive workflow — nothing is permanent until you export" />
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ── Marketplace ──────────────────────────────────────────── */}
        <section className="px-4 py-20 max-w-5xl mx-auto w-full">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 sm:p-12">
            <div className="text-center mb-10">
              <p className="text-3xl mb-4">🏪</p>
              <h2 className="text-3xl sm:text-4xl font-black text-slate-900 mb-3">Sell what you build</h2>
              <p className="text-slate-500 max-w-2xl mx-auto text-lg">
                List your bits and collections on the Atomic Rig Marketplace. No storefront to
                set up, no hosting to wrangle. Build it once, earn every time someone snaps it
                onto their rig.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              <MarketplacePerk
                emoji="💸"
                heading="70% revenue share"
                detail="You keep 70% of every sale, paid out monthly. We take 30% to keep the platform running."
              />
              <MarketplacePerk
                emoji="🌍"
                heading="Instant global reach"
                detail="Publish once — your work is immediately discoverable by every builder on the platform."
              />
              <MarketplacePerk
                emoji="🔓"
                heading="Non-exclusive"
                detail="Sell here and anywhere else you want. Your creations are always yours to control."
              />
            </div>
          </div>
        </section>

        {/* ── Open CTA ─────────────────────────────────────────────── */}
        <section className="bg-white border-t border-slate-100 px-4 py-20">
          <div className="max-w-xl mx-auto text-center">
            <h2 className="text-3xl sm:text-4xl font-black text-slate-900 mb-4">
              Ready to build?
            </h2>
            <p className="text-slate-500 text-lg max-w-md mx-auto mb-10">
              The editor is free and open — no account needed to start. Sign in
              to save your work and publish to the marketplace.
            </p>
            <Link
              href="/editor"
              className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white font-bold text-base px-8 py-4 rounded-2xl transition-all shadow-lg shadow-blue-200"
            >
              Open Editor
              <svg className="w-4 h-4" aria-hidden="true" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
              </svg>
            </Link>
            <div className="mt-6">
              <Link
                href="/sign-in"
                className="text-slate-400 text-sm hover:text-blue-600 transition-colors"
              >
                Sign in to save your work →
              </Link>
            </div>
          </div>
        </section>

      </main>

      <footer className="py-8 text-center text-sm text-slate-400 border-t border-slate-100 bg-white">
        © 2026 Atomic Rig. All rights reserved.
      </footer>
    </div>
  )
}

// ── Sub-components ────────────────────────────────────────────────────────────

const CONCEPT_COLORS = {
  blue:   { bg: 'bg-blue-50',   border: 'border-blue-100',   emoji: 'bg-blue-100',   title: 'text-blue-900' },
  indigo: { bg: 'bg-indigo-50', border: 'border-indigo-100', emoji: 'bg-indigo-100', title: 'text-indigo-900' },
  violet: { bg: 'bg-violet-50', border: 'border-violet-100', emoji: 'bg-violet-100', title: 'text-violet-900' },
} as const

function ConceptCard({
  emoji,
  color,
  title,
  description,
}: {
  emoji: string
  color: keyof typeof CONCEPT_COLORS
  title: string
  description: string
}) {
  const c = CONCEPT_COLORS[color]
  return (
    <div className={`${c.bg} ${c.border} border rounded-2xl p-6 flex flex-col gap-3`}>
      <span className={`w-12 h-12 rounded-xl ${c.emoji} flex items-center justify-center text-2xl`}>
        {emoji}
      </span>
      <h3 className={`font-black text-lg ${c.title}`}>{title}</h3>
      <p className="text-slate-500 text-sm leading-relaxed">{description}</p>
    </div>
  )
}

interface AudienceBulletProps {
  text: string
}

function AudienceBullet({ text }: AudienceBulletProps) {
  return (
    <li className="flex gap-3 text-sm text-slate-600 leading-relaxed">
      <span className="text-blue-500 font-bold mt-0.5 shrink-0">→</span>
      {text}
    </li>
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
    <div className="flex flex-col items-center text-center gap-2">
      <span className="text-2xl mb-1">{emoji}</span>
      <span className="text-slate-800 font-bold text-sm">{heading}</span>
      <span className="text-slate-500 text-sm leading-relaxed">{detail}</span>
    </div>
  )
}

interface AnnotationBadgeProps {
  label: string
  className: string
}

function AnnotationBadge({ label, className }: AnnotationBadgeProps) {
  return (
    <div aria-hidden="true" className={`absolute ${className} bg-blue-600 text-white text-xs font-bold px-3 py-1.5 rounded-full shadow-lg shadow-blue-900/40 ring-2 ring-white/20 pointer-events-none`}>
      {label}
    </div>
  )
}
