/**
 * Generate Seed Thumbnails
 *
 * Renders each seeded bit's GLB in a headless Playwright browser (Three.js
 * three-point lit scene), uploads the PNG to Supabase `thumbnails` bucket,
 * then patches:
 *   - bits.thumbnail_path
 *   - marketplace_items.preview_images  (first image)
 *
 * Prerequisites: seed-marketplace.mjs must have been run first.
 *
 * Usage:
 *   node scripts/generate-seed-thumbnails.mjs
 */

import fs from 'fs'
import http from 'http'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { createClient } from '@supabase/supabase-js'
import { chromium } from '@playwright/test'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

// ---------------------------------------------------------------------------
// Env
// ---------------------------------------------------------------------------
function loadEnvLocal() {
  const envPath = path.join(ROOT, '.env.local')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf-8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx < 0) continue
    const key = trimmed.slice(0, eqIdx).trim()
    let value = trimmed.slice(eqIdx + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    if (!process.env[key]) process.env[key] = value
  }
}
loadEnvLocal()

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('[thumbs] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const SEED_TAG = '__seed__'
const THUMB_SIZE = 512
const THUMB_BUCKET = 'thumbnails'
const GLB_BUCKET = 'user-uploads'

// ---------------------------------------------------------------------------
// Download a GLB from Supabase Storage → local temp file
// Extracts bucket path from the stored model_path URL.
// ---------------------------------------------------------------------------
async function downloadGlb(modelPathUrl, destDir, bitId) {
  // model_path is like: {SUPABASE_URL}/storage/v1/object/public/user-uploads/{storagePath}
  const marker = `/object/public/${GLB_BUCKET}/`
  const idx = modelPathUrl.indexOf(marker)
  if (idx < 0) throw new Error(`Cannot extract storage path from: ${modelPathUrl}`)

  const storagePath = modelPathUrl.slice(idx + marker.length)

  const { data, error } = await supabase.storage
    .from(GLB_BUCKET)
    .download(storagePath)

  if (error) throw new Error(`Storage download failed (${storagePath}): ${error.message}`)

  const localPath = path.join(destDir, `${bitId}.glb`)
  const buffer = Buffer.from(await data.arrayBuffer())
  fs.writeFileSync(localPath, buffer)
  return localPath
}

// ---------------------------------------------------------------------------
// Local HTTP server — serves Three.js from node_modules + GLBs from tmpDir
// ---------------------------------------------------------------------------
const THREE_BUILD = path.join(ROOT, 'node_modules/three/build')
const THREE_LOADERS = path.join(ROOT, 'node_modules/three/examples/jsm/loaders')
const THREE_UTILS = path.join(ROOT, 'node_modules/three/examples/jsm/utils')

const RENDERER_HTML = /* html */`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>*{margin:0;padding:0}canvas{display:block}</style>
<script type="importmap">
{"imports":{"three":"/three/three.module.js"}}
</script>
</head>
<body>
<script type="module">
  import * as THREE from 'three'
  import { GLTFLoader } from '/loaders/GLTFLoader.js'

  const SIZE = ${THUMB_SIZE}
  const params = new URLSearchParams(location.search)
  const modelUrl = params.get('url')

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setSize(SIZE, SIZE)
  renderer.setPixelRatio(1)
  renderer.setClearColor(0x000000, 0)
  document.body.appendChild(renderer.domElement)

  const scene = new THREE.Scene()

  const key = new THREE.DirectionalLight(0xfff5e0, 1.4)
  key.position.set(5, 8, 6)
  scene.add(key)
  const fill = new THREE.DirectionalLight(0xd0e8ff, 0.5)
  fill.position.set(-6, 4, 3)
  scene.add(fill)
  const rim = new THREE.DirectionalLight(0xffffff, 0.35)
  rim.position.set(0, -3, -6)
  scene.add(rim)
  scene.add(new THREE.AmbientLight(0xffffff, 0.4))

  const camera = new THREE.PerspectiveCamera(45, 1, 0.001, 1000)

  new GLTFLoader().load(
    modelUrl,
    (gltf) => {
      const model = gltf.scene
      scene.add(model)
      model.updateMatrixWorld(true)

      const box = new THREE.Box3().setFromObject(model)
      if (box.isEmpty()) {
        document.body.dataset.error = 'empty bounding box'
        return
      }

      const center = new THREE.Vector3()
      box.getCenter(center)

      const viewDir = new THREE.Vector3(1, 0.75, 1).normalize()
      const worldUp = new THREE.Vector3(0, 1, 0)
      const camRight = new THREE.Vector3().crossVectors(viewDir, worldUp).normalize()
      const camUp = new THREE.Vector3().crossVectors(camRight, viewDir).normalize()

      const fovYDeg = 45
      const halfH = Math.tan(fovYDeg * Math.PI / 180 / 2)
      const { min: bmin, max: bmax } = box

      let D = 0
      for (const x of [bmin.x, bmax.x]) {
        for (const y of [bmin.y, bmax.y]) {
          for (const z of [bmin.z, bmax.z]) {
            const rel = new THREE.Vector3(x - center.x, y - center.y, z - center.z)
            D = Math.max(D, rel.dot(viewDir) + Math.abs(rel.dot(camRight)) / halfH)
            D = Math.max(D, rel.dot(viewDir) + Math.abs(rel.dot(camUp))    / halfH)
          }
        }
      }
      D *= 1.15

      camera.position.copy(center).addScaledVector(viewDir, D)
      camera.lookAt(center)
      camera.near = D * 0.01
      camera.far  = D * 10
      camera.updateProjectionMatrix()

      renderer.render(scene, camera)
      document.body.dataset.ready = 'true'
    },
    undefined,
    (err) => { document.body.dataset.error = String(err) }
  )
</script>
</body>
</html>`

function startServer(glbDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://localhost')

      if (url.pathname === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html' })
        res.end(RENDERER_HTML)
        return
      }

      let filePath = null
      if (url.pathname.startsWith('/three/')) {
        filePath = path.join(THREE_BUILD, url.pathname.replace('/three/', ''))
      } else if (url.pathname.startsWith('/loaders/')) {
        filePath = path.join(THREE_LOADERS, url.pathname.replace('/loaders/', ''))
      } else if (url.pathname.startsWith('/utils/')) {
        filePath = path.join(THREE_UTILS, url.pathname.replace('/utils/', ''))
      } else if (url.pathname.startsWith('/glb/')) {
        filePath = path.join(glbDir, url.pathname.replace('/glb/', ''))
      }

      if (filePath && fs.existsSync(filePath)) {
        const ext = path.extname(filePath)
        const mime = ext === '.js' ? 'application/javascript'
          : ext === '.glb' ? 'model/gltf-binary'
          : 'application/octet-stream'
        res.writeHead(200, {
          'Content-Type': mime,
          'Access-Control-Allow-Origin': '*',
        })
        fs.createReadStream(filePath).pipe(res)
      } else {
        res.writeHead(404)
        res.end('not found')
      }
    })

    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      console.log(`  HTTP server on http://127.0.0.1:${port}`)
      resolve({ server, port })
    })
  })
}

