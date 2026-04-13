import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detectEdges, classifyNode, buildNodeId, detectHttpMethods } from '../analyzer.mjs'

// --- classifyNode ---

test('classifyNode: page.tsx → frontend', () => {
  assert.equal(classifyNode('app/editor/page.tsx'), 'frontend')
})

test('classifyNode: route.ts → api', () => {
  assert.equal(classifyNode('app/api/avatars/route.ts'), 'api')
})

test('classifyNode: lib file → lib', () => {
  assert.equal(classifyNode('lib/avatarStore.ts'), 'lib')
})

test('classifyNode: unknown → null', () => {
  assert.equal(classifyNode('components/three/Viewport.tsx'), null)
})

// --- buildNodeId ---

test('buildNodeId: strips extension', () => {
  assert.equal(buildNodeId('app/editor/page.tsx'), 'app/editor/page')
})

test('buildNodeId: api route', () => {
  assert.equal(buildNodeId('app/api/avatars/[id]/route.ts'), 'app/api/avatars/[id]/route')
})

// --- detectEdges ---

test('detectEdges: detects Supabase via getSupabaseAdmin', () => {
  const content = `import { getSupabaseAdmin } from '@/lib/supabase'\ngetSupabaseAdmin()`
  const edges = detectEdges('app/api/avatars/route', content, 'api')
  assert.ok(edges.some(e => e.to === 'service/supabase'))
})

test('detectEdges: detects Supabase via lib/supabase import', () => {
  const content = `import { supabase } from '@/lib/supabase'`
  const edges = detectEdges('app/api/foo/route', content, 'api')
  assert.ok(edges.some(e => e.to === 'service/supabase'))
})

test('detectEdges: detects Clerk', () => {
  const content = `import { auth } from '@clerk/nextjs/server'`
  const edges = detectEdges('app/api/me/route', content, 'api')
  assert.ok(edges.some(e => e.to === 'service/clerk'))
})

test('detectEdges: detects Stripe', () => {
  const content = `import Stripe from 'stripe'\nstripe.checkout.sessions.create()`
  const edges = detectEdges('app/api/subscribe/route', content, 'api')
  assert.ok(edges.some(e => e.to === 'service/stripe'))
})

test('detectEdges: detects Upstash', () => {
  const content = `import { Redis } from '@upstash/redis'`
  const edges = detectEdges('lib/creditManager', content, 'lib')
  assert.ok(edges.some(e => e.to === 'service/upstash'))
})

test('detectEdges: detects Modal', () => {
  const content = `import { modal } from '@modal-labs/modal'\nmodal.run()`
  const edges = detectEdges('app/api/generate-3d/route', content, 'api')
  assert.ok(edges.some(e => e.to === 'service/modal'))
})

test('detectEdges: detects Sentry', () => {
  const content = `import * as Sentry from '@sentry/nextjs'\nSentry.captureException(err)`
  const edges = detectEdges('lib/glbExport', content, 'lib')
  assert.ok(edges.some(e => e.to === 'service/sentry'))
})

test('detectEdges: detects lib import', () => {
  const content = `import { exportGLB } from '@/lib/glbExport'`
  const edges = detectEdges('app/api/export-link/route', content, 'api')
  assert.ok(edges.some(e => e.to === 'lib/glbExport'))
})

test('detectEdges: detects fetch to api route (frontend only)', () => {
  const content = `const res = await fetch('/api/avatars')`
  const edges = detectEdges('app/editor/page', content, 'frontend')
  assert.ok(edges.some(e => e.to === 'app/api/avatars/route'))
})

test('detectEdges: fetch in api file does NOT create frontend→api edge', () => {
  const content = `const res = await fetch('/api/avatars')`
  const edges = detectEdges('app/api/foo/route', content, 'api')
  assert.ok(!edges.some(e => e.to === 'app/api/avatars/route'))
})

test('detectEdges: count reflects multiple matches', () => {
  const content = `getSupabaseAdmin()\ngetSupabaseAdmin()\ngetSupabaseAdmin()`
  const edges = detectEdges('app/api/foo/route', content, 'api')
  const supabaseEdge = edges.find(e => e.to === 'service/supabase')
  assert.ok(supabaseEdge.count >= 3)
})

test('detectEdges: no false positives on empty file', () => {
  const edges = detectEdges('app/editor/page', '', 'frontend')
  assert.equal(edges.length, 0)
})

// --- detectHttpMethods ---

test('detectHttpMethods: detects GET and POST', () => {
  const content = `export async function GET(req) {}\nexport async function POST(req) {}`
  assert.deepEqual(detectHttpMethods(content), ['GET', 'POST'])
})

test('detectHttpMethods: returns empty array for non-api files', () => {
  assert.deepEqual(detectHttpMethods('const x = 1'), [])
})
