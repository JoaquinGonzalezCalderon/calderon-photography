import { useCallback, useEffect, useRef, type ImgHTMLAttributes } from 'react'

/*
  A photo printed in dots that opens up to the real one. After React Bits' HalftoneReveal (reactbits.dev, MIT + Commons
  Clause), rebuilt for many small photos: only the dots are drawn, on a canvas over the <img>, and they open as holes, so
  the photo underneath stays an ordinary image. One WebGL canvas prints for every card and only while something moves.
  Where WebGL 2 is missing nothing is drawn and the photo is simply there.
*/

const vertex = `#version 300 es
in vec2 at;
void main() { gl_Position = vec4(at, 0., 1.); }`

const fragment = `#version 300 es
precision highp float;
uniform sampler2D now, next;
uniform vec2 view, from, levelsNow, levelsNext;
uniform float dpr, cell, swap, open, sheet;
out vec4 paint;
const vec3 paper = vec3(.062, .060, .056), ink = vec3(.937, .894, .824);
const mat2 turn = mat2(.8910, .4540, -.4540, .8910);

float tone(sampler2D photo, vec2 at, vec2 levels) {
  float light = dot(textureLod(photo, clamp(at / view, 0., 1.), log2(max(cell * sheet / view.x, 1.))).rgb, vec3(.2126, .7152, .0722));
  return pow(clamp((light - levels.x) / (levels.y - levels.x), 0., 1.), 1.35);
}
// Radius that covers a share of the cell: round dots first, then dots that merge
float reach(float t) { return t < .785 ? sqrt(t / 3.14159) : mix(.5, .72, (t - .785) / .215); }
float disc(float d, float r) { float w = fwidth(d) * .75; return smoothstep(r + w, r - w, d) * clamp(r / (w * 2.), 0., 1.); }

void main() {
  vec2 p = vec2(gl_FragCoord.x, view.y * dpr - gl_FragCoord.y) / dpr;
  vec2 q = turn * p / cell;
  float d = length(fract(q) - .5);
  vec2 middle = (floor(q) + .5) * turn * cell;
  float t = mix(tone(now, middle, levelsNow), tone(next, middle, levelsNext), swap);
  vec3 print = mix(paper, ink, disc(d, reach(.03 + t * .87)));
  float far = length(max(from, view - from)), band = far * .45;
  float hole = disc(d, (.76 + fwidth(d)) * smoothstep(0., 1., (open * (far + band) - distance(middle, from)) / band));
  paint = vec4(print, 1.) * (1. - hole);
}`

type Sheet = { source: HTMLCanvasElement; levels: [number, number] }
type Pose = { now: Sheet; next: Sheet; swap: number; open: number; from: [number, number]; width: number; height: number }
const sheetWidth = 400

function makePress() {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true })
  if (!gl) return null
  const program = gl.createProgram()!
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(shader))
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const at = gl.getAttribLocation(program, 'at')
  gl.enableVertexAttribArray(at)
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
  const place = Object.fromEntries(['now', 'next', 'view', 'from', 'levelsNow', 'levelsNext', 'dpr', 'cell', 'swap', 'open', 'sheet'].map((name) => [name, gl.getUniformLocation(program, name)]))
  gl.uniform1i(place.next, 1)
  gl.uniform1f(place.sheet, sheetWidth)
  const textures = new WeakMap<Sheet, WebGLTexture>()
  const load = (unit: number, sheet: Sheet) => {
    gl.activeTexture(gl.TEXTURE0 + unit)
    const known = textures.get(sheet)
    if (known) return gl.bindTexture(gl.TEXTURE_2D, known)
    const texture = gl.createTexture()!
    textures.set(sheet, texture)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet.source)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }
  return {
    lost: () => gl.isContextLost(),
    forget: (sheet: Sheet) => { gl.deleteTexture(textures.get(sheet) ?? null); textures.delete(sheet) },
    print(target: HTMLCanvasElement, pose: Pose) {
      const dpr = target.width / pose.width
      if (canvas.width < target.width) canvas.width = target.width
      if (canvas.height < target.height) canvas.height = target.height
      gl.viewport(0, 0, target.width, target.height)
      load(0, pose.now)
      load(1, pose.next)
      gl.uniform2f(place.view, pose.width, pose.height)
      gl.uniform2f(place.from, ...pose.from)
      gl.uniform2f(place.levelsNow, ...pose.now.levels)
      gl.uniform2f(place.levelsNext, ...pose.next.levels)
      gl.uniform1f(place.dpr, dpr)
      gl.uniform1f(place.cell, pose.width < 120 ? 2.2 : pose.width < 200 ? 2.8 : Math.min(4.2, Math.max(3.4, pose.width / 150)))
      gl.uniform1f(place.swap, pose.swap)
      gl.uniform1f(place.open, pose.open)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      const paper = target.getContext('2d')!
      paper.globalCompositeOperation = 'copy'
      paper.drawImage(canvas, 0, canvas.height - target.height, target.width, target.height, 0, 0, target.width, target.height)
    },
  }
}

