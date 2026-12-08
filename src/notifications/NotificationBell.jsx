import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import '../styles/notifications.css'
import { timeAgo } from '../knowledge/knowledgeClient.js'
import {
  appPushRemembered,
  enableAppPush,
  enableWebPush,
  fetchFeed,
  isExternal,
  markSeen,
  pushSupport,
  subscribeToNew,
  webPushState,
} from './notificationsClient.js'

const KIND_ICON = {
  knowledge_new: 'M12 21v-9M12 12c0-4-3-6-7-6 0 4 3 6 7 6zM12 12c0-5 3-8 8-8 0 5-3 8-8 8z',
  youtube_new: 'M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5zM10.5 9.5l4 2.5-4 2.5z',
  milestone: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z',
  announcement: 'M4 10v4h3l6 4V6L7 10zM16 9a4 4 0 0 1 0 6',
  blog_new: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4',
  social_post: 'M18 8a3 3 0 1 0-2.8-4M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
  suggestion: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z',
}

function KindIcon({ kind }) {
  return (
    <span className={`ga-nt-icon ga-nt-icon-${kind}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={KIND_ICON[kind] || KIND_ICON.announcement} />
      </svg>
    </span>
  )
}

export function NotificationLink({ item, className, onClick, children }) {
  return isExternal(item.url) ? (
    <a className={className} href={item.url} target="_blank" rel="noopener noreferrer" onClick={onClick}>
      {children}
    </a>
  ) : (
    <Link className={className} to={item.url || '/'} onClick={onClick}>
      {children}
    </Link>
  )
}

export function NotificationRow({ item, onClick }) {
  return (
    <NotificationLink item={item} className={`ga-nt-row ${item.unread ? 'is-unread' : ''}`} onClick={onClick}>
      <KindIcon kind={item.kind} />
      <span className="ga-nt-text">
        <span className="ga-nt-title">{item.title}</span>
        {item.body ? <span className="ga-nt-body">{item.body}</span> : null}
        <span className="ga-nt-time">{timeAgo(item.created_at)}</span>
      </span>
    </NotificationLink>
  )
}

/** Offers pop-ups on this device, after a click (browsers block permission prompts that appear on their own). */
export function PushOffer({ authUser, compact = false }) {
  const support = pushSupport()
  const [state, setState] = useState(() =>
    support === 'web' ? 'checking' : support === 'app' ? (appPushRemembered() ? 'on' : 'off') : 'unsupported',
  )
  const [error, setError] = useState('')

  useEffect(() => {
    if (support !== 'web') return undefined
    let alive = true
    webPushState().then((s) => alive && setState(s))
    return () => {
      alive = false
    }
  }, [support])

  if (state !== 'off' && state !== 'blocked') return null
  const turnOn = async () => {
    setError('')
    setState('working')
    try {
      if (support === 'app') await enableAppPush(authUser.id)
      else await enableWebPush(authUser.id)
      setState('on')
    } catch (e) {
      setError(e?.message || 'Could not turn on pop-ups.')
      setState(typeof Notification !== 'undefined' && Notification.permission === 'denied' ? 'blocked' : 'off')
    }
  }
  return (
    <div className={`ga-nt-offer ${compact ? 'is-compact' : ''}`}>
      {state === 'blocked' ? (
        <p>Pop-ups are blocked for this site. Allow notifications in your browser settings, then reload.</p>
      ) : (
        <>
          <p>Get a pop-up when new notes or videos arrive, even when this page is closed.</p>
          <button type="button" className="btn btn-primary" onClick={turnOn} disabled={state === 'working'}>
            {state === 'working' ? 'Turning on…' : 'Turn on pop-ups'}
          </button>
        </>
      )}
      {error ? <p className="ga-nt-error" role="alert">{error}</p> : null}
    </div>
  )
}

export default function NotificationBell({ authUser }) {
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  const [toast, setToast] = useState(null)
  const known = useRef(null)
  const wrapRef = useRef(null)
  const toastTimer = useRef(0)

  const load = useCallback(async (fromLive = false) => {
    try {
      const list = await fetchFeed(30)
      setItems(list)
      const seen = known.current
      known.current = new Set(list.map((n) => n.id))
      if (fromLive && seen) {
        const fresh = list.find((n) => !seen.has(n.id) && n.unread)
        if (fresh) {
          setToast(fresh)
          window.clearTimeout(toastTimer.current)
          toastTimer.current = window.setTimeout(() => setToast(null), 9000)
        }
      }
    } catch {
      // the bell stays quiet if the feed is unavailable (e.g. the migration has not been run yet)
    }
  }, [])

  useEffect(() => {
    if (!authUser?.id) return undefined
    let alive = true
    known.current = null
    fetchFeed(30)
      .then((list) => {
        if (!alive) return
        setItems(list)
        known.current = new Set(list.map((n) => n.id))
      })
      .catch(() => {})
    const stop = subscribeToNew(() => load(true))
    const onFocus = () => load(false)
    window.addEventListener('focus', onFocus)
    return () => {
      alive = false
      stop()
      window.removeEventListener('focus', onFocus)
      window.clearTimeout(toastTimer.current)
    }
  }, [authUser?.id, load])

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!authUser?.id) return null
  const unread = items.filter((n) => n.unread).length

  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next && unread) {
      markSeen().catch(() => {})
      // keep the dots visible while the panel is open, clear them on the next load
      window.setTimeout(() => setItems((list) => list.map((n) => ({ ...n, unread: false }))), 4000)
    }
  }

  return (
    <div className="ga-bell-slot" ref={wrapRef}>
      <button
        type="button"
        className={`ga-bell ${unread ? 'has-unread' : ''}`}
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'}
        title="Notifications"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9" />
          <path d="M10.3 20a1.9 1.9 0 0 0 3.4 0" />
        </svg>
        {unread ? <span className="ga-bell-count">{unread > 9 ? '9+' : unread}</span> : null}
      </button>

      {open ? (
        <div className="ga-nt-panel glass-panel" role="dialog" aria-label="Notifications">
          <div className="ga-nt-head">
            <strong>Notifications</strong>
            <span className="ga-nt-head-links">
              <Link className="ga-nt-viewall" to="/notifications" onClick={() => setOpen(false)}>View all</Link>
              <Link to="/notifications?tab=settings" onClick={() => setOpen(false)} aria-label="Notification settings" title="Notification settings">
                <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
                  <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
                </svg>
              </Link>
            </span>
          </div>
          <PushOffer authUser={authUser} compact />
          <div className="ga-nt-list">
            {items.length ? (
              items.slice(0, 12).map((n) => <NotificationRow key={n.id} item={n} onClick={() => setOpen(false)} />)
            ) : (
              <p className="ga-nt-empty">Nothing new yet. New YouTube videos, social media posts, blogs and documents will show up here.</p>
            )}
          </div>
          <Link className="ga-nt-all" to="/notifications" onClick={() => setOpen(false)}>
            Show all notifications <span aria-hidden="true">→</span>
          </Link>
        </div>
      ) : null}

      {toast && !open ? (
        <div className="ga-nt-toast glass-panel" role="status">
          <NotificationRow item={toast} onClick={() => setToast(null)} />
          <button type="button" className="ga-nt-toast-close" onClick={() => setToast(null)} aria-label="Dismiss">×</button>
        </div>
      ) : null}
    </div>
  )
}
