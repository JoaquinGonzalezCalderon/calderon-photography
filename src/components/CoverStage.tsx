import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import './cover-stage.css'

/*
  The cover in two beats, driven by the scroll. First the work: projects and photos spread over the whole screen with
  the surname in front. Scrolling opens them outward, lifts the surname to the top and brings the portrait up from
  below; only then do the links and the narrator (the `children`) come in. The stage is pinned while that happens.

  The scroll position becomes three 0..1 variables the CSS reads: --open (works leaving), --lift (surname to its
  place) and --rise (portrait coming up).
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
const ARRIVED = 0.6

/** The portrait, held back until it has fully loaded: on a slow connection it would otherwise come up cut in half. */
export function CoverPortrait({ alt }: { alt: string }) {
  const [loaded, setLoaded] = useState(false)
  // A cached picture may be done before React listens for its load event
  const ref = (img: HTMLImageElement | null) => { if (img?.complete && img.naturalWidth) setLoaded(true) }
  return <picture>
    <source srcSet="/areas/portrait-yo2.avif" type="image/avif" />
    <img ref={ref} className={loaded ? 'is-loaded' : undefined} src="/areas/portrait-yo2.webp" alt={alt} width="1239" height="1269" fetchPriority="high" onLoad={() => setLoaded(true)} />
  </picture>
}

export function CoverStage({ ready, works, onOpen, onArrive, children }: {
  ready: boolean
  works: CoverWork[]
  onOpen: (work: CoverWork) => void
  /** Told when the portrait has arrived, and when it leaves again on the way back up */
  onArrive: (arrived: boolean) => void
  children: ReactNode
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [arrived, setArrived] = useState(false)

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
      stage.style.setProperty('--rise', between(t, -0.06, 0.64).toFixed(4))
      setArrived(t > ARRIVED)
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
        {works.map((work, index) => {
          const [x, y, w] = work.wide
          const [tx, ty, tw] = work.tall ?? [0, 0, 0]
          return <li key={work.id} className={work.tall ? undefined : 'is-wide-only'} style={{ '--x': x, '--y': y, '--w': w, '--tx': tx, '--ty': ty, '--tw': tw, '--ratio': work.ratio, '--i': index } as CSSProperties}>
            <a href={work.href} onClick={open(work)}>
              <img src={work.src} srcSet={work.srcSet} sizes={`(max-width: 760px) ${tw || 1}vw, ${w}vw`} alt="" draggable={false} />
              <span>{work.title}</span>
            </a>
          </li>
        })}
      </ul>
      {children}
    </div>
  </div>
}
