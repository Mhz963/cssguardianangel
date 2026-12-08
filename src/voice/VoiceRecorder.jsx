import { useEffect, useRef } from 'react'
import '../styles/voice.css'
import AudioPlayer from './AudioPlayer.jsx'
import { formatSeconds } from './format.js'
import useRecorder, { recordingSupported } from './useRecorder.js'

const MIC = 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3'

/**
 * Record a voice note, listen back, record again or remove it.
 * onChange gets { blob, url, seconds, mime } when a recording is ready, and null when it is removed.
 */
export default function VoiceRecorder({ onChange, maxSeconds = 120, label = 'Record a voice note', compact = false, className = '' }) {
  const r = useRecorder({ maxSeconds })
  const onChangeRef = useRef(onChange)

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  useEffect(() => {
    onChangeRef.current?.(r.result)
  }, [r.result])

  if (!recordingSupported()) return null

  const bars = [0.55, 0.85, 1, 0.75, 0.5]
  const left = Math.max(0, maxSeconds - r.seconds)

  return (
    <div className={`ga-rec is-${r.state} ${compact ? 'is-compact' : ''} ${className}`}>
      {r.state === 'idle' ? (
        <button type="button" className="ga-rec-start" onClick={r.start}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={MIC} />
          </svg>
          {label}
        </button>
      ) : null}

      {r.state === 'recording' ? (
        <div className="ga-rec-live" role="status" aria-live="polite">
          <span className="ga-rec-dot" aria-hidden="true" />
          <span className="ga-rec-time">{formatSeconds(r.seconds)}</span>
          <span className="ga-rec-bars" aria-hidden="true">
            {bars.map((b, i) => (
              <span key={i} style={{ transform: `scaleY(${0.15 + r.level * b * 0.85})` }} />
            ))}
          </span>
          <span className="ga-rec-left">{left <= 15 ? `${left}s left` : `max ${formatSeconds(maxSeconds)}`}</span>
          <button type="button" className="ga-rec-stop" onClick={r.stop}>
            <span aria-hidden="true" /> Stop
          </button>
        </div>
      ) : null}

      {r.state === 'done' && r.result ? (
        <div className="ga-rec-done">
          <AudioPlayer key={r.result.url} src={r.result.url} seconds={r.result.seconds} label="Your recording" />
          <div className="ga-rec-actions">
            <button type="button" className="ga-rec-link" onClick={() => { r.reset(); r.start() }}>
              Record again
            </button>
            <button type="button" className="ga-rec-link is-danger" onClick={r.reset}>
              Remove
            </button>
          </div>
        </div>
      ) : null}

      {r.error ? <p className="ga-rec-error" role="alert">{r.error}</p> : null}
    </div>
  )
}