let shared: ReturnType<typeof makePress> | undefined
const press = () => {
  if (shared === undefined || shared?.lost()) shared = makePress()
  return shared
}

/** The photo small and cropped like its card (object-fit: cover), with its darkest and lightest greys to stretch the print */
function makeSheet(image: HTMLImageElement, ratio: number): Sheet {
  const source = document.createElement('canvas')
  source.width = sheetWidth
  source.height = Math.max(1, Math.round(sheetWidth / ratio))
  const paper = source.getContext('2d', { willReadFrequently: true })!
  const scale = Math.max(source.width / image.naturalWidth, source.height / image.naturalHeight)
  const width = image.naturalWidth * scale, height = image.naturalHeight * scale
  paper.imageSmoothingQuality = 'high'
  paper.drawImage(image, (source.width - width) / 2, (source.height - height) / 2, width, height)
  const { data } = paper.getImageData(0, 0, source.width, source.height)
  const greys: number[] = []
  for (let i = 0; i < data.length; i += 64) greys.push((data[i] * .2126 + data[i + 1] * .7152 + data[i + 2] * .0722) / 255)
  greys.sort((a, b) => a - b)
  const low = greys[Math.floor(greys.length * .03)], high = greys[Math.floor(greys.length * .97)]
  return { source, levels: [low, Math.max(high, low + .25)] }
}

const ease = (t: number) => t * t * (3 - 2 * t)

/**
 * Prints on `canvas` whatever photo `show` is given and opens it from the pointer while the element around it that
 * matches `trigger` is hovered or focused. On touch screens it opens by itself in the middle of the screen, and stays.
 * With `develop` it opens once, slowly, as soon as it is seen (after that many milliseconds), like an instant photo.
 */
