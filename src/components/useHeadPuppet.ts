import { useEffect, useRef, useState } from 'react'
import { animate, between, clampTo, drawPuppet, springs } from './puppet'

/*
  The cover's portrait as a paper-cut cartoon. It never stays still: it sways and squashes, follows the pointer, blinks,
  lifts a brow, wiggles the moustache and drops its jaw. The plain photo stays underneath for browsers without WebGL 2
  and for anyone who asked for less motion.

  The shader works in the photo's own pixels (600 x 810). It goes from the screen back to the photo: first it undoes the
  soft bends (turn, brows, moustache, hair), then the two cuts, the jaw and the eyelids.
*/
const fragment = `
uniform vec2 turn, gaze; uniform float lidL, lidR, browL, browR, jaw, lip, hair, time;
float bump(vec2 q, vec2 c, vec2 r) { q = (q - c) / r; return exp(-dot(q, q)); }

vec2 bend(vec2 q) {
  vec2 d = vec2(0.), e = (q - vec2(302., 430.)) / vec2(262., 380.);
  // The face is a dome: the middle travels, the outline doesn't
  d += turn * (48. * max(0., 1. - dot(e, e)) + 14. * bump(q, vec2(302., 425.), vec2(74., 70.)));
  d.y -= browL * 24. * bump(q, vec2(180., 256.), vec2(92., 40.)) + browR * 24. * bump(q, vec2(425., 252.), vec2(92., 40.));
  d += gaze * vec2(7., 2.) * (bump(q, vec2(184., 350.), vec2(38., 11.)) + bump(q, vec2(424., 343.), vec2(38., 11.)));
  // The moustache swings as one piece and its ends curl the opposite way
  d.x += lip * 18. * bump(q, vec2(310., 510.), vec2(130., 52.));
  d.y += lip * 19. * (bump(q, vec2(180., 535.), vec2(52., 46.)) - bump(q, vec2(440., 535.), vec2(52., 46.)));
  float top = smoothstep(215., 0., q.y);
  d += vec2(hair * 26. + sin(time * 2.3 + q.x * .018) * 3., sin(time * 3.1 + q.x * .03) * 2.) * top * top;
  return d;
}

// One eyelid, as a curve over the eye: where it rests, where the lower lid is, and how far down it has come
vec2 lid(vec2 q, float x, vec3 rest, vec3 low, float shut, inout float ink) {
  float t = (q.x - x) / 60.;
  if (shut < .01 || abs(t) > 1.12) return q;
  float s = clamp(t, -1., 1.);
  float up = dot(rest, vec3(1., s, s * s)) - 5., edge = mix(up, dot(low, vec3(1., s, s * s)) + 1., shut);
  float start = up - 44.;
  ink = max(ink, smoothstep(3.6, 1.6, abs(q.y - edge)) * smoothstep(1.08, .85, abs(t)) * smoothstep(0., .25, shut));
  if (q.y > start && q.y < edge) q.y = start + (q.y - start) * (up - start) / (edge - start);
  return q;
}

void main() {
  vec2 p = view.xy + uv * view.zw, q = p;
  for (int i = 0; i < 8; i++) q = p - bend(q);
  float ink = 0.;
  // Jaw: everything under the line between the lips drops; the gap it leaves is the open mouth
  float x = (q.x - 318.) / 104., seam = 532. + 34. * x * x, open = jaw * sqrt(max(0., 1. - x * x));
  float above = q.y, below = q.y;
  for (int i = 0; i < 4; i++) {
    float fall = smoothstep(500., 730., above); above = q.y - jaw * fall;
    below = q.y - max(open, jaw * smoothstep(500., 730., below));
  }
  bool mouth = open > .4 && above > seam && below < seam;
  q.y = above < seam || open < .4 ? above : below;
  q = lid(q, 180., vec3(339., -12., 10.5), vec3(361., -11., -10.), lidL, ink);
  q = lid(q, 422., vec3(328.5, 7., 15.5), vec3(360., 6., -13.), lidR, ink);
  vec2 at = q / size;
  paint = any(lessThan(at, vec2(0.))) || any(greaterThan(at, vec2(1.))) ? vec4(0.) : pick(at);
  if (mouth) paint.rgb = vec3(.035) * paint.a;
  paint.rgb *= 1. - ink * .95;
}`

