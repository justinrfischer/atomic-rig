import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, extname } from 'node:path'

const ROOT = new URL('../RoboMill-app', import.meta.url).pathname

// Service detection patterns: [serviceId, regex]
const SERVICE_PATTERNS = [
  ['service/supabase', /getSupabaseAdmin|from ['"]@\/lib\/supabase['"]/],
  ['service/clerk',   /from ['"]@clerk\/nextjs|clerkClient\(\)/],
  ['service/stripe',  /stripe\.|import Stripe/],
  ['service/upstash', /from ['"]@upstash\/redis['"]/],
  ['service/modal',   /modal\.|from ['"]@modal-labs\/modal['"]/],
  ['service/sentry',  /Sentry\.|import \* as Sentry/],
]

const LIB_IMPORT_RE = /from ['"]@\/lib\/([^'"]+)['"]/g
const FETCH_API_RE  = /fetch\(['"`](\/api\/[^'"`?]+)/g

/** Classify a relative file path into a node type, or null if not graphed. */
export function classifyNode(relPath) {
  if (relPath.match(/^app\/api\/.+\/route\.ts$/)) return 'api'
  if (relPath.match(/^app\/(.+\/)?page\.tsx$/))    return 'frontend'
  if (relPath.match(/^lib\/.+\.ts$/))              return 'lib'
  return null
}

/** Strip the file extension to produce a stable node ID. */
export function buildNodeId(relPath) {
  return relPath.replace(/\.(tsx?|jsx?)$/, '')
}

/**
 * Given a node ID, file content, and node type, return all edges detected.
 * Each edge: { from, to, count }
 */
export function detectEdges(fromId, content, type) {
  const edges = new Map() // to → count

  const bump = (to, n = 1) => edges.set(to, (edges.get(to) ?? 0) + n)

  // Service patterns
  for (const [serviceId, re] of SERVICE_PATTERNS) {
    const matches = content.match(new RegExp(re.source, 'g'))
    if (matches) bump(serviceId, matches.length)
  }

  // Lib imports (from any node type except lib→itself)
  for (const m of content.matchAll(LIB_IMPORT_RE)) {
    const libId = `lib/${m[1]}`
    if (libId !== fromId) bump(libId)
  }

  // fetch('/api/...') — only for frontend nodes
  if (type === 'frontend') {
    for (const m of content.matchAll(FETCH_API_RE)) {
      // /api/avatars → app/api/avatars/route
      const apiPath = m[1].replace(/^\//, 'app/') + '/route'
      bump(apiPath)
    }
  }

  return [...edges.entries()].map(([to, count]) => ({ from: fromId, to, count }))
}

/** Walk a directory recursively, yielding absolute paths. */
function* walkDir(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (['node_modules', '.next', '.git'].includes(entry)) continue
      yield* walkDir(full)
    } else {
      yield full
    }
  }
}

const HTTP_METHOD_RE = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|HEAD)\s*\(/g

/** Detect exported HTTP handler methods from a route file. */
export function detectHttpMethods(content) {
  const methods = []
  for (const m of content.matchAll(HTTP_METHOD_RE)) {
    methods.push(m[1])
  }
  return methods
}

/** Build the full graph: { nodes, edges } */
export function buildGraph() {
  const SERVICES = [
    { id: 'service/supabase', label: 'Supabase' },
    { id: 'service/clerk',    label: 'Clerk' },
    { id: 'service/stripe',   label: 'Stripe' },
    { id: 'service/upstash',  label: 'Upstash' },
    { id: 'service/modal',    label: 'Modal' },
    { id: 'service/sentry',   label: 'Sentry' },
  ]

  const nodes = [...SERVICES.map(s => ({ ...s, type: 'service', path: null }))]
  const allEdges = []

  const scanDirs = [join(ROOT, 'app'), join(ROOT, 'lib')]

  for (const dir of scanDirs) {
    for (const absPath of walkDir(dir)) {
      const ext = extname(absPath)
      if (!['.ts', '.tsx'].includes(ext)) continue

      const relPath = relative(ROOT, absPath)
      const type = classifyNode(relPath)
      if (!type) continue

      const id = buildNodeId(relPath)
      const label = buildLabel(relPath, type)
      nodes.push({ id, label, type, path: relPath })

      const content = readFileSync(absPath, 'utf8')
      const edges = detectEdges(id, content, type)
      allEdges.push(...edges)
      if (type === 'api') {
        nodes[nodes.length - 1].methods = detectHttpMethods(content)
      }
    }
  }

  // Only keep edges where both ends are known nodes
  const nodeIds = new Set(nodes.map(n => n.id))
  const edges = allEdges.filter(e => nodeIds.has(e.from) && nodeIds.has(e.to))

  return { nodes, edges }
}

function buildLabel(relPath, type) {
  if (type === 'frontend') {
    // app/editor/page.tsx → /editor
    return '/' + relPath.replace(/^app\//, '').replace(/\/page\.tsx$/, '') || '/'
  }
  if (type === 'api') {
    // app/api/avatars/[id]/route.ts → /api/avatars/[id]
    return '/' + relPath.replace(/^app\//, '').replace(/\/route\.ts$/, '')
  }
  if (type === 'lib') {
    // lib/avatarStore.ts → avatarStore
    return relPath.replace(/^lib\//, '').replace(/\.ts$/, '')
  }
  return relPath
}
