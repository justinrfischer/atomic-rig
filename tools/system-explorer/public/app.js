// ── Constants ──────────────────────────────────────────────────────────────
const LAYER_ORDER   = ['frontend', 'api', 'lib', 'service']
const LAYER_LABELS  = { frontend: 'Frontend Routes', api: 'API Routes', lib: 'Lib Modules', service: 'External Services' }
const NODE_W        = 130
const NODE_H        = 36
const NODE_GAP      = 10
const LAYER_PAD_X   = 60
const LAYER_PAD_TOP = 36
const LAYER_PAD_BOT = 24
const LAYER_GAP     = 60

// ── State ───────────────────────────────────────────────────────────────────
let graph    = { nodes: [], edges: [] }
let health   = {}
let selected = null
let filter   = ''

// ── DOM refs ────────────────────────────────────────────────────────────────
const svg          = document.getElementById('graph')
const loading      = document.getElementById('loading')
const searchInput  = document.getElementById('search')
const refreshBtn   = document.getElementById('refresh-btn')
const healthBadge  = document.getElementById('health-badge')
const sidePanel    = document.getElementById('side-panel')
const panelContent = document.getElementById('panel-content')
const closePanel   = document.getElementById('close-panel')

// ── Data fetching ────────────────────────────────────────────────────────────
async function loadGraph() {
  loading.style.display = 'block'
  svg.style.display = 'none'
  try {
    const res = await fetch('/api/graph')
    graph = await res.json()
    render()
  } finally {
    loading.style.display = 'none'
    svg.style.display = 'block'
  }
}

async function loadHealth() {
  try {
    const res = await fetch('/api/health')
    health = await res.json()
    applyHealthOverlay()
    updateHealthBadge()
  } catch {
    // silent — health is best-effort
  }
}

// ── Layout ───────────────────────────────────────────────────────────────────
function computeLayout(nodes) {
  const byLayer = {}
  for (const layer of LAYER_ORDER) byLayer[layer] = []
  for (const n of nodes) {
    if (byLayer[n.type]) byLayer[n.type].push(n)
  }

  const positions = {}
  let y = 20

  for (const layer of LAYER_ORDER) {
    const layerNodes = byLayer[layer]
    if (!layerNodes.length) continue

    const rowWidth    = NODE_W + NODE_GAP
    const nodesPerRow = Math.max(1, Math.floor((window.innerWidth - LAYER_PAD_X * 2 - 300) / rowWidth))
    const rows        = []

    for (let i = 0; i < layerNodes.length; i += nodesPerRow) {
      rows.push(layerNodes.slice(i, i + nodesPerRow))
    }

    const bandH = LAYER_PAD_TOP + rows.length * (NODE_H + NODE_GAP) - NODE_GAP + LAYER_PAD_BOT
    const bandY = y

    for (let ri = 0; ri < rows.length; ri++) {
      const row    = rows[ri]
      const rowY   = bandY + LAYER_PAD_TOP + ri * (NODE_H + NODE_GAP)
      const totalW = row.length * NODE_W + (row.length - 1) * NODE_GAP
      const startX = (window.innerWidth - 300 - totalW) / 2

      for (let ci = 0; ci < row.length; ci++) {
        const n = row[ci]
        positions[n.id] = {
          x:     startX + ci * (NODE_W + NODE_GAP),
          y:     rowY,
          cx:    startX + ci * (NODE_W + NODE_GAP) + NODE_W / 2,
          cy:    rowY + NODE_H / 2,
          layer,
          bandY,
          bandH,
        }
      }
    }

    y += bandH + LAYER_GAP
  }

  return { positions, totalH: y }
}

