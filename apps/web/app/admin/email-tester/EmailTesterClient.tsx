'use client'

import { useState, useEffect } from 'react'

// ---------------------------------------------------------------------------
// Template definitions

type FieldDef = { key: string; label: string; placeholder: string; multiline?: boolean }

const TEMPLATES: { id: string; label: string; fields: FieldDef[] }[] = [
  {
    id: 'welcome',
    label: 'Welcome (new user)',
    fields: [{ key: 'name', label: 'Name', placeholder: 'Jane Doe' }],
  },
  {
    id: 'betaWaitlist',
    label: 'Beta Waitlist Confirmation',
    fields: [{ key: 'name', label: 'Name', placeholder: 'Jane Doe' }],
  },
  {
    id: 'betaApproved',
    label: 'Beta Approved',
    fields: [{ key: 'name', label: 'Name', placeholder: 'Jane Doe' }],
  },
  {
    id: 'betaDenied',
    label: 'Beta Denied',
    fields: [{ key: 'name', label: 'Name', placeholder: 'Jane Doe' }],
  },
  {
    id: 'listingApproved',
    label: 'Listing Approved',
    fields: [
      { key: 'creatorName', label: 'Creator Name', placeholder: 'Jane Doe' },
      { key: 'listingTitle', label: 'Listing Title', placeholder: 'Mech Arm v2' },
      { key: 'listingId', label: 'Listing ID', placeholder: 'abc123' },
    ],
  },
  {
    id: 'listingRejected',
    label: 'Listing Rejected',
    fields: [
      { key: 'creatorName', label: 'Creator Name', placeholder: 'Jane Doe' },
      { key: 'listingTitle', label: 'Listing Title', placeholder: 'Mech Arm v2' },
      { key: 'listingId', label: 'Listing ID', placeholder: 'abc123' },
      {
        key: 'rejectionReason',
        label: 'Rejection Reason',
        placeholder: 'Images must be at least 1024×1024 pixels and show the bit on a neutral background.',
        multiline: true,
      },
    ],
  },
  {
    id: 'listingSubmitted',
    label: 'Listing Submitted (pending review)',
    fields: [
      { key: 'creatorName', label: 'Creator Name', placeholder: 'Jane Doe' },
      { key: 'listingTitle', label: 'Listing Title', placeholder: 'Mech Arm v2' },
      { key: 'listingId', label: 'Listing ID', placeholder: 'abc123' },
    ],
  },
  {
    id: 'purchaseBuyer',
    label: 'Purchase — Buyer Receipt',
    fields: [
      { key: 'buyerName', label: 'Buyer Name', placeholder: 'Jane Doe' },
      { key: 'listingTitle', label: 'Listing Title', placeholder: 'Mech Arm v2' },
      { key: 'listingId', label: 'Listing ID', placeholder: 'abc123' },
      { key: 'priceUsd', label: 'Price (USD)', placeholder: '4.99' },
    ],
  },
  {
    id: 'purchaseCreator',
    label: 'Purchase — Creator Sale',
    fields: [
      { key: 'creatorName', label: 'Creator Name', placeholder: 'Jane Doe' },
      { key: 'listingTitle', label: 'Listing Title', placeholder: 'Mech Arm v2' },
      { key: 'priceUsd', label: 'Price (USD)', placeholder: '4.99' },
      { key: 'payoutUsd', label: 'Payout (USD)', placeholder: '3.49' },
    ],
  },
  {
    id: 'betaMigration',
    label: 'Beta Migration (re-signup outreach)',
    fields: [{ key: 'name', label: 'Name', placeholder: 'Jane Doe' }],
  },
]

