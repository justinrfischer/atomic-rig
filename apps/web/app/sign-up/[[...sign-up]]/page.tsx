import { SignUp } from '@clerk/nextjs'
import { auth } from '@clerk/nextjs/server'
import { redirect } from 'next/navigation'

export const metadata = {
  title: 'Create your account — Atomic Rig',
  robots: { index: false },
}

export default async function SignUpPage() {
  const { userId } = await auth()
  if (userId) redirect('/editor')

  return (
    <div
      className="min-h-screen flex bg-white"
      style={{ fontFamily: 'var(--font-jakarta), "Plus Jakarta Sans", sans-serif' }}
    >
      {/* ── Left brand panel (md+) ── */}
      <div
        className="hidden md:flex md:w-[420px] lg:w-[460px] flex-shrink-0 flex-col justify-between p-10"
        style={{ background: 'linear-gradient(160deg, #0f2d6e 0%, #1d4ed8 60%, #2563eb 100%)' }}
      >
        <div>
          <div className="text-white font-black text-2xl tracking-tight mb-1">Atomic Rig</div>
          <div className="text-blue-200 text-sm mb-10">Modular 3D avatar builder</div>

          <div className="space-y-6">
            <div className="flex gap-3">
              <span className="text-xl mt-0.5">🔩</span>
              <div>
                <div className="text-white font-semibold text-sm">Snap bits to any bone</div>
                <div className="text-blue-200 text-xs mt-0.5">
                  Mix and match from any source, stack freely
                </div>
              </div>
            </div>
            <div className="flex gap-3">
              <span className="text-xl mt-0.5">✨</span>
              <div>
                <div className="text-white font-semibold text-sm">AI part generation</div>
                <div className="text-blue-200 text-xs mt-0.5">
                  Upload a photo, get a 3D bit in seconds
                </div>
              </div>
            </div>
            <div className="flex gap-3">
              <span className="text-xl mt-0.5">📦</span>
              <div>
                <div className="text-white font-semibold text-sm">Export production-ready GLBs</div>
                <div className="text-blue-200 text-xs mt-0.5">
                  Direct to your game engine, no installs
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white/10 border border-white/20 rounded-2xl p-4">
          <div className="text-white font-bold text-sm">✅ You&apos;re approved</div>
          <div className="text-blue-100 text-xs mt-1">
            Create your account below to activate beta access — no codes, no extra steps.
          </div>
        </div>
      </div>

      {/* ── Right form panel ── */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12">
        {/* Mobile logo */}
        <div className="md:hidden mb-8 text-center">
          <div className="text-slate-900 font-black text-2xl tracking-tight">Atomic Rig</div>
          <div className="text-slate-500 text-sm mt-1">Modular 3D avatar builder</div>
        </div>

        <SignUp
          fallbackRedirectUrl="/editor"
          signInUrl="/"
          appearance={{
            variables: {
              colorPrimary: '#2563eb',
              fontFamily: 'var(--font-jakarta), "Plus Jakarta Sans", sans-serif',
              borderRadius: '0.625rem',
            },
            elements: {
              rootBox: 'w-full max-w-sm',
              card: 'shadow-none p-0 bg-transparent',
              headerTitle: 'font-black text-slate-900',
              headerSubtitle: 'text-slate-500',
              formButtonPrimary:
                'bg-blue-600 hover:bg-blue-700 text-sm font-semibold shadow-none',
              formFieldInput:
                'border-slate-200 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 bg-slate-50',
              footerActionLink: 'text-blue-600 hover:text-blue-700 font-semibold',
              dividerLine: 'bg-slate-100',
              dividerText: 'text-slate-400 text-xs',
              socialButtonsBlockButton:
                'border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium',
            },
          }}
        />
      </div>
    </div>
  )
}
