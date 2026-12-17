import type { CSSProperties } from 'react'
import './roll.css'

/*
  Two effects after beUI's text-cascade and number-ticker (beui.dev, MIT), redrawn in plain CSS.
  Both are decoration: whoever uses them gives the text to screen readers (an aria-label on the link).
*/

/** Letters that roll over like a slot machine when the link around them is pointed at */
export function RollingText({ text }: { text: string }) {
  return <i className="roll-text" aria-hidden="true">{[...text].map((char, index) => <i key={index} data-char={char} style={{ '--at': index } as CSSProperties}>{char}</i>)}</i>
}

/** A line of text whose digits roll up from zero once an ancestor has .is-arrived */
export function RollingDigits({ text }: { text: string }) {
  return <i className="roll-digits" aria-hidden="true">{[...text].map((char, index) => /\d/.test(char)
    ? <i key={index} className="roll-digit" style={{ '--digit': char, '--at': index } as CSSProperties}>{char}<i>{'0123456789'}</i></i>
    : char)}</i>
}