/** Room around the photo for the swings, in its own pixels; matched by the canvas's inset in cover-stage.css */
const ROOM = 48, WIDE = 600 + ROOM * 2, TALL = 810 + ROOM * 2
type Part = 'turnX' | 'turnY' | 'gazeX' | 'gazeY' | 'lidL' | 'lidR' | 'browL' | 'browR' | 'jaw' | 'lip' | 'hair' | 'lean' | 'squash' | 'hop'
type Beat = [after: number, part: Part, goal: number]

/** What it does on its own: lists of [seconds from the start, part, goal] */
const blink: Beat[] = [[0, 'lidL', 1], [0, 'lidR', 1], [0.11, 'lidL', 0], [0.11, 'lidR', 0]]
const acts: Beat[][] = [
  [...blink, [0.28, 'lidL', 1], [0.28, 'lidR', 1], [0.38, 'lidL', 0], [0.38, 'lidR', 0]],
  // One brow up, unconvinced
  [[0, 'browR', 1.25], [0, 'browL', -0.45], [0, 'lidL', 0.4], [0, 'lean', 4], [1.3, 'browR', 0], [1.3, 'browL', 0], [1.3, 'lidL', 0], [1.3, 'lean', 0]],
  // Moustache wiggle
  [[0, 'lip', 1], [0.18, 'lip', -1], [0.36, 'lip', 1], [0.54, 'lip', -0.8], [0.74, 'lip', 0]],
  // Surprise
  [[0, 'squash', -0.05], [0.14, 'squash', 0.06], [0.14, 'jaw', 58], [0.14, 'browL', 1.2], [0.14, 'browR', 1.2], [0.14, 'hop', -16], [0.8, 'jaw', 0], [0.8, 'hop', 0], [0.8, 'squash', 0], [0.95, 'browL', 0], [0.95, 'browR', 0]],
  // Chewing it over
  [[0, 'jaw', 13], [0, 'lip', 0.45], [0.2, 'jaw', 0], [0.4, 'jaw', 15], [0.4, 'lip', -0.45], [0.6, 'jaw', 0], [0.8, 'jaw', 11], [0.8, 'lip', 0.4], [1, 'jaw', 0], [1, 'lip', 0]],
  // Wink
  [[0, 'lidR', 1], [0, 'browR', -0.5], [0, 'browL', 0.8], [0, 'lip', 0.7], [0, 'lean', -5], [0.5, 'lidR', 0], [0.5, 'browR', 0], [0.6, 'browL', 0], [0.6, 'lip', 0], [0.6, 'lean', 0]],
]

