import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useI18n, type Lang } from '../i18n'
import './portrait-fx.css'

/*
  Before/after portrait. The photo stays as it is; over it, a canvas redraws the same cutout as ASCII characters in
  the sheet's cream. A vertical handle splits the two: left is the photo, right is the ASCII. On load the handle
  sweeps across once to show it can be dragged.
*/

const RAMP = ' .:-=+*#%@'
const INK = [239, 228, 210] // the cover's cream
const CELL_W = 6
const CELL_H = 9

const dragLabel: Record<Lang, string> = {
  es: 'Deslizá para comparar la foto con su versión en ASCII',
  en: 'Slide to compare the photo with its ASCII version',
  pt: 'Deslize para comparar a foto com a versão em ASCII',
  zh: '拖动以对比照片和它的 ASCII 版本',
}

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Draws the cutout as glyphs at `canvas`'s size; transparent where the photo is transparent. */
function render(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  const box = canvas.getBoundingClientRect()
  if (!box.width || !image.naturalWidth) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(box.width * dpr); canvas.height = Math.round(box.height * dpr)
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, box.width, box.height)
  const cols = Math.ceil(box.width / CELL_W), rows = Math.ceil(box.height / CELL_H)
  // Sample the photo at the grid's resolution, stretched exactly like the <img> (it fills the figure)
  const sample = document.createElement('canvas')
  sample.width = cols; sample.height = rows
  const sctx = sample.getContext('2d', { willReadFrequently: true })!
  sctx.drawImage(image, 0, 0, cols, rows)
  const data = sctx.getImageData(0, 0, cols, rows).data
  const [r, g, b] = INK
  ctx.font = `500 ${CELL_H}px "Geist Mono Variable", ui-monospace, monospace`
  ctx.textBaseline = 'top'
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = (y * cols + x) * 4
    const alpha = data[i + 3] / 255
    if (alpha < 0.1) continue
    // Lifted contrast and a softer curve so mid-tones (most of the face) pick denser characters
    const lum = Math.min(1, Math.max(0, ((0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255 - 0.06) * 1.3))
    const ch = RAMP[Math.min(RAMP.length - 1, Math.round(Math.pow(lum, 0.75) * (RAMP.length - 1)))]
    if (ch === ' ') continue
    ctx.fillStyle = `rgb(${r} ${g} ${b} / ${(0.4 + lum * 0.6) * alpha})`
    ctx.fillText(ch, x * CELL_W, y * CELL_H)
  }
}

export function PortraitFx({ src, alt, ready }: { src: string; alt: string; ready: boolean }) {
  const { lang } = useI18n()
  const [split, setSplit] = useState(1) // 0..1, where the ASCII starts; 1 = all photo
  const figureRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dragging = useRef(false)

  // Load once, then redraw on resize
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const image = new Image()
    const draw = () => render(canvas, image)
    image.onload = draw
    image.src = src
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [src])

  // Once the cover is up, sweep the handle from the right edge to the middle to show it moves
  useEffect(() => {
    if (!ready) return
    if (reduced()) { setSplit(0.5); return }
    let frame = 0
    const start = performance.now() + 700
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / 1400))
      const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2
      if (!dragging.current) setSplit(1 - eased * 0.5)
      if (p < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [ready])

  const moveTo = (clientX: number) => {
    const box = figureRef.current?.getBoundingClientRect()
    if (box) setSplit(Math.min(1, Math.max(0, (clientX - box.left) / box.width)))
  }
  const onDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    dragging.current = true
    event.currentTarget.setPointerCapture(event.pointerId)
    moveTo(event.clientX)
  }

  return <div className="fx" ref={figureRef} onPointerDown={onDown} onPointerMove={(event) => { if (dragging.current) moveTo(event.clientX) }} onPointerUp={() => { dragging.current = false }} onPointerCancel={() => { dragging.current = false }}>
    <img src={src} alt={alt} width="1239" height="1269" fetchPriority="high" draggable={false} style={{ clipPath: `inset(0 ${(1 - split) * 100}% 0 0)` }} />
    <canvas ref={canvasRef} className="fx-canvas" style={{ clipPath: `inset(0 0 0 ${split * 100}%)` }} aria-hidden="true" />
    <div className="fx-handle" style={{ left: `${split * 100}%` }}>
      <button type="button" className="fx-knob" role="slider" aria-label={dragLabel[lang]} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((1 - split) * 100)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') setSplit((value) => Math.max(0, value - 0.05))
          if (event.key === 'ArrowRight') setSplit((value) => Math.min(1, value + 0.05))
        }}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4 2 8l4 4M10 4l4 4-4 4" /></svg>
      </button>
    </div>
  </div>
}
