/**
 * Avatar Capture — record the Three.js canvas as a WebM video or PNG.
 *
 * Architecture:
 *  1. A transparent 600×600 compositor HTMLCanvasElement is created in memory.
 *  2. Every rAF, the compositor copies the WebGL canvas frame and overlays the
 *     "Atomic Rig" watermark text.
 *  3. `captureStream(fps)` on the compositor feeds a `MediaRecorder`.
 *  4. The camera choreography is triggered via a custom DOM event so it runs
 *     inside the R3F render loop (see CaptureChoreographer in Viewport.tsx).
 *
 * For PNG, a single `drawImage + watermark` snapshot is taken immediately.
 */

export type CaptureFormat = 'webm' | 'png'

export interface CaptureOptions {
  format: CaptureFormat
  /** Total clip duration in ms. Default 4000. */
  durationMs?: number
  /** Target frame rate for video. Default 30. */
  fps?: number
  /** Width and height of the square output. Default 600. */
  outputSize?: number
  /** Called with 0–1 as the capture progresses. */
  onProgress?: (pct: number) => void
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Capture a highlight clip from the live editor canvas.
 *
 * @param sourceCanvas - The Three.js WebGL canvas element.
 * @param options      - Capture configuration.
 * @returns            - A Blob of the finished file.
 */
export async function captureAvatarHighlight(
  sourceCanvas: HTMLCanvasElement,
  options: CaptureOptions,
): Promise<Blob> {
  const { format, durationMs = 4000, fps = 30, outputSize = 600, onProgress } = options

  if (format === 'png') {
    return capturePNG(sourceCanvas, outputSize)
  }

  return captureWebM(sourceCanvas, outputSize, durationMs, fps, onProgress)
}

// ---------------------------------------------------------------------------
// PNG snapshot
// ---------------------------------------------------------------------------

function capturePNG(sourceCanvas: HTMLCanvasElement, outputSize: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const comp = buildCompositor(outputSize)
    drawCompositeFrame(comp.ctx, sourceCanvas, outputSize)
    comp.canvas.toBlob(
      (blob) => {
        comp.canvas.remove()
        if (blob) resolve(blob)
        else reject(new Error('PNG toBlob returned null'))
      },
      'image/png',
    )
  })
}

// ---------------------------------------------------------------------------
// WebM recording
// ---------------------------------------------------------------------------

function captureWebM(
  sourceCanvas: HTMLCanvasElement,
  outputSize: number,
  durationMs: number,
  fps: number,
  onProgress?: (pct: number) => void,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    // 1. Build compositor canvas
    const { canvas: comp, ctx } = buildCompositor(outputSize)

    // 2. Start rAF loop that copies frames + watermark into compositor
    let rafId: number
    const drawLoop = () => {
      drawCompositeFrame(ctx, sourceCanvas, outputSize)
      rafId = requestAnimationFrame(drawLoop)
    }
    drawLoop()

    // 3. Start MediaRecorder on compositor stream
    const mimeType = getSupportedMimeType()
    const stream = (comp as any).captureStream(fps) as MediaStream
    const chunks: BlobPart[] = []

    let mr: MediaRecorder
    try {
      mr = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 })
    } catch {
      // Fallback: let browser choose codec
      mr = new MediaRecorder(stream, { videoBitsPerSecond: 4_000_000 })
    }

    mr.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data)
    }

    mr.onstop = () => {
      cancelAnimationFrame(rafId)
      comp.remove()
      stream.getTracks().forEach((t) => t.stop())
      const finalMime = mr.mimeType || 'video/webm'
      resolve(new Blob(chunks, { type: finalMime }))
    }

    mr.onerror = (e) => {
      cancelAnimationFrame(rafId)
      comp.remove()
      reject(new Error(`MediaRecorder error: ${(e as any).error?.message ?? 'unknown'}`))
    }

    mr.start(100) // collect data every 100 ms

    // 4. Kick off the camera choreography inside the Canvas
    window.dispatchEvent(
      new CustomEvent('startCameraChoreography', { detail: { durationMs } }),
    )

    // 5. Progress ticker
    const startTime = Date.now()
    const progressInterval = setInterval(() => {
      const elapsed = Date.now() - startTime
      onProgress?.(Math.min(elapsed / durationMs, 0.94))
    }, 150)

    // 6. Stop after durationMs
    setTimeout(() => {
      clearInterval(progressInterval)
      onProgress?.(1)
      mr.stop()
    }, durationMs + 200) // small grace window for last frames
  })
}

// ---------------------------------------------------------------------------
// Compositor helpers
// ---------------------------------------------------------------------------

interface Compositor {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
}

function buildCompositor(size: number): Compositor {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  // Keep off-screen; attach to body so captureStream works in all browsers
  canvas.style.cssText = 'position:fixed;opacity:0;pointer-events:none;top:-9999px;left:-9999px;'
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')!
  return { canvas, ctx }
}

function drawCompositeFrame(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  outputSize: number,
): void {
  const sw = source.width
  const sh = source.height

  // Fill pure white background to match app aesthetic
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, outputSize, outputSize)

  // Scale source to fill the square, centred-crop (cover behaviour)
  const scale = Math.max(outputSize / sw, outputSize / sh)
  const dw = sw * scale
  const dh = sh * scale
  const dx = (outputSize - dw) / 2
  const dy = (outputSize - dh) / 2
  ctx.drawImage(source, dx, dy, dw, dh)

  // ── Watermark pill — bottom right ──
  const PADDING_X = 14
  const PADDING_Y = 14
  const TEXT = 'Atomic Rig'
  const FONT_SIZE = 13

  ctx.font = `600 ${FONT_SIZE}px -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`
  const textWidth = ctx.measureText(TEXT).width
  const pillW = textWidth + 20
  const pillH = FONT_SIZE + 12
  const pillX = outputSize - pillW - PADDING_X
  const pillY = outputSize - pillH - PADDING_Y
  const radius = pillH / 2

  // Pill background — white with soft shadow
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.18)'
  ctx.shadowBlur = 6
  ctx.shadowOffsetY = 2
  ctx.fillStyle = 'rgba(255,255,255,0.92)'
  roundedRect(ctx, pillX, pillY, pillW, pillH, radius)
  ctx.fill()
  ctx.restore()

  // Pill text
  ctx.fillStyle = '#1e40af' // blue-800
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(TEXT, pillX + pillW / 2, pillY + pillH / 2)
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.arcTo(x + w, y, x + w, y + r, r)
  ctx.lineTo(x + w, y + h - r)
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r)
  ctx.lineTo(x + r, y + h)
  ctx.arcTo(x, y + h, x, y + h - r, r)
  ctx.lineTo(x, y + r)
  ctx.arcTo(x, y, x + r, y, r)
  ctx.closePath()
}

function getSupportedMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ]
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime
    }
  }
  return ''
}

// ---------------------------------------------------------------------------
// Utility: get the active Three.js canvas
// ---------------------------------------------------------------------------

/**
 * Returns the first <canvas> in the document (the Three.js WebGL canvas).
 * Should only be called client-side.
 */
export function getEditorCanvas(): HTMLCanvasElement | null {
  return document.querySelector('canvas')
}