// ---------------------------------------------------------------------------
// Render one GLB → PNG Buffer via headless Playwright
// ---------------------------------------------------------------------------
async function renderGlb(browser, port, bitId) {
  const page = await browser.newPage()
  const consoleMessages = []
  page.on('console', msg => {
    if (msg.type() === 'error') consoleMessages.push(msg.text())
  })
  page.on('pageerror', err => consoleMessages.push(err.message))

  try {
    await page.setViewportSize({ width: THUMB_SIZE, height: THUMB_SIZE })
    const pageUrl = `http://127.0.0.1:${port}/?url=${encodeURIComponent(`/glb/${bitId}.glb`)}`
    await page.goto(pageUrl, { waitUntil: 'domcontentloaded' })

    await page.waitForFunction(
      () => document.body.dataset.ready === 'true' || document.body.dataset.error,
      { timeout: 30000 }
    )

    const err = await page.evaluate(() => document.body.dataset.error)
    if (err) throw new Error(`Renderer: ${err}`)

    const canvas = page.locator('canvas')
    return await canvas.screenshot({ type: 'png' })
  } catch (e) {
    if (consoleMessages.length) {
      process.stdout.write('\n')
      consoleMessages.slice(-3).forEach(m => console.log(`      [browser] ${m}`))
    }
    throw e
  } finally {
    await page.close()
  }
}

