// Read aloud (text to speech). Uses the browser's own voices, so it is free and needs no server.
// In the Android app it asks the app to speak when the app says it can (GA_APP_CAPS.tts), because
// many Android WebViews have no speech voices of their own.
import { appCan, isNativeApp, onAppMessage, postToApp } from '../utils/nativeApp.js'

const listeners = new Set()
let current = null // { id, onEnd }

function emit() {
  listeners.forEach((fn) => fn(current?.id || null))
}

/** Calls fn(idOrNull) whenever something starts or stops speaking. Returns an unsubscribe function. */
export function onSpeechChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function canSpeak() {
  if (typeof window === 'undefined') return false
  if (isNativeApp()) return appCan('tts')
  return 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function'
}

function pickVoice(lang) {
  try {
    const voices = window.speechSynthesis.getVoices() || []
    const base = lang.split('-')[0]
    return (
      voices.find((v) => v.lang === lang && /google|natural|online/i.test(v.name)) ||
      voices.find((v) => v.lang === lang) ||
      voices.find((v) => v.lang?.startsWith(base)) ||
      null
    )
  } catch {
    return null
  }
}

let appEndBound = false
function bindAppEnd() {
  if (appEndBound) return
  appEndBound = true
  onAppMessage('ga_speak_end', () => finish())
}

function finish() {
  const done = current
  current = null
  emit()
  done?.onEnd?.()
}

/**
 * Speak text. id identifies who is speaking (so a button knows it is "on").
 * Long text is split into sentences, because some browsers stop after about 15 seconds of one utterance.
 */
export function speak(text, { id = 'speech', lang = 'en-US', rate = 1, onEnd } = {}) {
  stopSpeaking()
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (!clean || !canSpeak()) return false
  current = { id, onEnd }
  emit()

  if (isNativeApp()) {
    bindAppEnd()
    postToApp({ type: 'ga_speak', text: clean, lang, rate })
    return true
  }

  const synth = window.speechSynthesis
  const parts = clean.match(/[^.!?۔؟]+[.!?۔؟]*\s*/g) || [clean]
  const chunks = []
  for (const p of parts) {
    const last = chunks[chunks.length - 1]
    if (last && last.length + p.length < 220) chunks[chunks.length - 1] = last + p
    else chunks.push(p)
  }
  const voice = pickVoice(lang)
  const mine = current
  chunks.forEach((chunk, i) => {
    const u = new window.SpeechSynthesisUtterance(chunk.trim())
    u.lang = lang
    u.rate = rate
    if (voice) u.voice = voice
    if (i === chunks.length - 1) {
      u.onend = () => current === mine && finish()
      u.onerror = () => current === mine && finish()
    }
    synth.speak(u)
  })
  return true
}

export function stopSpeaking() {
  if (!current) return
  if (isNativeApp()) postToApp({ type: 'ga_speak_stop' })
  else {
    try {
      window.speechSynthesis.cancel()
    } catch {
      // ignore
    }
  }
  current = null
  emit()
}

export function speakingId() {
  return current?.id || null
}

// Voices load late in Chrome; asking once warms the list.
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  try {
    window.speechSynthesis.getVoices()
  } catch {
    // ignore
  }
}
