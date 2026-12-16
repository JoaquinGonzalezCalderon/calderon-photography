/*
  A drawing turned into a puppet: one picture on a canvas, and a small shader that bends it on every frame, so a face
  can blink, talk or turn without a drawing for each pose. `drawPuppet` sets that up and `animate` runs it only while
  it is on screen. Where WebGL 2 is missing it returns null and the caller keeps showing the plain picture.
*/

const vertex = `#version 300 es
in vec2 at; out vec2 uv;
void main() { uv = vec2(at.x * .5 + .5, .5 - at.y * .5); gl_Position = vec4(at, 0., 1.); }`

// Reads the picture with the sharpness of the screen's own pixels: where a pose cuts the face (lids, lips) the
// automatic choice would blur a line along the cut.
const pick = 'vec4 pick(vec2 at) { vec2 k = view.zw / size; return textureGrad(picture, at, dFdx(uv) * k, dFdy(uv) * k); }\n'

/** `view` is the part of the picture the canvas covers, in picture pixels: it can be larger, to leave room to move */
export function drawPuppet(canvas: HTMLCanvasElement, picture: HTMLImageElement, fragment: string, view: [x: number, y: number, w: number, h: number]) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true })
  if (!gl) return null
  const program = gl.createProgram()!
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, `#version 300 es\nprecision highp float;\nin vec2 uv; out vec4 paint; uniform vec4 view; uniform vec2 size; uniform sampler2D picture;\n${pick}${fragment}`]] as const) {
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
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const places = new Map<string, WebGLUniformLocation | null>()
  const place = (name: string) => { if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name)); return places.get(name)! }
  gl.uniform4f(place('view'), ...view)
  gl.uniform2f(place('size'), picture.naturalWidth, picture.naturalHeight)
  /** Draws one pose. False once the browser has taken the canvas away (it can, to free memory). */
  return (pose: Record<string, number | [number, number]>) => {
    if (gl.isContextLost()) return false
    gl.viewport(0, 0, canvas.width, canvas.height)
    for (const name in pose) {
      const value = pose[name]
      if (typeof value === 'number') gl.uniform1f(place(name), value)
      else gl.uniform2f(place(name), value[0], value[1])
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    return true
  }
}

/** Calls `step` on every frame while `element` is on screen, with the seconds since the last one. Returns how to stop. */
export function animate(element: Element, step: (seconds: number, clock: number) => void) {
  let frame = 0
  let last = 0
  let clock = 0
  const tick = (now: number) => {
    const seconds = Math.min((now - last) / 1000, 0.05)
    last = now
    clock += seconds
    frame = requestAnimationFrame(tick)
    step(seconds, clock)
  }
  const watcher = new IntersectionObserver((entries) => {
    const visible = entries[entries.length - 1].isIntersecting
    if (visible && !frame) { last = performance.now(); frame = requestAnimationFrame(tick) }
    else if (!visible) { cancelAnimationFrame(frame); frame = 0 }
  })
  watcher.observe(element)
  return () => { watcher.disconnect(); cancelAnimationFrame(frame); frame = 0 }
}

/** Values that chase their goals like springs: `bounce` near 0 settles straight, near 1 keeps wobbling. */
export function springs<Name extends string>(setup: Record<Name, [speed: number, bounce: number]>) {
  const names = Object.keys(setup) as Name[]
  const make = () => Object.fromEntries(names.map((name) => [name, 0])) as Record<Name, number>
  const now = make(), goal = make(), push = make()
  const step = (seconds: number) => {
    // Small fixed steps, so a slow phone gets the same movement as a fast screen
    const rounds = Math.max(1, Math.ceil(seconds / 0.008))
    const dt = seconds / rounds
    for (let i = 0; i < rounds; i++) for (const name of names) {
      const [speed, bounce] = setup[name]
      push[name] += ((goal[name] - now[name]) * speed * speed - push[name] * 2 * speed * (1 - bounce)) * dt
      now[name] += push[name] * dt
    }
  }
  return { now, goal, push, step }
}

export const clampTo = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value))
export const between = (from: number, to: number) => from + Math.random() * (to - from)