// ---------------------------------------------------------------------------
// Upload PNG buffer → Supabase thumbnails bucket → public URL
// ---------------------------------------------------------------------------
async function uploadThumbnail(bitId, pngBuffer) {
  const storagePath = `seed/${bitId}.png`
  const { error } = await supabase.storage
    .from(THUMB_BUCKET)
    .upload(storagePath, pngBuffer, { contentType: 'image/png', upsert: true })

  if (error) throw new Error(`Storage upload failed: ${error.message}`)

  const { data } = supabase.storage.from(THUMB_BUCKET).getPublicUrl(storagePath)
  return data.publicUrl
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log('\n🖼   Generate Seed Thumbnails')
  console.log('==============================')

  const { data: bits, error: bitsErr } = await supabase
    .from('bits')
    .select('id, name, model_path')
    .contains('tags', [SEED_TAG])
    .not('model_path', 'is', null)

  if (bitsErr) { console.error('[thumbs] Failed to load bits:', bitsErr.message); process.exit(1) }
  if (!bits?.length) { console.log('[thumbs] No seeded bits found — run seed-marketplace.mjs first.'); process.exit(0) }

  console.log(`  Found ${bits.length} seeded bits`)

  // Create temp dir for GLB downloads
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomic-rig-seed-thumbs-'))

  // Download all GLBs up front
  console.log('\n📥  Downloading GLBs...')
  const downloadedBits = []
  for (const bit of bits) {
    process.stdout.write(`  ${bit.name} ... `)
    try {
      await downloadGlb(bit.model_path, tmpDir, bit.id)
      downloadedBits.push(bit)
      console.log('✓')
    } catch (e) {
      console.log(`✗ ${e.message}`)
    }
  }

  const { server, port } = await startServer(tmpDir)
  const browser = await chromium.launch()

  const thumbMap = {} // bit_id → publicUrl

  console.log('\n🎨  Rendering thumbnails...')
  for (const bit of downloadedBits) {
    process.stdout.write(`  ${bit.name} ... `)
    try {
      const pngBuffer = await renderGlb(browser, port, bit.id)
      const publicUrl = await uploadThumbnail(bit.id, pngBuffer)
      thumbMap[bit.id] = publicUrl
      await supabase.from('bits').update({ thumbnail_path: publicUrl }).eq('id', bit.id)
      console.log('✓')
    } catch (e) {
      console.log(`✗ ${e.message}`)
    }
  }

  await browser.close()
  server.close()
  fs.rmSync(tmpDir, { recursive: true, force: true })

  // ── Patch marketplace_items.preview_images ─────────────────────────────────
  console.log('\n📋  Patching marketplace_items.preview_images...')

  const { data: listings } = await supabase
    .from('marketplace_items')
    .select('id, title, bit_id, bit_ids')
    .contains('tags', [SEED_TAG])

  let updated = 0
  for (const listing of listings ?? []) {
    let thumbUrl = null
    if (listing.bit_id && thumbMap[listing.bit_id]) {
      thumbUrl = thumbMap[listing.bit_id]
    } else if (listing.bit_ids?.length) {
      for (const bId of listing.bit_ids) {
        if (thumbMap[bId]) { thumbUrl = thumbMap[bId]; break }
      }
    }
    if (!thumbUrl) continue

    const { error } = await supabase
      .from('marketplace_items')
      .update({ preview_images: [thumbUrl] })
      .eq('id', listing.id)

    if (error) console.log(`  ✗ ${listing.title}: ${error.message}`)
    else updated++
  }

  const succeeded = Object.keys(thumbMap).length
  console.log(`\n✅  Done — ${succeeded}/${bits.length} thumbnails rendered, ${updated} listings updated`)
  if (succeeded < bits.length) {
    console.log(`   ${bits.length - succeeded} failed — check output above`)
  }
}

main()
