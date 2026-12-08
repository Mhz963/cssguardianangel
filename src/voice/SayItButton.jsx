import { useEffect, useRef, useState } from 'react'
import '../styles/voice.css'
import { onAppMessage, postToApp } from '../utils/nativeApp.js'
import { speechRecognition, voiceSupport } from '../utils/voiceInput.js'
import { heardWord } from './pronounce.js'

const MIC = 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3'

/** "Say it": the learner speaks the word and we check it with speech recognition. */
export default function SayItButton({ word, compact = false }) {
  const [support] = useState(voiceSupport)
  const [state, setState] = useState('idle') // idle | listening | good | retry | error
  const [heard, setHeard] = useState('')
  const recRef = useRef(null)
  const waitingRef = useRef(false)
  const timerRef = useRef(0)

  useEffect(() => {
    if (support !== 'app') return undefined
    const stopResult = onAppMessage('ga_voice_result', (msg) => {
      if (!waitingRef.current || !msg.final) return
      waitingRef.current = false
      postToApp({ type: 'ga_voice_stop' })
      const text = String(msg.text || '')
      setHeard(text)
      setState(heardWord(word, text) ? 'good' : 'retry')
    })
    const stopEnd = onAppMessage('ga_voice_end', (msg) => {
      if (!waitingRef.current) return
      waitingRef.current = false
      setState(msg.error ? 'error' : 'retry')
    })
    return () => {
      stopResult()
      stopEnd()
    }
  }, [support, word])

  useEffect(
    () => () => {
      window.clearTimeout(timerRef.current)
      try {
        recRef.current?.abort()
      } catch {
        // ignore
      }
    },
    [],
  )

  if (support === 'none') return null

  const start = (event) => {
    event.preventDefault()
    event.stopPropagation()
    setHeard('')
    setState('listening')
    window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      try {
        recRef.current?.stop()
      } catch {
        // ignore
      }
    }, 6000)
    if (support === 'app') {
      waitingRef.current = true
      postToApp({ type: 'ga_voice_start', lang: 'en-US' })
      return
    }
    const SR = speechRecognition()
    const rec = new SR()
    rec.lang = 'en-US'
    rec.interimResults = false
    rec.continuous = false
    rec.maxAlternatives = 5
    let done = false
    rec.onresult = (e) => {
      done = true
      const alts = [...e.results[0]].map((a) => a.transcript)
      const ok = alts.some((a) => heardWord(word, a))
      setHeard(alts[0] || '')
      setState(ok ? 'good' : 'retry')
    }
    rec.onerror = (e) => {
      done = true
      setState(e.error === 'no-speech' ? 'retry' : 'error')
    }
    rec.onend = () => {
      window.clearTimeout(timerRef.current)
      if (!done) setState('retry')
    }
    recRef.current = rec
    try {
      rec.start()
    } catch {
      setState('error')
    }
  }

  const message = {
    listening: 'Listening… say the word',
    good: 'Well said!',
    retry: heard ? `We heard “${heard}”. Try again.` : 'Did not catch that. Try again.',
    error: 'Microphone is not available. Allow it in your browser settings.',
  }[state]

  return (
    <span className={`ga-sayit is-${state}`}>
      <button
        type="button"
        className={`ga-listen ${compact ? 'is-compact' : ''} ${state === 'listening' ? 'is-on' : ''}`}
        onClick={start}
        disabled={state === 'listening'}
        aria-label={compact ? `Say “${word}”` : undefined}
        title={`Say “${word}” and check your pronunciation`}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={MIC} />
        </svg>
        {compact ? null : <span>Say it</span>}
      </button>
      {state !== 'idle' ? (
        <span className="ga-sayit-msg" role="status">
          {message}
        </span>
      ) : null}
    </span>
  )
}
