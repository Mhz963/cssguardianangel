import { useEffect, useId, useState } from 'react'
import '../styles/voice.css'
import { canSpeak, onSpeechChange, speak, speakingId, stopSpeaking } from './speech.js'

const SPEAKER = 'M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13'
const STOP = 'M7 7h10v10H7z'

/** Reads text aloud. getText lets long pages build the text only when the button is pressed. */
export default function ListenButton({ text, getText, label = 'Listen', stopLabel = 'Stop', lang = 'en-US', rate = 1, compact = false, className = '', onEnd }) {
  const id = useId()
  const [on, setOn] = useState(() => speakingId() === id)
  const [supported] = useState(canSpeak)

  useEffect(() => onSpeechChange((who) => setOn(who === id)), [id])
  useEffect(() => () => speakingId() === id && stopSpeaking(), [id])

  if (!supported) return null

  const toggle = (event) => {
    event.preventDefault()
    event.stopPropagation()
    if (on) stopSpeaking()
    else speak(getText ? getText() : text, { id, lang, rate, onEnd })
  }

  return (
    <button
      type="button"
      className={`ga-listen ${compact ? 'is-compact' : ''} ${on ? 'is-on' : ''} ${className}`}
      onClick={toggle}
      aria-pressed={on}
      aria-label={compact ? (on ? stopLabel : label) : undefined}
      title={on ? stopLabel : label}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={on ? STOP : SPEAKER} />
      </svg>
      {compact ? null : <span>{on ? stopLabel : label}</span>}
    </button>
  )
}
