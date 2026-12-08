// Records the microphone with MediaRecorder. Works in Chrome, Edge, Firefox and Safari (Safari saves mp4/aac, the rest webm/opus).
import { useCallback, useEffect, useRef, useState } from 'react'
import { appCan, isNativeApp } from '../utils/nativeApp.js'

const TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/ogg;codecs=opus']

export function recordingSupported() {
  if (typeof window === 'undefined') return false
  // The Android app must grant microphone access to the page before recording can work.
  if (isNativeApp() && !appCan('record')) return false
  return Boolean(window.MediaRecorder && navigator.mediaDevices?.getUserMedia)
}

function pickType() {
  try {
    return TYPES.find((t) => window.MediaRecorder.isTypeSupported?.(t)) || ''
  } catch {
    return ''
  }
}

export function extensionFor(mime) {
  if (/mp4|aac/.test(mime)) return 'm4a'
  if (/ogg/.test(mime)) return 'ogg'
  return 'webm'
}

const ERRORS = {
  NotAllowedError: 'Microphone is blocked. Allow it for this site in your browser settings.',
  SecurityError: 'Microphone is blocked. Allow it for this site in your browser settings.',
  NotFoundError: 'No microphone was found.',
  NotReadableError: 'The microphone is being used by another app.',
}

/**
 * state: 'idle' | 'recording' | 'done'
 * result: { blob, url, seconds, mime } once stopped.
 * level: 0..1 input loudness while recording (for the moving bars).
 */
export default function useRecorder({ maxSeconds = 120 } = {}) {
  const [state, setState] = useState('idle')
  const [seconds, setSeconds] = useState(0)
  const [level, setLevel] = useState(0)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const rec = useRef(null)
  const stream = useRef(null)
  const chunks = useRef([])
  const started = useRef(0)
  const tick = useRef(0)
  const raf = useRef(0)
  const audioCtx = useRef(null)
  const urlRef = useRef('')

  const cleanup = useCallback(() => {
    window.clearInterval(tick.current)
    window.cancelAnimationFrame(raf.current)
    stream.current?.getTracks().forEach((t) => t.stop())
    stream.current = null
    try {
      audioCtx.current?.close()
    } catch {
      // ignore
    }
    audioCtx.current = null
    setLevel(0)
  }, [])

  const stop = useCallback(() => {
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop()
  }, [])

  const reset = useCallback(() => {
    stop()
    cleanup()
    if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    urlRef.current = ''
    setResult(null)
    setSeconds(0)
    setState('idle')
  }, [stop, cleanup])

  const start = useCallback(async () => {
    setError('')
    if (!recordingSupported()) {
      setError('Voice recording is not available here. Try Chrome, Edge, Firefox or Safari.')
      return
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      stream.current = s
      const mime = pickType()
      const r = new window.MediaRecorder(s, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined)
      chunks.current = []
      r.ondataavailable = (e) => e.data?.size && chunks.current.push(e.data)
      r.onstop = () => {
        const type = r.mimeType || mime || 'audio/webm'
        const blob = new Blob(chunks.current, { type })
        const secs = Math.max(1, Math.round((Date.now() - started.current) / 1000))
        if (urlRef.current) URL.revokeObjectURL(urlRef.current)
        urlRef.current = URL.createObjectURL(blob)
        setResult({ blob, url: urlRef.current, seconds: secs, mime: type })
        setState('done')
        cleanup()
      }
      rec.current = r

      // Loudness meter
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext
        const ctx = new Ctx()
        const src = ctx.createMediaStreamSource(s)
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 256
        src.connect(analyser)
        audioCtx.current = ctx
        const data = new Uint8Array(analyser.frequencyBinCount)
        const loop = () => {
          analyser.getByteTimeDomainData(data)
          let peak = 0
          for (let i = 0; i < data.length; i += 1) peak = Math.max(peak, Math.abs(data[i] - 128))
          setLevel(Math.min(1, peak / 64))
          raf.current = window.requestAnimationFrame(loop)
        }
        loop()
      } catch {
        // the meter is optional
      }

      started.current = Date.now()
      setSeconds(0)
      r.start(1000)
      setState('recording')
      tick.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - started.current) / 1000)
        setSeconds(secs)
        if (secs >= maxSeconds) stop()
      }, 250)
    } catch (e) {
      cleanup()
      setError(ERRORS[e?.name] || 'Recording could not start. Check your microphone and try again.')
      setState('idle')
    }
  }, [cleanup, maxSeconds, stop])

  useEffect(
    () => () => {
      if (rec.current && rec.current.state !== 'inactive') {
        rec.current.onstop = null
        rec.current.stop()
      }
      cleanup()
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    },
    [cleanup],
  )

  return { state, seconds, level, result, error, start, stop, reset, maxSeconds }
}
