import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { WebSocketServer } from 'ws'
import chokidar from 'chokidar'
import { buildGraph } from './analyzer.mjs'
import { fetchHealth } from './health.mjs'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const ENV_PATH  = join(__dirname, '../RoboMill-app/.env.local')
const APP_DIR   = join(__dirname, '../RoboMill-app')

/** Parse a .env file into a plain object (no package needed). */
function parseEnvFile(path) {
  try {
    return Object.fromEntries(
      readFileSync(path, 'utf8')
        .split('\n')
        .filter(line => line.includes('=') && !line.startsWith('#'))
        .map(line => {
          const idx = line.indexOf('=')
          const key = line.slice(0, idx).trim()
          let val   = line.slice(idx + 1).trim()
          if ((val.startsWith('"') && val.endsWith('"')) ||
              (val.startsWith("'") && val.endsWith("'"))) {
            val = val.slice(1, -1)
          }
          return [key, val]
        })
    )
  } catch {
    console.warn(`[env] Could not read ${path} — health checks will be disabled`)
    return {}
  }
}

const env = parseEnvFile(ENV_PATH)

const app = express()
app.use(express.static(join(__dirname, 'public')))

app.get('/api/graph', (_req, res) => {
  try {
    const graph = buildGraph()
    res.json(graph)
  } catch (err) {
    console.error('[graph]', err)
    res.status(500).json({ error: err.message })
  }
})

app.get('/api/health', async (_req, res) => {
  try {
    const health = await fetchHealth(env)
    res.json(health)
  } catch (err) {
    console.error('[health]', err)
    res.status(500).json({ error: err.message })
  }
})

const server = createServer(app)
const wss = new WebSocketServer({ server })

// Watch source files and notify all connected browsers
chokidar
  .watch([join(APP_DIR, 'app'), join(APP_DIR, 'lib')], {
    ignoreInitial: true,
    ignored: /node_modules|\.next/,
  })
  .on('all', () => {
    for (const client of wss.clients) {
      if (client.readyState === 1) {
        client.send(JSON.stringify({ type: 'reload' }))
      }
    }
  })

const PORT = 4242
server.listen(PORT, () => {
  console.log(`\n  System Explorer running at http://localhost:${PORT}\n`)
})
