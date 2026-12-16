import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { useHeadPuppet } from './useHeadPuppet'
import './cover-stage.css'

/*
  The cover in two beats, driven by the scroll. First the work: projects and photos spread over the whole screen with
  the surname in front. Scrolling opens them outward, lifts the surname to the top and zooms the head in from the
  middle; then it steps aside and the facts, the links and the narrator (the `children`) come in. The stage is pinned
  while that happens.

  The scroll position becomes three 0..1 variables the CSS reads: --open (works leaving), --lift (surname to its
  place) and --rise (the head zooming in).
*/

export type CoverWork = {
  id: string
  title: string
  href: string
  src: string
  srcSet?: string
  /** width / height of the crop */
  ratio: number
  /** left and top in % of the stage, width in vw */
  wide: [x: number, y: number, w: number]
  /** Same for phones; without it the piece is left out there */
  tall?: [x: number, y: number, w: number]
}

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const ease = (value: number) => value * value * (3 - 2 * value)
/** Progress of `t` between two points, eased at both ends */
const between = (t: number, from: number, to: number) => ease(clamp((t - from) / (to - from)))
/** From here on the portrait counts as arrived */
const ARRIVED = 0.7

/** Whether an image has settled: fully loaded, or failed. Also catches cached ones that finish before React listens. */
function useSettled(onSettled?: () => void) {
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading')
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => { if (ref.current?.complete && ref.current.naturalWidth) setState('loaded') }, [])
  useEffect(() => { if (state !== 'loading') onSettled?.() }, [state])
  return { loaded: state === 'loaded', img: { ref, onLoad: () => setState('loaded'), onError: () => setState('failed') } }
}

/** The portrait, held back until it has fully loaded: on a slow connection it would otherwise come up cut in half.
    Once it is there the canvas takes over and the photo comes alive (see useHeadPuppet.ts). */
export function CoverPortrait({ alt, caption, onSettled }: { alt: string; caption: string; onSettled: () => void }) {
  const { loaded, img } = useSettled(onSettled)
  const { figure, canvas, live } = useHeadPuppet(loaded)
  return <figure className={live ? 'is-live' : undefined} ref={figure}>
    <picture>
      <source srcSet="/areas/portrait-head.avif" type="image/avif" />
      <img {...img} className={loaded ? 'is-loaded' : undefined} src="/areas/portrait-head.webp" alt={alt} width="600" height="810" fetchPriority="high" />
    </picture>
    <canvas ref={canvas} aria-hidden="true" />
    <figcaption>{caption}</figcaption>
  </figure>
}

/** One piece of the wall. It comes in when its picture is ready, so a slow connection never shows empty boxes. */
function WorkPiece({ work, index, onOpen, onSettled }: { work: CoverWork; index: number; onOpen: (event: MouseEvent<HTMLAnchorElement>) => void; onSettled: () => void }) {
  const { loaded, img } = useSettled(onSettled)
  const [x, y, w] = work.wide
  const [tx, ty, tw] = work.tall ?? [0, 0, 0]
  return <li className={loaded ? 'is-loaded' : undefined} style={{ '--x': x, '--y': y, '--w': w, '--tx': tx, '--ty': ty, '--tw': tw, '--ratio': work.ratio, '--i': index } as CSSProperties}>
    <a href={work.href} onClick={onOpen}>
      {/* Phones declare a little less than the real width: the small file is plenty there and a quarter of the weight */}
      <img {...img} src={work.src} srcSet={work.srcSet} sizes={`(max-width: 760px) ${Math.round(tw * 0.8)}vw, ${w}vw`} alt={work.title} fetchPriority="high" draggable={false} />
      <span aria-hidden="true">{work.title}</span>
    </a>
  </li>
}

/** Follows a media query */
function useMedia(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const update = () => setMatches(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [query])
  return matches
}

export function CoverStage({ ready, works, onOpen, onArrive, onWorksLoaded, children }: {
  ready: boolean
  works: CoverWork[]
  onOpen: (work: CoverWork) => void
  /** Told when the portrait has arrived, and when it leaves again on the way back up */
  onArrive: (arrived: boolean) => void
  /** The wall is complete, or the visitor is already scrolling past it: whatever comes next may start loading */
  onWorksLoaded: () => void
  children: ReactNode
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [arrived, setArrived] = useState(false)
  // Only what this screen shows gets downloaded: phones have fewer pieces, and without motion there is no wall
  const isPhone = useMedia('(max-width: 760px)')
  const isStill = useMedia('(prefers-reduced-motion: reduce)')
  const shown = isStill ? [] : isPhone ? works.filter((work) => work.tall) : works
  const settled = useRef(new Set<string>())
  const [moving, setMoving] = useState(false)
  const [settledCount, setSettledCount] = useState(0)
  const settle = (id: string) => { settled.current.add(id); setSettledCount(settled.current.size) }
  const worksLoaded = moving || shown.every((work) => settled.current.has(work.id))
  useEffect(() => { if (worksLoaded) onWorksLoaded() }, [worksLoaded, settledCount])

  useEffect(() => { onArrive(arrived) }, [arrived, onArrive])

  useEffect(() => {
    const stage = stageRef.current
    const pin = stage?.firstElementChild as HTMLElement | null
    if (!stage || !pin) return
    // Without motion the cover is simply there, already composed
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setArrived(true); return }
    let frame = 0
    let current = -1
    const target = () => {
      const run = stage.offsetHeight - pin.offsetHeight
      const top = parseFloat(getComputedStyle(pin).top) || 0
      return run > 0 ? clamp((top - stage.getBoundingClientRect().top) / run) : 1
    }
    const apply = (t: number) => {
      stage.style.setProperty('--open', between(t, 0, 0.72).toFixed(4))
      stage.style.setProperty('--lift', between(t, 0.04, 0.56).toFixed(4))
      stage.style.setProperty('--rise', between(t, 0.06, 0.7).toFixed(4))
      setArrived(t > ARRIVED)
      if (t > 0) setMoving(true)
    }
    const tick = () => {
      frame = 0
      // An open album pins the body, which would read as "back at the top"
      if (document.body.classList.contains('album-is-open')) return
      const goal = target()
      // Eases toward the scroll so a mouse wheel's steps don't show
      current = current < 0 || Math.abs(goal - current) < 0.0006 ? goal : current + (goal - current) * 0.2
      apply(current)
      if (current !== goal) frame = requestAnimationFrame(tick)
    }
    const wake = () => { if (!frame) frame = requestAnimationFrame(tick) }
    tick()
    window.addEventListener('scroll', wake, { passive: true })
    window.addEventListener('resize', wake)
    return () => { window.removeEventListener('scroll', wake); window.removeEventListener('resize', wake); cancelAnimationFrame(frame) }
  }, [])

  const open = (work: CoverWork) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
    event.preventDefault()
    onOpen(work)
  }

  return <div className={`cover-stage${ready ? ' is-ready' : ''}${arrived ? ' is-arrived' : ''}`} ref={stageRef}>
    <div className="cover-pin">
      <ul className="cover-works" inert={arrived}>
        {shown.map((work, index) => <WorkPiece key={work.id} work={work} index={index} onOpen={open(work)} onSettled={() => settle(work.id)} />)}
      </ul>
      {children}
    </div>
  </div>
}
