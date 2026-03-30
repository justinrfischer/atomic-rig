'use client'

import { SignInButton, SignUpButton, SignedIn, SignedOut, UserButton } from '@clerk/nextjs'

export default function HomeAuthButton() {
  return (
    <div className="flex items-center gap-2">
      <SignedOut>
        <div className="flex items-center gap-2 bg-white rounded-full px-2 py-0.5 ring-1 ring-slate-200">
          <SignInButton mode="modal">
            <button className="px-3 py-1 text-slate-600 hover:text-blue-600 font-medium text-sm transition-colors">
              Sign In
            </button>
          </SignInButton>
          <SignUpButton mode="modal">
            <button className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-full transition-colors">
              Sign Up
            </button>
          </SignUpButton>
        </div>
      </SignedOut>
      <SignedIn>
        <UserButton appearance={{ elements: { avatarBox: 'w-8 h-8' } }} />
      </SignedIn>
    </div>
  )
}
