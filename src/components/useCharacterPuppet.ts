import { useEffect, useRef, useState } from 'react'
import { animate, between, clampTo, drawPuppet, springs } from './puppet'

/*
  The narrator's face as a puppet. Its picture (joaquin-rig.webp, 480 x 600) has the face without pupils or mouth in
  the top 480 pixels and, in a strip below, the openings of the eyes and both mouths. The shader bends the face and
  paints those parts on it, so looking around, blinking and talking are continuous instead of a change of drawing.
*/
const fragment = `
uniform vec2 turn, gaze, voice; uniform float shut, browL, browR, hair, time, lip;
float bump(vec2 q, vec2 c, vec2 r) { q = (q - c) / r; return exp(-dot(q, q)); }
float box(float v, float from, float to, float soft) { return smoothstep(from - soft, from, v) * smoothstep(to + soft, to, v); }
// Where each upper lid rests and where the lower one is
float lidL(float x) { return 250. + (x - 130.) * .217; }
float lidR(float x) { float t = (345. - x) / 77.; return 265.5 + t * t * 8.5; }
float low(float x, float c, float bottom) { float t = clamp((x - c) / 46., -1., 1.); t *= t; return bottom - 4.5 * t - 12.5 * t * t * t * t; }

vec2 bend(vec2 q) {
  vec2 e = (q - vec2(240., 292.)) / vec2(152., 165.), d = vec2(0.);
  // The face is a dome: the middle travels, the outline doesn't, and the ears go the other way
  d += turn * (30. * max(0., 1. - dot(e, e)) + 6. * bump(q, vec2(237., 300.), vec2(40., 40.)));
  d.x -= turn.x * 7. * (bump(q, vec2(88., 305.), vec2(40., 60.)) + bump(q, vec2(392., 310.), vec2(40., 60.)));
  float lipAt = bump(q, vec2(243., 327.), vec2(80., 17.));
  d += vec2(lip * 7., -voice.x * 5. + lip * (q.x - 243.) * -.07) * lipAt;
  // Jaw
  d.y += voice.x * 9. * smoothstep(345., 415., q.y) * box(q.x, 190., 290., 70.);
  float top = smoothstep(190., 30., q.y);
  d += vec2(hair * 15. + sin(time * 2.2 + q.x * .02) * 2.4, sin(time * 3. + q.x * .035) * 1.6) * top * top;
  return d;
}

// A brow moves whole between the fringe and the lid's line; only the white on both sides of it gives way
float brow(float y, float top, float bottom, float line, float lift) {
  float fringe = top - 18.;
  if (y <= fringe || y >= line) return y;
  if (y < top - lift) return fringe + (y - fringe) * 18. / (18. - lift);
  if (y < bottom - lift) return y + lift;
  return bottom + (y - bottom + lift) * (line - bottom) / (line - bottom + lift);
}

float close(float y, float up, float down, float amount) {
  // The lid's own line comes down whole; the skin above it stretches to follow
  float drop = max(0., down - up) * amount, start = up - 13.;
  if (y <= start || y > up + drop + 7.) return y;
  if (y > up + drop - 6.) return y - drop;
  return start + (y - start) * (up - 6. - start) / (up + drop - 6. - start);
}

float eye(vec2 p, vec2 c, float r) {
  float iris = smoothstep(r + .8, r - .8, length(p - c));
  float tone = mix(.3, .12, smoothstep(-r, r, p.y - c.y));
  tone = mix(tone, .05, smoothstep(r * .5, r * .5 - 1.5, length(p - c)));
  tone = mix(tone, .85, smoothstep(4.4, 3., length(p - c - vec2(7., 2.))));
  return mix(1., tone / .85, iris);
}

float part(vec2 at) { return pick(at / size).r; }

void main() {
  vec2 p = view.xy + uv * view.zw, q = p;
  for (int i = 0; i < 6; i++) q = p - bend(q);
  if (q.x < 244.) q.y = brow(q.y, 207., lidL(q.x) - 11.5, lidL(q.x) - 6., browL * box(q.x, 140., 233., 9.));
  else q.y = brow(q.y, 216., lidR(q.x) - 10., lidR(q.x) - 4., browR * box(q.x, 255., 360., 9.));
  vec2 skin = q;
  if (q.x > 121. && q.x < 226.) skin.y = close(q.y, lidL(q.x), low(q.x, 178., 288.), shut);
  if (q.x > 262. && q.x < 366.) skin.y = close(q.y, lidR(q.x), low(q.x, 314., 297.), shut);
  vec2 at = skin / size;
  paint = skin.x < 0. || skin.y < 0. || skin.x > 480. || skin.y > 479. ? vec4(0.) : pick(at);
  // Pupils, only inside the openings and under the lids
  if (q.x > 126. && q.x < 369. && q.y > 241. && q.y < 299.) {
    float inside = part(q + vec2(-120., 255.));
    float lidLine = q.x < 244. ? lidL(q.x) + 3. + max(0., low(q.x, 178., 288.) - lidL(q.x)) * shut : lidR(q.x) + 2. + max(0., low(q.x, 314., 297.) - lidR(q.x)) * shut;
    inside *= smoothstep(lidLine - .7, lidLine + .7, q.y);
    paint.rgb *= mix(1., min(eye(q, vec2(186.5, 264.) + gaze, 20.), eye(q, vec2(303., 270.) + gaze, 20.)), inside);
  }
  // Mouth: the closed line turns into the open one, which grows with the voice; voice is how open and how wide
  float open = voice.x, speak = smoothstep(.1, .17, open);
  vec2 m = (q - vec2(242., 326.)) / vec2(voice.y, 1.) - vec2(lip * 4., 0.);
  vec2 closed = m + vec2(242., 326.);
  closed.y += lip * (closed.x - 242.) * .1;
  if (closed.x > 199. && closed.x < 291. && closed.y > 329. && closed.y < 351.) paint.rgb *= mix(1., part(closed + vec2(64., 167.)), 1. - speak);
  vec2 opened = vec2(m.x + 239., 322. + (m.y + 4. * open - 8. * (1. - open)) / max(open, .08));
  if (opened.x > 195. && opened.x < 283. && opened.y > 320. && opened.y < 374.) paint.rgb *= mix(1., part(opened + vec2(176., 176.)), speak);
}`

