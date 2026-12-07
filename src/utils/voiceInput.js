// Voice typing helpers shared by VoiceInputButton and the fields that use it.
import { appCan, isNativeApp } from './nativeApp.js'

export function speechRecognition() {
  if (typeof window === 'undefined') return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

/** 'app' (Android app recogniser), 'web' (browser speech recognition) or 'none'. */
export function voiceSupport() {
  if (isNativeApp()) return appCan('voice') ? 'app' : 'none'
  return speechRecognition() ? 'web' : 'none'
}

/** Adds spoken text to what is already typed, with a space or a new sentence as needed. */
export function appendSpoken(current, spoken) {
  const text = String(spoken || '').trim()
  if (!text) return current || ''
  const before = String(current || '')
  if (!before.trim()) return text.charAt(0).toUpperCase() + text.slice(1)
  const sep = /\s$/.test(before) ? '' : ' '
  const startSentence = /[.!?؟۔]\s*$/.test(before)
  return `${before}${sep}${startSentence ? text.charAt(0).toUpperCase() + text.slice(1) : text}`
}
