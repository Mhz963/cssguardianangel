import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import '../styles/notifications.css'
import { SUBJECT_OPTIONS } from '../knowledge/knowledgeClient.js'
import { NotificationRow, PushOffer } from '../notifications/NotificationBell.jsx'
import {
  DEFAULT_PREFS,
  appPushRemembered,
  disableWebPush,
  fetchFeed,
  getPrefs,
  markSeen,
  pushSupport,
  savePrefs,
  subscribeToNew,
  webPushState,
} from '../notifications/notificationsClient.js'

const FILTERS = [
  ['all', 'All', null],
  ['videos', 'YouTube', ['youtube_new']],
  ['social', 'Social media', ['social_post']],
  ['blogs', 'Blogs', ['blog_new']],
  ['docs', 'Documents', ['knowledge_new']],
  ['updates', 'Updates', ['announcement', 'milestone', 'suggestion']],
]

const DOC_CHOICES = [
  ['all', 'Every new document'],
  ['followed', 'Only subjects and people I follow'],
  ['off', 'None'],
]

function PushStatus({ authUser }) {
  const support = pushSupport()
  const [state, setState] = useState(() => (support === 'app' ? (appPushRemembered() ? 'on' : 'off') : support === 'web' ? 'checking' : 'unsupported'))

  useEffect(() => {
    if (support !== 'web') return undefined
    let alive = true
    webPushState().then((s) => alive && setState(s))
    return () => {
      alive = false
    }
  }, [support])

  if (state === 'unsupported') {
    return <p>Pop-ups are not available here. Use Chrome, Edge or Firefox, or the latest Guardian Angel Android app.</p>
  }
  if (state === 'on') {
    return (
      <div className="ga-np-toggle">
        <span>
          Pop-ups are on for this device
          <small>You get them between 7 am and 11 pm. Anything new at night waits for the morning.</small>
        </span>
        {support === 'web' ? (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={async () => {
              await disableWebPush().catch(() => {})
              setState('off')
            }}
          >
            Turn off
          </button>
        ) : null}
      </div>
    )
  }
  return <PushOffer key={state} authUser={authUser} />
}

