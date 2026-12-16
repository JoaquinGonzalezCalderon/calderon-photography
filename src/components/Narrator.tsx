import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n'
import { useCharacterPuppet } from './useCharacterPuppet'

const pauses: Record<string, number> = { ',': 220, '.': 320, '?': 320, '!': 320, '¿': 0, '¡': 0 }

/**
 * Cartoon narrator: types its lines with lip-sync and answers when tapped. How its face moves is in
 * useCharacterPuppet.ts; without WebGL 2 or with reduced motion there is only its still drawing.
 */
export function Narrator({ isReady, loadFrames = true }: { isReady: boolean; /** Whether its drawings may download yet */ loadFrames?: boolean; }) {
  const [isVisible, setIsVisible] = useState(false)
  const [text, setText] = useState('')
  const [isSpeechVisible, setIsSpeechVisible] = useState(false)
  const [isTalking, setIsTalking] = useState(false)
  const [spoken, setSpoken] = useState('')
  const timers = useRef<number[]>([])
  const talking = useRef(false)
  const extraIndex = useRef(0)
  const reduce = useRef(false)
  const { t } = useI18n()
  const { intro, extras } = t.narrator
  const { body, canvas, live, pronounce, hop } = useCharacterPuppet(loadFrames, talking)

  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)) }
  const clearTalk = () => { timers.current.forEach((id) => window.clearTimeout(id)); timers.current = [] }

  const say = (lines: string[], index = 0) => {
    const line = lines[index]
    talking.current = true
    setIsTalking(true)
    setIsSpeechVisible(true)
    setSpoken(line)
    setText('')
    if (reduce.current) {
      setText(line)
      talking.current = false
      setIsTalking(false)
      if (index + 1 < lines.length) later(() => say(lines, index + 1), 1600)
      return
    }
    let position = 0
    const step = () => {
      position += 1
      const char = line[position - 1]
      setText(line.slice(0, position))
      pronounce(char)
      if (position >= line.length) {
        later(() => {
          pronounce('')
          talking.current = false
          setIsTalking(false)
          if (index + 1 < lines.length) later(() => say(lines, index + 1), 900)
        }, 120)
        return
      }
      const pause = pauses[char] ?? 0
      if (pause) later(() => pronounce(''), 40)
      later(step, 32 + pause)
    }
    later(step, 700)
  }

  // Entrance and intro lines
  useEffect(() => {
    if (!isReady) return
    reduce.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    later(() => setIsVisible(true), 700)
    later(() => say(intro), 1500)
    return clearTalk
  }, [isReady])

  // Say it again in the new language when the visitor switches
  const shownLang = useRef(t)
  useEffect(() => {
    if (shownLang.current === t) return
    shownLang.current = t
    if (!isVisible) return
    clearTalk()
    say([intro[intro.length - 1]])
  }, [t])

  const poke = () => {
    if (!isVisible) return
    hop()
    clearTalk()
    const line = extras[extraIndex.current % extras.length]
    extraIndex.current += 1
    say([line])
  }

  return <aside className="narrator" aria-label={t.narrator.aria}>
    <p className="sr-only" aria-live="polite">{spoken}</p>
    <p className={`narrator-bubble${isSpeechVisible ? ' is-visible' : ''}`} aria-hidden="true">
      <span className="narrator-name">Joaquín</span>
      <span className="narrator-text">{text === '' ? <span className="narrator-dots"><i /><i /><i /></span> : text}{isTalking && text !== '' && <span className="narrator-caret" />}</span>
    </p>
    <button
      type="button"
      className={`narrator-character${isVisible ? ' is-visible' : ''}`}
      onClick={poke}
      aria-label={t.narrator.button}
      tabIndex={isVisible ? 0 : -1}
    >
      <span className="narrator-hop">
        <span className={`narrator-body${live ? ' is-live' : ''}`} ref={body}>
          {loadFrames && <img src="/areas/joaquin-bigote-idle.webp" alt="" draggable={false} />}
          <canvas ref={canvas} aria-hidden="true" />
        </span>
      </span>
      <span className="narrator-shadow" aria-hidden="true" />
    </button>
  </aside>
}
