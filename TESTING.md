# Atomic Rig — Testing

## Git Hooks

A `pre-push` hook runs all unit tests before every `git push`. The push is aborted if any test fails.

The hook script lives in `.githooks/pre-push` (tracked in git). Each new clone needs one-time setup:

```bash
git config core.hooksPath .githooks
```

To bypass in an emergency:

```bash
git push --no-verify
```

---

## How to Run

```bash
cd RoboMill-app

# Unit tests (fast, ~10s, no server needed)
npm run test:unit          # run once
npm run test:unit:watch    # watch mode during development

# E2E tests (slow, ~2-5 min, requires running server)
npm run dev                # in one terminal
npm run test:ui            # in another — opens Playwright UI (best for debugging)
npm run test               # headless
npm run test:headed        # headed (see the browser)

# Specific E2E suite
npm run test:marketplace
npx playwright test tests/avatar-save-load-comprehensive.spec.ts
```

**Prerequisite for E2E:** `.env.local` must have `CLERK_SECRET_KEY` — auth setup reads it to create a test session.

---

## CI Status

| Workflow | Trigger | What runs | Status |
|----------|---------|-----------|--------|
| `unit-tests.yml` | Every push | Vitest unit tests | No env secrets needed |
| `playwright.yml` | Every push | Playwright E2E | ⚠️ Requires secrets — see note below |

**⚠️ Playwright CI limitation:** The E2E workflow (`playwright.yml`) needs `CLERK_SECRET_KEY` and Supabase credentials to run `auth.setup.ts`. These are not configured as GitHub Actions secrets yet, so E2E tests will fail in CI on the auth step. Unit tests run cleanly.

**To fix E2E in CI:** Add these as repository secrets in GitHub Settings → Secrets:
- `CLERK_SECRET_KEY`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

---

## Unit Test Coverage

**Framework:** Vitest + Testing Library · Files in `tests/unit/`

| Test File | What It Covers | Feature Area |
|-----------|---------------|--------------|
| `avatarStoreBatchTransform.test.ts` | Batch transform updates in Zustand store | Avatar editor |
| `bitCollectionSchema.test.ts` | Schema validation for collection data | Bit collections |
| `bitCollectionsIntegration.test.ts` | Collection save/load round-trips | Bit collections |
| `bitCollectionsSaveLoad.test.ts` | Serialization edge cases | Bit collections |
| `catalogLoading.test.ts` | Bit catalog loading, cache merge, `hydrateStore` missing-bit warnings, `/api/bits/catalog` signed URLs, `/api/user-bits` + `/api/avatars` for free/beta/pro users | Avatar editor · Catalog |
| `marketplaceValidator.test.ts` | Listing validation logic | Marketplace |
| `mirrorUtils.test.ts` | Mirror/flip transform math | Avatar editor |
| `NavMenu.test.tsx` | Navigation menu rendering | UI |
| `proceduralTextures.test.ts` | Procedural texture generation | Materials |
| `seedStarterContent.test.ts` | Starter avatar/collection seeding idempotency | Onboarding |
| `textureAtlas.test.ts` | Texture atlas packing | GLB export |

**Known gaps (no unit tests):**
- History manager (`historyManager.ts`) — undo/redo logic
- GLB export pipeline (`glbExport.ts`, `meshCombiner.ts`, `meshDecimator.ts`)
- Credit deduction logic (covered by Supabase RPC, hard to unit test)
- Auth helpers (`apiAuth.ts`, `adminAuth.ts`)

---

## E2E Test Coverage

**Framework:** Playwright · Files in `tests/` · Auth via Clerk test user

### Auth
| File | Covers |
|------|--------|
| `auth.setup.ts` | Creates authenticated session (runs once before auth-required tests) |
| `auth-ui.spec.ts` | Sign-in / sign-out UI flows |