export function useHalftone(trigger: string, develop?: number) {
  const canvas = useRef<HTMLCanvasElement>(null)
  // The last photo loaded: one from the browser's cache can arrive before the effect below runs
  const latest = useRef<HTMLImageElement | null>(null)
  const show = useRef<(image: HTMLImageElement) => void>(() => {})

  useEffect(() => {
    const target = canvas.current!, element = target.closest<HTMLElement>(trigger)!
    const once = develop !== undefined
    const touch = window.matchMedia('(hover: none)').matches
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let photo: HTMLImageElement | null = null
    let now: Sheet | null = null, next: Sheet | null = null
    let swap = 0, open = 0, goal = 0, frame = 0, last = 0
    let width = 0, height = 0
    let from: [number, number] = [0, 0]
    let seen = false, timer = 0

    const drop = (sheet: Sheet | null) => { if (sheet) shared?.forget(sheet) }
    const draw = () => {
      if (!now || !width) return
      press()?.print(target, { now, next: next ?? now, swap: ease(swap), open: ease(open), from, width, height })
    }
    const tick = (time: number) => {
      const seconds = Math.min((time - last) / 1000, .05)
      last = time
      open = goal > open ? Math.min(goal, open + seconds / (once ? (touch ? 1.8 : 2.4) : .9)) : Math.max(goal, open - seconds / .6)
      if (next) swap = Math.min(1, swap + seconds / 1.3)
      if (next && swap === 1) { drop(now); now = next; next = null; swap = 0 }
      draw()
      frame = open !== goal || next ? requestAnimationFrame(tick) : 0
      if (once && open === 1) finish()
    }
    // A developed photo needs no dots any more
    const finish = () => { cancelAnimationFrame(frame); frame = 0; drop(now); drop(next); now = next = null; target.style.display = 'none'; target.width = 0 }
    const run = () => {
      if (still) { open = goal; if (next) { drop(now); now = next; next = null } draw(); if (once && open === 1) finish() }
      else if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick) }
    }
    const fit = () => {
      if (!press() || !target.clientWidth) return
      const changed = width !== target.clientWidth || height !== target.clientHeight
      width = target.clientWidth; height = target.clientHeight
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      if (!changed && target.width === Math.round(width * dpr)) return
      target.width = Math.round(width * dpr); target.height = Math.round(height * dpr)
      if (photo) { drop(now); drop(next); now = makeSheet(photo, width / height); next = null; swap = 0; draw() }
    }
    const openAlone = () => { if (now) { from = [width / 2, height / 2]; goal = 1; run() } }
    show.current = (image) => {
      photo = image
      fit()
      if (!width || !press()) return
      if (!now) { now = makeSheet(image, width / height); draw(); if (seen) openAlone(); return }
      if (next) { drop(now); now = next }
      next = makeSheet(image, width / height); swap = 0
      const box = element.getBoundingClientRect()
      // Off screen the new photo is printed at once: nobody would see it change
      if (box.bottom < 0 || box.top > window.innerHeight) { drop(now); now = next; next = null; draw() }
      else run()
    }

    if (latest.current?.isConnected) show.current(latest.current)

    const aim = (event: PointerEvent) => { const box = target.getBoundingClientRect(); from = [event.clientX - box.left, event.clientY - box.top] }
    const enter = (event: PointerEvent) => { if (event.pointerType !== 'mouse') return; if (!open) aim(event); goal = 1; run() }
    const leave = (event: PointerEvent) => { if (event.pointerType !== 'mouse') return; if (open === 1) aim(event); goal = 0; run() }
    const focus = () => { if (!element.matches(':focus-visible')) return; if (!open) from = [width / 2, height / 2]; goal = 1; run() }
    const blur = () => { if (!touch && !element.matches(':hover')) { goal = 0; run() } }
    if (!once) {
      element.addEventListener('pointerenter', enter)
      element.addEventListener('pointerleave', leave)
      element.addEventListener('focus', focus)
      element.addEventListener('blur', blur)
    }
    // A photo still loading when it is seen opens as soon as it arrives
    const watcher = touch || once ? new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      watcher?.disconnect()
      timer = window.setTimeout(() => { seen = true; openAlone() }, once ? (touch ? 350 : develop) : 0)
    }, once ? { threshold: .55 } : { rootMargin: '-46% 0px -46% 0px' }) : null
    watcher?.observe(element)
    const sizes = new ResizeObserver(fit)
    sizes.observe(target)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
      sizes.disconnect(); watcher?.disconnect()
      drop(now); drop(next)
      show.current = () => {}
      element.removeEventListener('pointerenter', enter)
      element.removeEventListener('pointerleave', leave)
      element.removeEventListener('focus', focus)
      element.removeEventListener('blur', blur)
    }
  }, [trigger, develop])

  return { canvas, show: useCallback((image: HTMLImageElement) => { latest.current = image; show.current(image) }, []) }
}

/** An image with its dots on top. Both fill the element around them, which has to be positioned. */
export function DotPhoto({ trigger, develop, ...image }: { trigger: string; develop?: number } & ImgHTMLAttributes<HTMLImageElement>) {
  const { canvas, show } = useHalftone(trigger, develop)
  return <>
    <img alt="" {...image} onLoad={(event) => show(event.currentTarget)} />
    <canvas className="photo-dots" ref={canvas} aria-hidden="true" />
  </>
}
