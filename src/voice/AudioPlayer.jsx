import { useEffect, useRef, useState } from 'react'
import '../styles/voice.css'
import { formatSeconds } from './format.js'

const SPEEDS = [1, 1.5, 2]

/**
 * Small voice-note player: play/pause, seek bar, time and speed.
 * Pass src for a ready URL, or loadSrc() for a private file (a signed URL is fetched on first play).
 */
export default function AudioPlayer({ src, loadSrc, seconds = 0, label = 'Voice note', className = '' }) {
  const audio = useRef(null)
  const [url, setUrl] = useState(src || '')
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(seconds)
  const [speed, setSpeed] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const pendingPlay = useRef(false)

  useEffect(() => {
    const a = audio.current
    if (!a) return undefined
    const onTime = () => setTime(a.currentTime)
    const onMeta = () => {
      // webm from MediaRecorder often reports Infinity until fully read; keep the saved length then.
      if (Number.isFinite(a.duration) && a.duration > 0) setDuration(a.duration)
    }
    const onEnd = () => {
      setPlaying(false)
      setTime(0)
    }
    const onPause = () => setPlaying(false)
    const onPlay = () => setPlaying(true)
    a.addEventListener('timeupdate', onTime)
    a.addEventListener('loadedmetadata', onMeta)
    a.addEventListener('durationchange', onMeta)
    a.addEventListener('ended', onEnd)
    a.addEventListener('pause', onPause)
    a.addEventListener('play', onPlay)
    return () => {
      a.removeEventListener('timeupdate', onTime)
      a.removeEventListener('loadedmetadata', onMeta)
      a.removeEventListener('durationchange', onMeta)
      a.removeEventListener('ended', onEnd)
      a.removeEventListener('pause', onPause)
      a.removeEventListener('play', onPlay)
    }
  }, [])

  useEffect(() => {
    if (!url || !pendingPlay.current) return
    pendingPlay.current = false
    audio.current?.play().catch(() => setError('Could not play this recording.'))
  }, [url])

  const toggle = async () => {
    const a = audio.current
    if (!a) return
    if (playing) {
      a.pause()
      return
    }
    setError('')
    if (!url && loadSrc) {
      setLoading(true)
      try {
        pendingPlay.current = true
        setUrl(await loadSrc())
      } catch {
        pendingPlay.current = false
        setError('Could not load this recording.')
      } finally {
        setLoading(false)
      }
      return
    }
    a.playbackRate = speed
    a.play().catch(() => setError('Could not play this recording.'))
  }

  const cycleSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
    setSpeed(next)
    if (audio.current) audio.current.playbackRate = next
  }

  const seek = (event) => {
    const a = audio.current
    const total = duration || seconds
    if (!a || !total || !url) return
    const t = (Number(event.target.value) / 100) * total
    a.currentTime = t
    setTime(t)
  }

  const total = duration || seconds
  const pct = total ? Math.min(100, (time / total) * 100) : 0

  return (
    <div className={`ga-player ${playing ? 'is-playing' : ''} ${className}`} role="group" aria-label={label}>
      <audio ref={audio} src={url || undefined} preload="metadata" />
      <button type="button" className="ga-player-btn" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} disabled={loading}>
        {loading ? (
          <span className="ga-player-spin" aria-hidden="true" />
        ) : (
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
            {playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5.5v13l10.5-6.5z" />}
          </svg>
        )}
      </button>
      <input
        className="ga-player-bar"
        type="range"
        min="0"
        max="100"
        step="0.5"
        value={pct}
        onChange={seek}
        aria-label="Seek"
        style={{ '--pct': `${pct}%` }}
      />
      <span className="ga-player-time">
        {playing || time ? `${formatSeconds(time)} / ` : ''}
        {formatSeconds(total)}
      </span>
      <button type="button" className="ga-player-speed" onClick={cycleSpeed} aria-label={`Playback speed ${speed} times`}>
        {speed}×
      </button>
      {error ? <span className="ga-player-error">{error}</span> : null}
    </div>
  )
}
