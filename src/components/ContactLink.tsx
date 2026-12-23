import type { PointerEvent, ReactNode } from 'react'
import './contact-band.css'

/*
  A contact row that fills with a moving band of text, after React Bits' FlowingMenu (reactbits.dev, MIT + Commons
  Clause), redrawn in CSS. The band comes in from the edge the pointer crossed and leaves through the one it exits by.
*/
export function ContactLink({ label, value, href, call, children }: { label: string; value: string; href: string; /** Short invitation that alternates with the value in the band */ call: string; children: ReactNode }) {
  const cross = (over: boolean) => (event: PointerEvent<HTMLAnchorElement>) => {
    if (event.pointerType !== 'mouse') return
    const row = event.currentTarget, box = row.getBoundingClientRect()
    const edge = event.clientY < box.top + box.height / 2 ? '-101%' : '101%'
    if (over) {
      // Placed at its edge without a transition first, so it never slides in from where it last left
      row.classList.add('is-placing')
      row.style.setProperty('--edge', edge)
      void row.offsetWidth
      row.classList.remove('is-placing')
    } else row.style.setProperty('--edge', edge)
    row.classList.toggle('is-over', over)
  }
  const words = <>{[0, 1, 2, 3].map((copy) => <i key={copy}><b>{value}</b>{children}<em>{call}</em>{children}</i>)}</>
  return <a className="contact-link" href={href} target="_blank" rel="noreferrer" onPointerEnter={cross(true)} onPointerLeave={cross(false)}>
    <span>{label}</span><strong>{value}</strong>{children}
    <i className="contact-band" aria-hidden="true"><i className="contact-band-in"><i className="contact-band-track">{words}{words}</i></i></i>
  </a>
}
