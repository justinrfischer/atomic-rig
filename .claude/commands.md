# Dev Commands Reference

> All commands run from `RoboMill-app/` unless noted.

## Development

```bash
npm run dev          # Start Next.js dev server on http://localhost:3000
npm run build        # Production build (runs tsc + next build)
npm run start        # Serve production build locally
npm run lint         # ESLint check
npx tsc --noEmit     # TypeScript type-check without emitting files
```

## Testing

```bash
# Unit tests (Vitest)
npx vitest run                          # Run all unit tests once
npx vitest                              # Watch mode
npx vitest run --reporter=verbose       # Verbose output

# E2E tests (Playwright)
npx playwright test                     # Run all E2E tests
npx playwright test tests/auth-ui.spec.ts    # Single spec file
npx playwright test --reporter=line     # Compact output
npx playwright show-report              # Open HTML report in browser
npx playwright codegen http://localhost:3000  # Interactive test recorder
```

## Database (Supabase)

```bash
# Migrations are plain SQL files — run them in Supabase SQL editor or via CLI
# Key migration files in RoboMill-app/:
#   supabase_schema.sql                 — base schema
#   supabase_marketplace_migration.sql  — marketplace tables (NOT YET run against prod)
#   supabase_bit_collections_migration.sql
#   supabase_image_to_3d_migration.sql
#   supabase_marketplace_columns.sql
#   supabase_marketplace_extras.sql
#   supabase_storage_setup.sql

npx supabase db push    # If using Supabase CLI with linked project
```

## Security Audits

```bash
npm audit                   # Check for CVE vulnerabilities
npm audit fix               # Auto-fix safe updates
npm audit --json            # JSON output for scripting
```

## Dependency Management

```bash
npm install                 # Install all deps
npm install <pkg>           # Add a dependency
npm install -D <pkg>        # Add a dev dependency
npm outdated                # Check for outdated packages
```

## Stripe (local webhook testing)

```bash
# In a separate terminal (stripe CLI must be installed)
stripe listen --forward-to localhost:3000/api/stripe/webhook
stripe trigger payment_intent.succeeded   # Test webhook events
```

## Environment Variables

Required env vars (set in `.env.local` for local dev, Vercel dashboard for prod):

| Variable | Where Used |
|----------|------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase client (public) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon client (public) |
| `SUPABASE_SERVICE_ROLE_KEY` | Admin client — server-side ONLY |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk frontend (public) |
| `CLERK_SECRET_KEY` | Clerk server-side — server-side ONLY |
| `STRIPE_SECRET_KEY` | Stripe API — server-side ONLY |
| `STRIPE_WEBHOOK_SECRET` | Webhook verification — server-side ONLY |
| `MODAL_API_KEY` | Modal GPU inference — server-side ONLY |
| `UPSTASH_REDIS_REST_URL` | Rate limiting (public OK) |
| `UPSTASH_REDIS_REST_TOKEN` | Rate limiting — server-side ONLY |
| `SENTRY_DSN` | Error monitoring |
| `NEXT_PUBLIC_APP_URL` | Base URL (e.g. https://robomillapp.com) |

> **Rule:** Variables prefixed `NEXT_PUBLIC_` are exposed to the browser. Never put secrets there.

## Deployment

```bash
# Deploys automatically via Vercel on push to main.
# Manual deploy:
npx vercel --prod

# Vercel preview deploy (from any branch):
npx vercel
```

## Useful One-Liners

```bash
# Find all unprotected API routes (POST/PUT/DELETE without auth())
grep -rL "auth()" app/api/**/route.ts

# Check TypeScript errors (fast)
npx tsc --noEmit 2>&1 | grep "error TS" | head -20

# Find usage of admin Supabase client without user filter
grep -rn "getSupabaseAdmin" app/api/ | grep -v "userId"
```
