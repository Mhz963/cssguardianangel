import { useEffect, useRef, useState } from 'react'
import '../styles/voice.css'
import { onAppMessage, postToApp } from '../utils/nativeApp.js'
import { speechRecognition, voiceSupport } from '../utils/voiceInput.js'

const LANGS = [
  { id: 'en-US', short: 'EN', label: 'English' },
  { id: 'ur-PK', short: 'اردو', label: 'Urdu' },
]
const LANG_KEY = 'ga-voice-lang'

const ERRORS = {
  'not-allowed': 'Microphone is blocked. Allow it for this site in your browser settings.',
  'service-not-allowed': 'Microphone is blocked. Allow it for this site in your browser settings.',
  'audio-capture': 'No microphone was found.',
  network: 'Voice typing needs an internet connection.',
  'no-speech': 'Did not hear anything. Tap the mic and speak again.',
  'language-not-supported': 'This language is not available for voice typing on this device.',
}

/**
 * Mic button for voice typing. onText(text) gets each finished phrase; use appendSpoken to add it to a field.
 * Renders nothing where voice typing is not available.
 */
export default function VoiceInputButton({ onText, className = '', compact = false, label = 'Voice typing', fixedLang = '' }) {
  const [support] = useState(voiceSupport)
  const [savedLang, setLang] = useState(() => {
    try {
      return localStorage.getItem(LANG_KEY) || 'en-US'
    } catch {
      return 'en-US'
    }
  })
  // fixedLang: fields whose content is always English (searches, task parsing) skip the language switch.
  const lang = fixedLang || savedLang
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const recRef = useRef(null)
  const onTextRef = useRef(onText)

  useEffect(() => {
    onTextRef.current = onText
  }, [onText])

  useEffect(() => {
    if (support !== 'app') return undefined
    const stopResult = onAppMessage('ga_voice_result', (msg) => {
      if (msg.final) {
        setInterim('')
        onTextRef.current?.(String(msg.text || ''))
      } else {
        setInterim(String(msg.text || ''))
      }
    })
    const stopEnd = onAppMessage('ga_voice_end', (msg) => {
      setListening(false)
      setInterim('')
      if (msg.error) setError(ERRORS[msg.error] || String(msg.error))
    })
    return () => {
      stopResult()
      stopEnd()
    }
  }, [support])

  useEffect(
    () => () => {
      try {
        recRef.current?.abort()
      } catch {
        // ignore
      }
      if (support === 'app') postToApp({ type: 'ga_voice_stop' })
    },
    [support],
  )

  if (support === 'none') return null

  const stop = () => {
    if (support === 'app') postToApp({ type: 'ga_voice_stop' })
    else recRef.current?.stop()
    setListening(false)
  }

  const start = () => {
    setError('')
    setInterim('')
    if (support === 'app') {
      if (postToApp({ type: 'ga_voice_start', lang })) setListening(true)
      return
    }
    const SR = speechRecognition()
    const rec = new SR()
    rec.lang = lang
    rec.interimResults = true
    rec.continuous = true
    rec.maxAlternatives = 1
    rec.onresult = (event) => {
      let partial = ''
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i]
        if (result.isFinal) onTextRef.current?.(result[0].transcript)
        else partial += result[0].transcript
      }
      setInterim(partial)
    }
    rec.onerror = (event) => {
      if (event.error !== 'aborted') setError(ERRORS[event.error] || 'Voice typing stopped. Tap the mic to try again.')
    }
    rec.onend = () => {
      setListening(false)
      setInterim('')
    }
    recRef.current = rec
    try {
      rec.start()
      setListening(true)
    } catch {
      setError('Voice typing could not start. Tap the mic to try again.')
    }
  }

  const switchLang = () => {
    const next = LANGS[(LANGS.findIndex((l) => l.id === lang) + 1) % LANGS.length].id
    setLang(next)
    try {
      localStorage.setItem(LANG_KEY, next)
    } catch {
      // ignore
    }
    if (listening) stop()
  }

  const current = LANGS.find((l) => l.id === lang) || LANGS[0]
  return (
    <span className={`ga-voice ${compact ? 'is-compact' : ''} ${listening ? 'is-listening' : ''} ${className}`}>
      <button
        type="button"
        className="ga-voice-mic"
        onClick={listening ? stop : start}
        aria-pressed={listening}
        aria-label={listening ? 'Stop voice typing' : `${label} (${current.label})`}
        title={listening ? 'Stop voice typing' : `${label} in ${current.label}`}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
        </svg>
      </button>
      {fixedLang ? null : (
        <button type="button" className="ga-voice-lang" onClick={switchLang} title={`Speaking ${current.label}. Tap to switch.`} aria-label={`Voice language: ${current.label}. Tap to switch.`}>
          {current.short}
        </button>
      )}
      {listening || error ? (
        <span className={`ga-voice-bubble ${error ? 'is-error' : ''}`} role={error ? 'alert' : 'status'} dir={lang === 'ur-PK' && !error ? 'rtl' : undefined}>
          {error || interim || (lang === 'ur-PK' ? 'سن رہے ہیں…' : 'Listening… speak now')}
        </span>
      ) : null}
    </span>
  )
}