export default function NotificationSettingsPage({ authUser }) {
  const [prefs, setPrefs] = useState(DEFAULT_PREFS)
  const [feed, setFeed] = useState(null)
  const [status, setStatus] = useState('')
  const [filter, setFilter] = useState('all')
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'settings' ? 'settings' : 'all'
  const timer = useRef(0)

  // New notifications appear in the list as they arrive.
  useEffect(() => {
    const stop = subscribeToNew(() => {
      fetchFeed(200)
        .then(setFeed)
        .catch(() => {})
    })
    return stop
  }, [])

  const shown = useMemo(() => {
    const kinds = FILTERS.find(([id]) => id === filter)?.[2]
    return (feed || []).filter((n) => !kinds || kinds.includes(n.kind))
  }, [feed, filter])

  useEffect(() => {
    let alive = true
    getPrefs(authUser.id)
      .then((p) => alive && setPrefs(p))
      .catch(() => {})
    fetchFeed(200)
      .then((list) => {
        if (!alive) return
        setFeed(list)
        if (list.some((n) => n.unread)) markSeen().catch(() => {})
      })
      .catch(() => alive && setFeed([]))
    return () => {
      alive = false
      window.clearTimeout(timer.current)
    }
  }, [authUser.id])

  const update = async (patch) => {
    setPrefs((p) => ({ ...p, ...patch }))
    setStatus('Saving…')
    try {
      await savePrefs(authUser.id, patch)
      setStatus('Saved')
    } catch {
      setStatus('Could not save. Check your connection and try again.')
    }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setStatus(''), 2500)
  }

  const toggleSubject = (slug) => {
    const set = new Set(prefs.follow_subjects)
    if (set.has(slug)) set.delete(slug)
    else set.add(slug)
    update({ follow_subjects: [...set] })
  }

  return (
    <main className="page-main" id="main-content">
      <section className="container ga-np">
        <div className="section-title">
          <p>Your account</p>
          <h2>Notifications</h2>
        </div>

        <div className="ga-np-tabs" role="tablist" aria-label="Notifications">
          {[
            ['all', 'All notifications'],
            ['settings', 'Settings'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`ga-np-tab ${tab === id ? 'is-on' : ''}`}
              onClick={() => setParams(id === 'settings' ? { tab: 'settings' } : {}, { replace: true })}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'all' ? (
          <div className="ga-np-card">
            <div className="ga-np-options ga-np-filters" role="radiogroup" aria-label="Show">
              {FILTERS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={filter === id}
                  className={`ga-np-chip ${filter === id ? 'is-on' : ''}`}
                  onClick={() => setFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            {feed === null ? (
              <p>Loading…</p>
            ) : shown.length ? (
              <div className="ga-np-feed">
                {shown.map((n) => (
                  <NotificationRow key={n.id} item={n} />
                ))}
              </div>
            ) : (
              <p className="ga-nt-empty">
                {filter === 'all'
                  ? 'Nothing yet. New YouTube videos, social media posts, blogs and documents will show up here.'
                  : 'Nothing of this type yet.'}
              </p>
            )}
          </div>
        ) : (
          <>
        <p className="ga-np-saved" aria-live="polite">{status}</p>

        <div className="ga-np-card">
          <h3>Pop-ups on this device</h3>
          <p>A small message on your screen when something new arrives, even when Guardian Angel is closed.</p>
          <PushStatus authUser={authUser} />
        </div>

        <div className="ga-np-card">
          <h3>New notes and documents</h3>
          <p>When someone shares notes, lectures or documents in the Knowledge Hub.</p>
          <div className="ga-np-options" role="radiogroup" aria-label="New documents">
            {DOC_CHOICES.map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={prefs.new_documents === value}
                className={`ga-np-chip ${prefs.new_documents === value ? 'is-on' : ''}`}
                onClick={() => update({ new_documents: value })}
              >
                {label}
              </button>
            ))}
          </div>
          {prefs.new_documents === 'followed' ? (
            <div className="ga-np-subjects">
              <p className="ga-nt-body">
                Pick your subjects. You can also follow people on their Knowledge Hub page.
                {prefs.follow_subjects.length ? ` Following ${prefs.follow_subjects.length}.` : ''}
              </p>
              {SUBJECT_OPTIONS.map((g) => (
                <div key={g.group}>
                  <h4>{g.group}</h4>
                  <div className="ga-np-options">
                    {g.subjects.map(([slug, label]) => {
                      const on = prefs.follow_subjects.includes(slug)
                      return (
                        <button key={slug} type="button" aria-pressed={on} className={`ga-np-chip ${on ? 'is-on' : ''}`} onClick={() => toggleSubject(slug)}>
                          {on ? '✓ ' : ''}
                          {label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div className="ga-np-card">
          <h3>Other updates</h3>
          <label className="ga-np-toggle">
            <span>
              New YouTube videos
              <small>Lessons and guides from the Guardian Angel channel.</small>
            </span>
            <input type="checkbox" checked={prefs.youtube} onChange={(e) => update({ youtube: e.target.checked })} />
          </label>
          <label className="ga-np-toggle">
            <span>
              Milestones on what I share
              <small>For example, when your notes reach 100 downloads.</small>
            </span>
            <input type="checkbox" checked={prefs.milestones} onChange={(e) => update({ milestones: e.target.checked })} />
          </label>
        </div>

        <div className="ga-np-card">
          <h3>Email</h3>
          <p>One short email a week with what is new. Never more than one a week, and only when there is something new.</p>
          <div className="ga-np-options" role="radiogroup" aria-label="Weekly email">
            {[
              ['weekly', 'Weekly email'],
              ['off', 'No emails'],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={prefs.email_digest === value}
                className={`ga-np-chip ${prefs.email_digest === value ? 'is-on' : ''}`}
                onClick={() => update({ email_digest: value })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

          </>
        )}
      </section>
    </main>
  )
}
