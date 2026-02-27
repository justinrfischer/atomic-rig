'use client'

import { useEffect } from 'react'
import * as Sentry from '@sentry/nextjs'

export default function SentryTestPage() {
  const throwError = () => {
    throw new Error('Client-side test error from button click')
  }

  const captureMessage = () => {
    Sentry.captureMessage('Test message from Atomic Rig', 'info')
    alert('Message sent to Sentry - check your dashboard')
  }

  const captureException = () => {
    try {
      throw new Error('Manual exception capture test')
    } catch (error) {
      Sentry.captureException(error)
      alert('Exception captured and sent to Sentry - check your dashboard')
    }
  }

  useEffect(() => {
    console.log('Sentry DSN:', process.env.NEXT_PUBLIC_SENTRY_DSN)
    console.log('Sentry initialized:', !!Sentry)
  }, [])

  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center p-8">
      <div className="bg-white rounded-lg shadow-lg p-8 max-w-md">
        <h1 className="text-2xl font-bold mb-4">Sentry Error Testing</h1>
        <p className="text-gray-600 mb-6">
          Click the buttons below to test different Sentry error reporting methods.
          Check your browser console and Sentry dashboard.
        </p>
        
        <div className="space-y-4">
          <button
            onClick={captureMessage}
            className="w-full bg-blue-500 hover:bg-blue-600 text-white font-semibold py-3 px-4 rounded"
          >
            Test 1: Send Info Message
          </button>

          <button
            onClick={captureException}
            className="w-full bg-yellow-500 hover:bg-yellow-600 text-white font-semibold py-3 px-4 rounded"
          >
            Test 2: Capture Exception
          </button>

          <button
            onClick={throwError}
            className="w-full bg-red-500 hover:bg-red-600 text-white font-semibold py-3 px-4 rounded"
          >
            Test 3: Throw Unhandled Error
          </button>
        </div>

        <div className="mt-6 p-4 bg-gray-50 rounded text-sm">
          <p className="font-semibold">Expected behavior:</p>
          <ul className="list-disc list-inside mt-2 text-gray-600">
            <li>Test 1 & 2 show alerts and send to Sentry</li>
            <li>Test 3 crashes the page (Sentry catches it)</li>
            <li>Check Sentry dashboard after each test</li>
          </ul>
        </div>
      </div>
    </div>
  )
}
