# Known Issues & Workarounds

## Resolved Issues
- ✅ **Transform Persistence Bug (Feb 4)** - Fixed by removing reactive second useEffect
  - Root cause: useEffect with [instance.transform] dependency ran after state loads
  - Solution: Imperative event-based updates with custom DOM events
  
- ✅ **Undo/Redo Not Recording (Feb 4)** - Fixed by adding isSelected to dependencies
  - Root cause: TransformControls useEffect wasn't running when bit selected
  - Solution: Added `isSelected` to dependency array
  
- ✅ **NumberInput Truncation (Feb 4)** - Fixed with local state pattern
  - Root cause: Direct controlled input from Zustand store
  - Solution: Local state with onBlur for batch updates

## Active Issues

### Security audit (2026-08-29) — deferred items

- **`@anthropic-ai/sdk` moderate advisory (GHSA-p7fg-763f-g4gf)** — "Insecure Default
  File Permissions in Local Filesystem Memory Tool." Fixed only by a semver-major bump
  (0.90.x → 0.122.0) via `npm audit fix --force`, which was intentionally not run
  (see security-audit policy: no `--force`, no unreviewed breaking changes). Severity:
  low real-world exposure here — `lib/ai/assistantProvider.ts` and
  `lib/ai/critiqueProvider.ts` are the only callers, and neither uses the SDK's
  filesystem-backed memory tool that the advisory concerns. Deferred; revisit as a
  scheduled, tested major-version bump rather than part of this audit.

- **`beta_signups` POST spam/abuse surface** — `POST /api/beta-signups`
  (`app/api/beta-signups/route.ts`) is an intentionally unauthenticated public endpoint
  (anyone can join the waitlist) that inserts a row and fires a confirmation email via
  `sendEmail`. It previously relied only on the global Upstash `general` rate-limit
  bucket (30 req/min per IP, shared with all uncategorized `/api/*` traffic), which was
  loose enough to allow meaningful email-sending abuse (cost + deliverability
  reputation risk) from a single IP. Fixed as part of this audit: added a dedicated
  `beta` Ratelimit bucket (3 requests/hour per IP) in `middleware.ts`, matching the
  existing `share` bucket pattern. Basic input validation (name required, email regex)
  was already present. Not fixed: no CAPTCHA/bot-detection — considered unnecessary at
  current traffic; revisit if abuse is observed post-launch.

## Performance Considerations
- TransformControls event listeners attach only when isSelected
- queueMicrotask used to batch React updates with DOM events
- Splat cache cleared on unmount to prevent memory leaks

## Browser Compatibility
- Tested on: Chrome, Safari
- Known issues: None
- LocalStorage used for splat settings persistence

## Deployment Notes
- Vercel: Next.js 16.1.6 with Turbopack
- Sentry integration active for error tracking
- Build warnings (non-breaking): Sentry deprecation warnings