// ── Rendering ────────────────────────────────────────────────────────────────
function render() {
  const visibleNodes = filter
    ? graph.nodes.filter(n => n.label.toLowerCase().includes(filter) || n.id.toLowerCase().includes(filter))
    : graph.nodes

  const visibleIds   = new Set(visibleNodes.map(n => n.id))
  const visibleEdges = graph.edges.filter(e => visibleIds.has(e.from) && visibleIds.has(e.to))

  const { positions, totalH } = computeLayout(visibleNodes)

  const W = Math.max(window.innerWidth - 300, 800)
  svg.setAttribute('width', W)
  svg.setAttribute('height', totalH)
  svg.innerHTML = ''

  // Draw layer bands
  const bandDrawn = new Set()
  for (const n of visibleNodes) {
    const pos = positions[n.id]
    if (!pos || bandDrawn.has(`${n.type}-${pos.bandY}`)) continue
    bandDrawn.add(`${n.type}-${pos.bandY}`)

    const band = svgEl('rect', {
      x: 20, y: pos.bandY, width: W - 40, height: pos.bandH,
      class: 'layer-band',
    })
    svg.appendChild(band)

    const label = svgEl('text', {
      x: 36, y: pos.bandY + 16,
      class: 'layer-label',
    })
    label.textContent = LAYER_LABELS[n.type]
    svg.appendChild(label)
  }

  // Draw edges
  const edgeEls = {}
  for (const e of visibleEdges) {
    const from = positions[e.from]
    const to   = positions[e.to]
    if (!from || !to) continue

    const path = svgEl('path', {
      d: bezier(from, to),
      class: 'edge',
      'stroke-width': Math.min(1 + (e.count - 1) * 0.3, 4),
      'data-from': e.from,
      'data-to':   e.to,
    })
    svg.appendChild(path)
    edgeEls[`${e.from}→${e.to}`] = path
  }

  // Draw nodes
  for (const n of visibleNodes) {
    const pos = positions[n.id]
    if (!pos) continue

    const g = svgEl('g', { class: `node ${n.type}`, 'data-id': n.id })

    const rect = svgEl('rect', { x: pos.x, y: pos.y, width: NODE_W, height: NODE_H })
    g.appendChild(rect)

    const text = svgEl('text', { x: pos.cx, y: pos.cy })
    text.textContent = truncate(n.label, 17)
    g.appendChild(text)

    g.addEventListener('click', () => selectNode(n, positions, edgeEls))
    svg.appendChild(g)
  }

  if (selected && visibleIds.has(selected.id)) {
    selectNode(selected, positions, edgeEls)
  } else if (selected) {
    clearSelection(edgeEls)
  }

  applyHealthOverlay()
}

function bezier(from, to) {
  const x1 = from.cx, y1 = from.y + NODE_H
  const x2 = to.cx,   y2 = to.y
  const cy  = (y1 + y2) / 2
  return `M ${x1} ${y1} C ${x1} ${cy}, ${x2} ${cy}, ${x2} ${y2}`
}

// ── Selection ────────────────────────────────────────────────────────────────
function selectNode(node, positions, edgeEls) {
  selected = node
  clearClasses(edgeEls)

  const connectedIds = new Set([node.id])
  for (const e of graph.edges) {
    if (e.from === node.id) connectedIds.add(e.to)
    if (e.to   === node.id) connectedIds.add(e.from)
  }

  for (const g of svg.querySelectorAll('.node')) {
    const id = g.dataset.id
    g.classList.toggle('highlighted', id === node.id)
    g.classList.toggle('dimmed', !connectedIds.has(id))
  }

  for (const [key, path] of Object.entries(edgeEls)) {
    const [from, to] = key.split('→')
    const connected  = from === node.id || to === node.id
    path.classList.toggle('highlighted', connected)
    path.classList.toggle('dimmed', !connected)
  }

  showPanel(node)
}

function clearClasses(edgeEls) {
  for (const g of svg.querySelectorAll('.node')) g.classList.remove('highlighted', 'dimmed')
  for (const p of Object.values(edgeEls))        p.classList.remove('highlighted', 'dimmed')
}

function clearSelection(edgeEls) {
  selected = null
  clearClasses(edgeEls)
  sidePanel.classList.add('hidden')
}