/** `ready` once the photo inside the figure has loaded */
export function useHeadPuppet(ready: boolean) {
  const figure = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [live, setLive] = useState(false)

  useEffect(() => {
    const rig = figure.current, holder = rig?.parentElement, picture = rig?.querySelector('img'), surface = canvas.current
    if (!ready || !rig || !holder || !picture || !surface) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const draw = drawPuppet(surface, picture, fragment, [-ROOM, -ROOM, WIDE, TALL])
    if (!draw) return

    const body = springs<Part>({
      turnX: [9, 0.25], turnY: [9, 0.25], gazeX: [22, 0.2], gazeY: [22, 0.2], lidL: [48, 0.1], lidR: [48, 0.1], browL: [17, 0.5], browR: [17, 0.5],
      jaw: [19, 0.45], lip: [17, 0.55], hair: [10, 0.72], lean: [8, 0.65], squash: [15, 0.65], hop: [13, 0.6],
    })
    const { now, goal } = body
    let queue: Beat[] = []
    let nextBlink = 1.5, nextAct = 1.2, nextLook = 0, lastAct = -1, drawn = false
    let pointer: { x: number; y: number } | null = null
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches
    const onMove = (event: PointerEvent) => { pointer = { x: event.clientX, y: event.clientY } }
    if (fine) window.addEventListener('pointermove', onMove)
    let before = holder.getBoundingClientRect()

    const stop = animate(holder, (seconds, clock) => {
      const box = holder.getBoundingClientRect()
      // The scroll's zoom and the step aside drag it along: it leans back, stretches and its hair lags behind
      const speed = seconds ? (box.left + box.width / 2 - before.left - before.width / 2) / seconds / box.width : 0
      const growth = seconds ? (box.width - before.width) / seconds / box.width : 0
      before = box
      // Still too small to be seen
      if (box.width < holder.offsetWidth * 0.15 && drawn) return

      for (const beat of queue) if ((beat[0] -= seconds) <= 0) goal[beat[1]] = beat[2]
      queue = queue.filter((beat) => beat[0] > 0)
      if (clock > nextAct && !queue.length) {
        let pick = Math.floor(Math.random() * acts.length)
        if (pick === lastAct) pick = (pick + 1) % acts.length
        lastAct = pick
        queue = acts[pick].map((beat) => [...beat])
        nextAct = clock + between(2.2, 3.8)
        nextBlink = Math.max(nextBlink, clock + 1.8)
      }
      if (clock > nextBlink && !queue.length) { queue = blink.map((beat) => [...beat]); nextBlink = clock + between(2, 4.5) }

      if (pointer) {
        goal.turnX = goal.gazeX = clampTo((pointer.x - box.left - box.width / 2) / (innerWidth * 0.4), 1)
        goal.turnY = goal.gazeY = clampTo((pointer.y - box.top - box.height * 0.45) / (innerHeight * 0.5), 1)
      } else if (clock > nextLook) {
        goal.turnX = goal.gazeX = between(-1, 1)
        goal.turnY = goal.gazeY = between(-0.7, 0.7)
        nextLook = clock + between(1.1, 2.6)
      }
      goal.hair = clampTo(-speed * 1.2 - body.push.turnX * 0.16, 2)
      body.step(seconds)

      // Drawn at about the size it is seen: shrinking a full-size canvas would turn the print's dots into waves
      const shown = box.width * WIDE / 600 * devicePixelRatio, wide = Math.min(WIDE, Math.ceil(shown / 48) * 48)
      if (surface.width !== wide) { surface.width = wide; surface.height = Math.round(wide * TALL / WIDE) }
      drawn = draw({
        turn: [now.turnX, now.turnY], gaze: [now.gazeX, now.gazeY], lidL: clampTo(Math.max(0, now.lidL), 1), lidR: clampTo(Math.max(0, now.lidR), 1),
        browL: now.browL, browR: now.browR, jaw: Math.max(0, now.jaw), lip: now.lip, hair: now.hair, time: clock,
      })
      const stretch = now.squash + clampTo(growth * 0.03, 0.08) + Math.sin(clock * 2.6) * 0.02
      rig.style.transform = `translateY(${(Math.sin(clock * 2.6) * -1.4 + now.hop / 8.1).toFixed(3)}%) rotate(${(Math.sin(clock * 1.3) * 3 + now.turnX * 3.5 + now.lean + clampTo(speed * -7, 14)).toFixed(3)}deg) scale(${(1 - stretch * 0.8).toFixed(4)}, ${(1 + stretch).toFixed(4)})`
      // The words ride on the forehead: the same turn the shader gives that spot
      rig.style.setProperty('--ride', `${(now.turnX * 33).toFixed(2)} `)
      rig.style.setProperty('--ride-y', `${(now.turnY * 33 - (now.browL + now.browR) * 2).toFixed(2)} `)
      setLive(drawn)
    })
    return () => { stop(); window.removeEventListener('pointermove', onMove); rig.style.transform = '' }
  }, [ready])

  return { figure, canvas, live }
}