/** Room around the drawing for the swings; matched by the canvas's inset in home.css */
const ROOM = 30
type Part = 'turnX' | 'turnY' | 'gazeX' | 'gazeY' | 'shut' | 'browL' | 'browR' | 'open' | 'wide' | 'lip' | 'hair' | 'lean' | 'squash'

/** Mouth per sound: [how open, how wide]. Letters not listed keep it half closed. */
const mouths: Record<string, [number, number]> = {
  a: [1, 1], á: [1, 1], ã: [0.9, 1], e: [0.62, 1.12], é: [0.7, 1.12], ê: [0.6, 1.1], i: [0.42, 1.18], í: [0.46, 1.18], y: [0.4, 1.12],
  o: [0.86, 0.74], ó: [0.92, 0.74], õ: [0.8, 0.74], u: [0.5, 0.6], ú: [0.54, 0.6], w: [0.4, 0.6],
  m: [0, 0.96], b: [0, 0.96], p: [0, 0.96], f: [0.12, 1], v: [0.12, 1], s: [0.22, 1.1], z: [0.22, 1.1], l: [0.36, 1], r: [0.3, 0.96],
  ' ': [0.08, 1],
}
const mouthFor = (char: string): [number, number] => mouths[char.toLowerCase()] ?? (/\p{Script=Han}/u.test(char) ? [between(0.35, 1), between(0.7, 1.15)] : /\p{L}/u.test(char) ? [0.26, 1] : [0, 1])

