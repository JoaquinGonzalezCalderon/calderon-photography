import { useEffect, useRef, type ReactNode } from 'react'
import './photo-trail.css'

/*
  Photos that pop up along the pointer's path, after React Bits' ImageTrail (reactbits.dev, MIT + Commons Clause),
  redrawn with the browser's own animations. On touch screens they cross once from side to side. They are decoration.
*/
export function PhotoTrail({ photos, wide, children }: { photos: string[]; /** Screenshots instead of photos: wider than tall */ wide?: boolean; children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = area.current!
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const images = [...element.querySelectorAll<HTMLImageElement>('.photo-trail img')]
    let turn = 0, last: [number, number] | null = null

    // The photos download when they are first needed, not with the page
    const fetchAll = () => images.forEach((image) => { if (!image.src) image.src = image.dataset.src! })
    const pop = (x: number, y: number, dx: number, dy: number) => {
      const image = images[turn % images.length]
      if (!image.complete || !image.naturalWidth) return
      image.style.zIndex = String(++turn)
      // Kept over the title, so no photo covers the text beside it
      const half = image.offsetWidth / 2 - 24
      x = Math.min(element.clientWidth - half, Math.max(half, x))
      const tilt = (Math.random() - .5) * 16
      const at = (left: number, top: number, scale: number, angle: number) => `translate(${left}px, ${top}px) translate(-50%, -50%) rotate(${angle}deg) scale(${scale})`
      image.getAnimations().forEach((animation) => animation.cancel())
      image.animate([
        { transform: at(x - dx * .6, y - dy * .6, .55, tilt * 1.8), opacity: 0, easing: 'cubic-bezier(.16, 1, .3, 1)' },
        { transform: at(x, y, 1, tilt), opacity: 1, offset: .38 },
        { transform: at(Math.min(element.clientWidth - half, x + dx * .12), y + dy * .12, 1, tilt), opacity: 1, offset: .66, easing: 'cubic-bezier(.65, 0, .35, 1)' },
        { transform: at(x + dx * .3, y + dy * .3 + 24, .7, tilt * .4), opacity: 0 },
      ], { duration: 1250 })
    }

    const enter = (event: PointerEvent) => { if (event.pointerType === 'mouse') { fetchAll(); last = null } }
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      const box = element.getBoundingClientRect()
      const x = event.clientX - box.left, y = event.clientY - box.top
      if (!last) { fetchAll(); last = [x, y]; return }
      const dx = x - last[0], dy = y - last[1]
      if (Math.hypot(dx, dy) < box.width * .085) return
      pop(x, y, dx, dy)
      last = [x, y]
    }
    element.addEventListener('pointerenter', enter)
    element.addEventListener('pointermove', move)

    const timers: number[] = []
    if (window.matchMedia('(hover: none)').matches) timers.push(window.setTimeout(() => {
      fetchAll()
      const steps = 7
      Promise.all(images.slice(0, steps).map((image) => image.decode().catch(() => {}))).then(() => {
        const { width, height } = element.getBoundingClientRect()
        for (let step = 0; step < steps; step++) timers.push(window.setTimeout(() => pop(width * (.1 + step * .8 / (steps - 1)), height * (step % 2 ? .56 : .36), width * .13, 0), step * 130))
      })
    }, 1300))
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer))
      element.removeEventListener('pointerenter', enter)
      element.removeEventListener('pointermove', move)
    }
  }, [photos])

  return <div className="photo-trail-area" ref={area}>
    {children}
    <div className={wide ? 'photo-trail is-wide' : 'photo-trail'} aria-hidden="true">{photos.map((src) => <img key={src} data-src={src} alt="" decoding="async" />)}</div>
  </div>
}