// ── Side panel ───────────────────────────────────────────────────────────────
function showPanel(node) {
  sidePanel.classList.remove('hidden')

  const outEdges = graph.edges.filter(e => e.from === node.id)
  const inEdges  = graph.edges.filter(e => e.to   === node.id)
  const nodeMap  = Object.fromEntries(graph.nodes.map(n => [n.id, n]))
  const serviceKey   = node.type === 'service' ? node.id.split('/')[1] : null
  const healthStatus = serviceKey ? (health[serviceKey]?.status ?? 'grey') : null

  panelContent.innerHTML = `
    <h2>${escHtml(node.label)}</h2>
    <div class="panel-type">${node.type}${healthStatus
      ? ` &nbsp;<span class="health-dot ${healthStatus}"></span>${healthStatus}`
      : ''
    }</div>
    ${node.path ? `<div class="panel-path">${escHtml(node.path)}</div>` : ''}
    ${node.methods?.length
      ? `<h3>HTTP Methods</h3><ul>${node.methods.map(m => `<li>${escHtml(m)}</li>`).join('')}</ul>`
      : ''
    }
    ${outEdges.length
      ? `<h3>Connects to (${outEdges.length})</h3>
         <ul>${outEdges.map(e => `<li data-id="${escHtml(e.to)}">${escHtml(nodeMap[e.to]?.label ?? e.to)}</li>`).join('')}</ul>`
      : ''
    }
    ${inEdges.length
      ? `<h3>Used by (${inEdges.length})</h3>
         <ul>${inEdges.map(e => `<li data-id="${escHtml(e.from)}">${escHtml(nodeMap[e.from]?.label ?? e.from)}</li>`).join('')}</ul>`
      : ''
    }
  `

  for (const li of panelContent.querySelectorAll('li[data-id]')) {
    li.addEventListener('click', () => {
      const target = graph.nodes.find(n => n.id === li.dataset.id)
      if (!target) return
      const { positions } = computeLayout(graph.nodes)
      const edgeEls = buildEdgeElsMap()
      selectNode(target, positions, edgeEls)
    })
  }
}

function buildEdgeElsMap() {
  const map = {}
  for (const path of svg.querySelectorAll('.edge')) {
    map[`${path.dataset.from}→${path.dataset.to}`] = path
  }
  return map
}

// ── Health overlay ────────────────────────────────────────────────────────────
function applyHealthOverlay() {
  for (const g of svg.querySelectorAll('.node.service')) {
    const key    = g.dataset.id.split('/')[1]
    const status = health[key]?.status ?? 'grey'
    g.classList.remove('health-green', 'health-yellow', 'health-red')
    g.classList.add(`health-${status}`)
  }
}

function updateHealthBadge() {
  const statuses = Object.values(health).map(h => h?.status)
  const overall  = statuses.includes('red')    ? 'red'
                 : statuses.includes('yellow') ? 'yellow'
                 : statuses.includes('green')  ? 'green'
                 : 'grey'
  healthBadge.className = `badge ${overall}`
  healthBadge.title     = `Vercel: ${health.vercel?.status ?? 'unknown'} · Supabase: ${health.supabase?.status ?? 'unknown'}`
}

// ── WebSocket ────────────────────────────────────────────────────────────────
function connectWS() {
  const ws = new WebSocket(`ws://localhost:4242`)
  ws.onmessage = e => {
    const msg = JSON.parse(e.data)
    if (msg.type === 'reload') loadGraph()
  }
  ws.onclose = () => setTimeout(connectWS, 3000)
}

// ── Utilities ─────────────────────────────────────────────────────────────────
function svgEl(tag, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  return el
}

function truncate(str, max) {
  return str.length > max ? str.slice(0, max - 1) + '…' : str
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// ── Event wiring ──────────────────────────────────────────────────────────────
searchInput.addEventListener('input', () => {
  filter = searchInput.value.trim().toLowerCase()
  selected = null
  sidePanel.classList.add('hidden')
  render()
})

refreshBtn.addEventListener('click', () => { loadGraph(); loadHealth() })

closePanel.addEventListener('click', () => {
  clearSelection(buildEdgeElsMap())
})

window.addEventListener('resize', () => render())

// ── Boot ──────────────────────────────────────────────────────────────────────
loadGraph()
loadHealth()
setInterval(loadHealth, 30_000)
connectWS()