export function useCharacterPuppet(ready: boolean, talking: { readonly current: boolean }) {
  const body = useRef<HTMLSpanElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [picture, setPicture] = useState<HTMLImageElement | null>(null)
  const [live, setLive] = useState(false)
  const rig = useRef(springs<Part>({
    turnX: [10, 0.35], turnY: [10, 0.35], gazeX: [24, 0.2], gazeY: [24, 0.2], shut: [52, 0.1], browL: [19, 0.5], browR: [19, 0.5],
    open: [42, 0.25], wide: [34, 0.25], lip: [18, 0.55], hair: [11, 0.72], lean: [10, 0.6], squash: [17, 0.7],
  }))
  const air = useRef({ height: 0, speed: 0 })

  useEffect(() => {
    if (!ready || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const image = new Image()
    image.onload = () => setPicture(image)
    image.src = '/areas/joaquin-rig.webp'
    return () => { image.onload = null }
  }, [ready])

  useEffect(() => {
    const element = body.current, surface = canvas.current
    if (!picture || !element || !surface) return
    // Twice the size it is shown at, so the thin lines stay smooth when the browser shrinks it
    const side = Math.min(720, Math.ceil(element.offsetWidth * 1.125 * Math.min(3, devicePixelRatio) * 2))
    surface.width = surface.height = side
    const draw = drawPuppet(surface, picture, fragment, [-ROOM, -ROOM, 480 + ROOM * 2, 480 + ROOM * 2])
    if (!draw) return
    const { now, goal, push, step } = rig.current
    let pointer: { x: number; y: number } | null = null
    let nextLook = 0, nextBlink = 1.6, blinkEnds = 0, nextMood = 4, moodEnds = 0
    const onMove = (event: PointerEvent) => { pointer = { x: event.clientX, y: event.clientY } }
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches
    if (fine) window.addEventListener('pointermove', onMove)

    const stop = animate(element, (seconds, clock) => {
      // Looks at the pointer; without one, around, and at the visitor while it talks
      if (pointer) {
        const box = element.parentElement!.getBoundingClientRect()
        const dx = pointer.x - box.left - box.width / 2, dy = pointer.y - box.top - box.height / 2
        const reach = Math.hypot(dx, dy) || 1, pull = Math.min(1, reach / 260) * (talking.current ? 0.55 : 1)
        goal.turnX = goal.gazeX = (dx / reach) * pull
        goal.turnY = goal.gazeY = (dy / reach) * pull
      } else if (clock > nextLook) {
        const calm = talking.current ? 0.3 : 1
        goal.gazeX = between(-1, 1) * calm; goal.gazeY = between(-0.8, 0.8) * calm
        goal.turnX = goal.gazeX * 0.9; goal.turnY = goal.gazeY * 0.8
        nextLook = clock + between(1, 2.4)
      }
      if (clock > nextBlink) { goal.shut = 1; blinkEnds = clock + 0.1; nextBlink = clock + (Math.random() < 0.22 ? 0.32 : between(1.8, 4.6)) }
      if (clock > blinkEnds) goal.shut = 0
      // Now and then, a lifted brow or a wiggle of the moustache
      if (clock > nextMood) {
        const left = Math.random() < 0.5, high = between(6, 9)
        goal.browL = left ? high : -2; goal.browR = left ? -2 : high
        goal.lip = Math.random() < 0.6 ? (left ? -1 : 1) : 0
        moodEnds = clock + between(0.7, 1.3); nextMood = moodEnds + between(2.5, 5)
      } else if (clock > moodEnds) {
        goal.lip = 0
        // Brows follow the voice
        goal.browL = goal.browR = talking.current ? goal.open * 6 : 0
      }
      goal.hair = clampTo(-push.turnX * 0.2 - air.current.speed * 0.0016, 1.6)

      // Jump: up, down, and a squash when it lands
      const jump = air.current
      if (jump.height < 0 || jump.speed < 0) {
        jump.speed += 1500 * seconds; jump.height += jump.speed * seconds
        if (jump.height >= 0) { push.squash -= Math.min(5, jump.speed * 0.012); jump.height = 0; jump.speed = jump.speed > 170 ? -jump.speed * 0.36 : 0 }
      }
      step(seconds)
      const alive = draw({
        turn: [now.turnX, now.turnY * 0.8], gaze: [now.gazeX * 11, now.gazeY * 6], voice: [clampTo(Math.max(0, now.open), 1.1), 1 + now.wide], shut: clampTo(Math.max(0, now.shut), 1),
        browL: Math.max(-4, Math.min(10, now.browL)), browR: Math.max(-4, Math.min(10, now.browR)), hair: now.hair, lip: now.lip, time: clock,
      })
      const beat = talking.current ? Math.sin(clock * 8) : 0, breath = Math.sin(clock * 1.9)
      const stretch = now.squash + breath * 0.014 + now.open * 0.035 + clampTo(-jump.speed * 0.0002, 0.08)
      element.style.transform = `translate(${(now.turnX * 4).toFixed(2)}%, ${(jump.height + now.turnY * 4 - breath).toFixed(2)}px) rotate(${(now.turnX * 8 + now.lean + beat * 1.8).toFixed(2)}deg) scale(${(1 - stretch * 0.8).toFixed(4)}, ${(1 + stretch).toFixed(4)})`
      element.parentElement!.style.setProperty('--air', Math.min(1, -jump.height / 34).toFixed(3))
      setLive(alive)
    })
    return () => { stop(); window.removeEventListener('pointermove', onMove); element.style.transform = '' }
  }, [picture])

  /** Shapes the mouth for a letter; an empty one closes it */
  const pronounce = (char: string) => {
    const [open, wide] = mouthFor(char)
    rig.current.goal.open = open
    rig.current.goal.wide = wide - 1
  }
  const hop = () => { air.current.speed = -330; rig.current.push.lean += (Math.random() < 0.5 ? -1 : 1) * 110 }

  return { body, canvas, live, pronounce, hop }
}