const DEFAULTS: Record<string, Record<string, string>> = {
  welcome: { name: 'Test User' },
  betaWaitlist: { name: 'Test User' },
  betaApproved: { name: 'Test User' },
  betaDenied: { name: 'Test User' },
  listingApproved: { creatorName: 'Test Creator', listingTitle: 'Mech Arm v2', listingId: 'test-listing-id' },
  listingRejected: {
    creatorName: 'Test Creator',
    listingTitle: 'Mech Arm v2',
    listingId: 'test-listing-id',
    rejectionReason:
      'Images must be at least 1024×1024 pixels and show the bit on a neutral background.',
  },
  listingSubmitted: { creatorName: 'Test Creator', listingTitle: 'Mech Arm v2', listingId: 'test-listing-id' },
  purchaseBuyer: { buyerName: 'Test Buyer', listingTitle: 'Mech Arm v2', listingId: 'test-listing-id', priceUsd: '4.99' },
  purchaseCreator: { creatorName: 'Test Creator', listingTitle: 'Mech Arm v2', priceUsd: '4.99', payoutUsd: '3.49' },
  betaMigration: { name: 'Test User' },
}

// ---------------------------------------------------------------------------

type SendResult =
  | { ok: true; sentTo: string; subject: string; messageId: string }
  | { ok: false; error: string }

export default function EmailTesterClient({ adminEmail }: { adminEmail: string }) {
  const [templateId, setTemplateId] = useState(TEMPLATES[0].id)
  const [fieldValues, setFieldValues] = useState<Record<string, string>>(DEFAULTS[TEMPLATES[0].id])
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<SendResult | null>(null)

  const template = TEMPLATES.find((t) => t.id === templateId)!

  // Reset fields when template changes
  useEffect(() => {
    setFieldValues(DEFAULTS[templateId] ?? {})
    setResult(null)
  }, [templateId])

  async function handleSend() {
    setSending(true)
    setResult(null)
    try {
      const res = await fetch('/api/admin/email-tester', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ template: templateId, data: fieldValues }),
      })
      const json = await res.json()
      if (!res.ok) {
        setResult({ ok: false, error: json.error ?? 'Unknown error' })
      } else {
        setResult({ ok: true, sentTo: json.sentTo, subject: json.subject, messageId: json.messageId })
      }
    } catch (err) {
      setResult({ ok: false, error: 'Network error — check the console' })
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Template selector */}
      <div className="bg-white rounded-2xl border border-slate-200 p-7 space-y-4">
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-2">Template</label>
          <select
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        {/* Dynamic fields */}
        {template.fields.map((field) => (
          <div key={field.key}>
            <label className="block text-sm font-semibold text-slate-700 mb-2">
              {field.label}
            </label>
            {field.multiline ? (
              <textarea
                rows={3}
                value={fieldValues[field.key] ?? ''}
                onChange={(e) =>
                  setFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                }
                placeholder={field.placeholder}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            ) : (
              <input
                type="text"
                value={fieldValues[field.key] ?? ''}
                onChange={(e) =>
                  setFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                }
                placeholder={field.placeholder}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            )}
          </div>
        ))}
      </div>

      {/* Send button */}
      <div className="bg-white rounded-2xl border border-slate-200 p-7 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-slate-700">Send to</p>
          <p className="text-sm text-slate-500 mt-0.5">{adminEmail || 'No email on file'}</p>
        </div>
        <button
          onClick={handleSend}
          disabled={sending || !adminEmail}
          className="flex-shrink-0 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm px-6 py-2.5 rounded-xl transition-colors"
        >
          {sending ? 'Sending…' : 'Send test email'}
        </button>
      </div>

      {/* Result */}
      {result && (
        <div
          className={`rounded-2xl border p-5 text-sm ${
            result.ok
              ? 'bg-green-50 border-green-200 text-green-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {result.ok ? (
            <div className="space-y-1">
              <p className="font-semibold">Sent successfully</p>
              <p className="text-green-700">
                To: <span className="font-mono">{result.sentTo}</span>
              </p>
              <p className="text-green-700">
                Subject: <span className="font-mono">{result.subject}</span>
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              <p className="font-semibold">Send failed</p>
              <p className="font-mono text-red-700">{result.error}</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