### Avatar Editor
| File | Covers |
|------|--------|
| `avatar-save-load-comprehensive.spec.ts` | Full save → reload → verify cycle |
| `avatar-save-load-transforms.spec.ts` | Transform persistence through save/load |
| `avatar-url-loading.spec.ts` | Loading avatars via share URL |
| `bit-placement-auto-position.spec.ts` | Auto-positioning when placing bits |
| `bit-parenting.spec.ts` | Reparenting bits to different bones |
| `bit-multi-select.spec.ts` | Multi-select and batch operations |
| `transform-via-ui.spec.ts` | Transform inputs in properties panel |
| `simple-transform-test.spec.ts` | Basic transform round-trip |
| `debug-transform-save.spec.ts` | Debug: transform save edge cases |

### Materials
| File | Covers |
|------|--------|
| `material-assignment.spec.ts` | Assigning materials to bits |

### Bit Collections
| File | Covers |
|------|--------|
| `bit-collections-e2e.spec.ts` | Full collection create/load/delete flow |
| `bit-collections-api.spec.ts` | Collection API endpoints directly |

### Custom Bits
| File | Covers |
|------|--------|
| `custom-bit-upload.spec.ts` | Upload custom GLB bit |
| `custom-bit-diagnostics.spec.ts` | Validate uploaded bits |

### Marketplace
| File | Covers |
|------|--------|
| `marketplace-api.spec.ts` | Marketplace API endpoints (browse, list, create) |

### Image-to-3D
| File | Covers |
|------|--------|
| `image-to-3d-api.spec.ts` | Generation API (submit job, poll status) |

### Export
| File | Covers |
|------|--------|
| `export-quality-debug.spec.ts` | Export quality — requires auth (runs in `chromium-auth` project) |

### 3D Viewport
| File | Covers |
|------|--------|
| `viewport-initialization.spec.ts` | Three.js canvas mounts correctly |
| `viewport-error-handling.spec.ts` | WebGL error states |
| `viewport-size.spec.ts` | Viewport responsive sizing |
| `splat-environment.spec.ts` | Gaussian splat background loads |

### Debug / Diagnostic (not part of normal CI)
| File | Notes |
|------|-------|
| `debug-super-robo.spec.ts` | One-off debug scenario |
| `bisect-nav-click.spec.ts` | Navigation click bisect (requires auth) |
| `diag-nav-trigger.spec.ts` | Diagnostic — nav trigger |

---

## Feature Coverage Map

Quick reference: what's tested vs. what isn't.

| Feature | Unit | E2E | Notes |
|---------|------|-----|-------|
| Avatar save/load | ❌ | ✅ | |
| Transform updates | ✅ (batch) | ✅ | |
| Undo/redo | ❌ | ❌ | **Gap** — complex, critical |
| Bit placement | ❌ | ✅ | |
| Bone reparenting | ❌ | ✅ | |
| Multi-select | ❌ | ✅ | |
| Mirror/flip | ✅ | ❌ | |
| Material assignment | ❌ | ✅ | |
| Bit collections | ✅ | ✅ | Good coverage |
| Custom bit upload | ❌ | ✅ | |
| GLB export | ❌ (partial) | ✅ (quality check) | Texture atlas unit tested |
| Marketplace browse | ❌ | ✅ | |
| Marketplace purchase | ❌ | ❌ | **Gap** — Stripe test mode needed |
| Creator onboarding | ❌ | ❌ | **Gap** — Stripe Connect |
| Image-to-3D submit | ❌ | ✅ | |
| Credit deduction | ❌ | ❌ | Tested via Supabase RPC manually |
| Auth flow | ❌ | ✅ | |
| Share links | ❌ | ✅ | |
| Admin routes | ❌ | ❌ | **Gap** — no admin E2E tests |

---

## Test Data & Seeding

```bash
# Seed marketplace with test listings (Supabase + local env required)
npm run seed:marketplace
npm run seed:marketplace:force   # re-seed even if data exists
npm run seed:cleanup             # remove seeded data
```

Seed script: `scripts/seed-marketplace.mjs`

---

## Debugging Failed Tests

```bash
# See screenshots + traces for failures
npx playwright show-report

# Run a single spec with full tracing
npx playwright test tests/avatar-save-load-comprehensive.spec.ts --trace on

# Run headed to watch what's happening
npx playwright test tests/avatar-save-load-comprehensive.spec.ts --headed

# Playwright UI mode — best for debugging
npm run test:ui
```

Playwright saves screenshots, videos, and traces on failure to `test-results/`.
