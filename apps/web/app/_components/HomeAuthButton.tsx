'use client'

import { SignedIn, SignedOut, UserButton } from '@clerk/nextjs'
import Link from 'next/link'

export default function HomeAuthButton() {
  return (
    <div className="flex items-center gap-2">
      <SignedOut>
        <div className="flex items-center gap-2 bg-white rounded-full px-2 py-0.5 ring-1 ring-slate-200">
          <Link href="/sign-in" className="px-3 py-1 text-slate-600 hover:text-blue-600 font-medium text-sm transition-colors">
            Sign In
          </Link>
          <Link href="/sign-up" className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-full transition-colors">
            Sign Up
          </Link>
        </div>
      </SignedOut>
      <SignedIn>
        <UserButton appearance={{ elements: { avatarBox: 'w-8 h-8' } }} />
      </SignedIn>
    </div>
  )
}
