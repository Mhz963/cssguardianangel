import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import '../styles/suggestions.css'
import VoiceInputButton from '../components/VoiceInputButton.jsx'
import { appendSpoken } from '../utils/voiceInput.js'
import { isSuperAdminEmail } from '../utils/adminClient.js'
import { timeAgo } from '../knowledge/knowledgeClient.js'
import VoiceRecorder from '../voice/VoiceRecorder.jsx'
import AudioPlayer from '../voice/AudioPlayer.jsx'
import { recordingSupported } from '../voice/useRecorder.js'
import { removeVoice, uploadVoice, voiceUrl } from '../voice/voiceStorage.js'
import {
  CATEGORIES,
  STATUSES,
  adminUpdate,
  categoryOf,
  deleteSuggestion,
  fetchBoard,
  attachSuggestionAudio,
  submitSuggestion,
  toggleVote,
} from '../suggestions/suggestionsClient.js'

const TITLE_MAX = 120
const DETAILS_MAX = 2000

function Icon({ d, size = 18 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

const BULB = 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z'
const ARROW_UP = 'M12 19V5M5 12l7-7 7 7'

function StatusBadge({ status }) {
  const s = STATUSES[status] || STATUSES.new
  return <span className={`ga-sg-status is-${s.tone}`}>{s.label}</span>
}

// ---------------------------------------------------------------- form
function SuggestionForm({ authUser, onSent }) {
  const [category, setCategory] = useState('feature')
  const [title, setTitle] = useState('')
  const [details, setDetails] = useState('')
  const [isPublic, setIsPublic] = useState(true)
  const [anonymous, setAnonymous] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [thanks, setThanks] = useState(false)
  const [audio, setAudio] = useState(null)
  const [audioNote, setAudioNote] = useState('')

  if (!authUser) {
    return (
      <div className="ga-sg-form ga-sg-signin">
        <span className="ga-sg-form-icon"><Icon d={BULB} size={26} /></span>
        <h3>Have an idea?</h3>
        <p>Sign in to share your suggestion and vote for the ideas you want most. It takes a few seconds and it is free.</p>
        <Link className="btn btn-primary" to="/signin" state={{ from: '/suggestions' }}>
          Sign in to suggest
        </Link>
      </div>
    )
  }

  if (thanks) {
    return (
      <div className="ga-sg-form ga-sg-thanks" role="status">
        <span className="ga-sg-form-icon is-done">
          <Icon d="M5 12.5l4.5 4.5L19 7.5" size={26} />
        </span>
        <h3>Thank you!</h3>
        <p>
          {isPublic
            ? 'Your idea is on the board. Ask your friends to vote for it, because the most wanted ideas are built first.'
            : 'Your note went straight to the Guardian Angel team. Only you and the team can see it.'}{' '}
          You will get a notification when the team replies.
        </p>
        {audioNote ? <p className="ga-sg-error">{audioNote}</p> : null}
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            setThanks(false)
            setTitle('')
            setDetails('')
          }}
        >
          Share another idea
        </button>
      </div>
    )
  }

  const submit = async (event) => {
    event.preventDefault()
    const cleanTitle = title.trim()
    if (cleanTitle.length < 4) {
      setError('Give your idea a short title (at least 4 characters).')
      return
    }
    setBusy(true)
    setError('')
    try {
      const id = await submitSuggestion({ category, title: cleanTitle, details: details.trim(), isPublic, anonymous })
      setAudioNote('')
      if (audio) {
        try {
          const path = await uploadVoice(authUser.id, 'suggestions', audio)
          await attachSuggestionAudio(id, path, audio.seconds)
        } catch (err) {
          setAudioNote(err.message || 'Your suggestion was sent, but the voice note could not be saved.')
        }
      }
      setAudio(null)
      setThanks(true)
      onSent?.(id)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="ga-sg-form" onSubmit={submit}>
      <h3>Share your idea</h3>
      <p className="ga-sg-form-lead">What would make Guardian Angel better for your CSS preparation?</p>

      <fieldset className="ga-sg-cats">
        <legend>It is about</legend>
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`ga-sg-cat ${category === c.id ? 'is-on' : ''}`}
            aria-pressed={category === c.id}
            onClick={() => setCategory(c.id)}
          >
            <Icon d={c.icon} size={16} />
            {c.label}
          </button>
        ))}
      </fieldset>

      <label className="ga-sg-label" htmlFor="ga-sg-title">
        Your idea in one line
        <span className="ga-sg-count">{title.length}/{TITLE_MAX}</span>
      </label>
      <div className="ga-voice-row">
        <input
          id="ga-sg-title"
          className="ga-sg-input"
          value={title}
          maxLength={TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="For example: Add an MCQ quiz for Current Affairs"
          required
        />
        <VoiceInputButton compact label="Speak the title" onText={(t) => setTitle((v) => appendSpoken(v, t).slice(0, TITLE_MAX))} />
      </div>

      <label className="ga-sg-label" htmlFor="ga-sg-details">
        Tell us more <small>(optional)</small>
        <span className="ga-sg-count">{details.length}/{DETAILS_MAX}</span>
      </label>
      <div className="ga-voice-field">
        <textarea
          id="ga-sg-details"
          className="ga-sg-input"
          rows={5}
          value={details}
          maxLength={DETAILS_MAX}
          onChange={(e) => setDetails(e.target.value)}
          placeholder="How would it help you? Where on the site should it go?"
        />
        <VoiceInputButton compact label="Speak the details" onText={(t) => setDetails((v) => appendSpoken(v, t).slice(0, DETAILS_MAX))} />
      </div>

      {recordingSupported() ? (
        <div className="ga-sg-voice">
          <span className="ga-sg-label">Or explain it by voice <small>(optional, up to 2 minutes)</small></span>
          <VoiceRecorder label="Record a voice note" maxSeconds={120} onChange={setAudio} />
          <small className="ga-sg-voice-note">Only you and the Guardian Angel team can play it.</small>
        </div>
      ) : null}

      <label className="ga-sg-check">
        <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
        <span>
          Show it on the board
          <small>Others can see it and vote. Untick to send it only to the team.</small>
        </span>
      </label>
      <label className="ga-sg-check">
        <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
        <span>
          Hide my name
          <small>It will show as &ldquo;A CSS Jawan&rdquo;.</small>
        </span>
      </label>

      {error ? <p className="ga-sg-error" role="alert">{error}</p> : null}

      <button type="submit" className="btn btn-primary ga-sg-send" disabled={busy}>
        {busy ? 'Sending...' : 'Send suggestion'}
      </button>
    </form>
  )
}

// ---------------------------------------------------------------- team tools
function AdminTools({ item, onSaved }) {
  const [status, setStatus] = useState(item.status)
  const [reply, setReply] = useState(item.team_reply || '')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  const save = async (hidden = item.hidden) => {
    setBusy(true)
    setNote('')
    try {
      await adminUpdate(item.id, { status, reply, hidden })
      setNote('Saved. The author has been notified.')
      onSaved()
    } catch (err) {
      setNote(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ga-sg-admin">
      <div className="ga-sg-admin-row">
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          {Object.entries(STATUSES).map(([id, s]) => (
            <option key={id} value={id}>{s.label}</option>
          ))}
        </select>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => save()}>
          Save
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => save(!item.hidden)}>
          {item.hidden ? 'Show on board' : 'Hide as spam'}
        </button>
      </div>
      <textarea
        rows={2}
        value={reply}
        maxLength={1000}
        onChange={(e) => setReply(e.target.value)}
        placeholder="Reply from the Guardian Angel team (shown publicly)"
      />
      {note ? <p className="ga-sg-admin-note">{note}</p> : null}
    </div>
  )
}

// ---------------------------------------------------------------- card
function SuggestionCard({ item, authUser, isAdmin, highlighted, onVote, onDelete, onReload }) {
  const cat = categoryOf(item.category)
  const [open, setOpen] = useState(highlighted)
  const long = item.details.length > 220

  return (
    <article id={`s-${item.id}`} className={`ga-sg-card ${highlighted ? 'is-highlight' : ''} ${item.hidden ? 'is-hidden' : ''}`}>
      <button
        type="button"
        className={`ga-sg-vote ${item.voted ? 'is-on' : ''}`}
        onClick={() => onVote(item)}
        aria-pressed={item.voted}
        aria-label={`${item.voted ? 'Remove your vote' : 'Vote for this idea'}, ${item.votes} votes`}
        title={authUser ? (item.voted ? 'Remove your vote' : 'Vote for this idea') : 'Sign in to vote'}
      >
        <Icon d={ARROW_UP} size={18} />
        <strong>{item.votes}</strong>
      </button>

      <div className="ga-sg-body">
        <div className="ga-sg-meta">
          <span className={`ga-sg-tag is-${cat.id}`}>
            <Icon d={cat.icon} size={13} />
            {cat.label}
          </span>
          <StatusBadge status={item.status} />
          {!item.is_public ? <span className="ga-sg-private">Only you and the team</span> : null}
          {item.hidden ? <span className="ga-sg-private">Hidden</span> : null}
        </div>
        <h3 className="ga-sg-title">{item.title}</h3>
        {item.details ? (
          <p className={`ga-sg-details ${long && !open ? 'is-clamped' : ''}`}>{item.details}</p>
        ) : null}
        {long ? (
          <button type="button" className="ga-sg-more" onClick={() => setOpen((v) => !v)}>
            {open ? 'Show less' : 'Read more'}
          </button>
        ) : null}

        {item.audio_path ? (
          <AudioPlayer
            className="ga-sg-player"
            loadSrc={() => voiceUrl(item.audio_path)}
            seconds={item.audio_seconds || 0}
            label={item.mine ? 'Your voice note' : 'Voice note from the author'}
          />
        ) : null}

        {item.team_reply ? (
          <div className="ga-sg-reply">
            <span className="ga-sg-reply-by">Guardian Angel team</span>
            <p>{item.team_reply}</p>
          </div>
        ) : null}

        <div className="ga-sg-foot">
          <span>
            {item.mine ? 'You' : item.author_name} · {timeAgo(item.created_at)}
          </span>
          {isAdmin || (item.mine && item.status === 'new') ? (
            <button type="button" className="ga-sg-link" onClick={() => onDelete(item)}>
              Delete
            </button>
          ) : null}
        </div>

        {isAdmin ? <AdminTools item={item} onSaved={onReload} /> : null}
      </div>
    </article>
  )
}

// ---------------------------------------------------------------- page
const VIEWS = [
  ['top', 'Most wanted'],
  ['new', 'Newest'],
  ['planned', 'Planned'],
  ['done', 'Live now'],
  ['mine', 'My ideas'],
]

export default function SuggestionsPage({ authUser }) {
  const isAdmin = isSuperAdminEmail(authUser?.email)
  const navigate = useNavigate()
  const location = useLocation()
  // Go back to the page the visitor came from; opened directly (no history in the app), go home.
  const close = () => (location.key !== 'default' ? navigate(-1) : navigate('/'))
  const [params] = useSearchParams()
  const focusId = params.get('id')
  const [items, setItems] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [view, setView] = useState('top')
  const [cat, setCat] = useState('all')
  const [toast, setToast] = useState('')

  const reload = useCallback(
    () =>
      fetchBoard()
        .then((list) => {
          setItems(list)
          setLoadError('')
        })
        .catch((err) => setLoadError(err.message)),
    [],
  )

  useEffect(() => {
    reload()
  }, [reload, authUser?.id])

  useEffect(() => {
    if (!focusId || !items) return
    const el = document.getElementById(`s-${focusId}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [focusId, items])

  useEffect(() => {
    if (!toast) return undefined
    const t = setTimeout(() => setToast(''), 3500)
    return () => clearTimeout(t)
  }, [toast])

  const stats = useMemo(() => {
    const list = (items || []).filter((s) => s.is_public && !s.hidden)
    return {
      ideas: list.length,
      votes: list.reduce((n, s) => n + s.votes, 0),
      planned: list.filter((s) => s.status === 'planned' || s.status === 'reviewing').length,
      done: list.filter((s) => s.status === 'done').length,
    }
  }, [items])

  const shown = useMemo(() => {
    let list = items || []
    if (cat !== 'all') list = list.filter((s) => s.category === cat)
    if (view === 'planned') list = list.filter((s) => s.status === 'planned' || s.status === 'reviewing')
    else if (view === 'done') list = list.filter((s) => s.status === 'done')
    else if (view === 'mine') list = list.filter((s) => s.mine)
    else if (view === 'top') list = list.filter((s) => s.status !== 'done' && s.status !== 'not_now')
    if (view === 'new') list = [...list].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    return list
  }, [items, view, cat])

  const vote = async (item) => {
    if (!authUser) {
      setToast('Sign in to vote for ideas.')
      return
    }
    // Show the vote at once, then settle on the server's count.
    setItems((list) => list.map((s) => (s.id === item.id ? { ...s, voted: !s.voted, votes: s.votes + (s.voted ? -1 : 1) } : s)))
    try {
      const votes = await toggleVote(item.id)
      setItems((list) => list.map((s) => (s.id === item.id ? { ...s, votes } : s)))
    } catch (err) {
      setToast(err.message)
      reload()
    }
  }

  const remove = async (item) => {
    if (!window.confirm('Delete this suggestion? This cannot be undone.')) return
    try {
      await deleteSuggestion(item.id)
      if (item.audio_path) removeVoice(item.audio_path).catch(() => {})
      setItems((list) => list.filter((s) => s.id !== item.id))
    } catch (err) {
      setToast(err.message)
    }
  }

  return (
    <main className="page-main ga-sg-page" id="main-content">
      <section className="ga-sg-hero">
        <div className="container ga-sg-hero-bar">
          <button type="button" className="ga-sg-back" onClick={close}>
            <Icon d="M15 18l-6-6 6-6" size={18} />
            Back
          </button>
        </div>
        <div className="container ga-sg-hero-inner">
          <span className="ga-sg-hero-icon"><Icon d={BULB} size={34} /></span>
          <p className="ga-sg-kicker">Suggestion Box</p>
          <h1>Help us build a better Guardian Angel</h1>
          <p className="ga-sg-hero-lead">
            Guardian Angel is free and built for CSS Jawans. Tell us what you need, vote for the ideas you like, and watch them go live.
          </p>
          <dl className="ga-sg-stats">
            <div><dt>Ideas shared</dt><dd>{items ? stats.ideas : '–'}</dd></div>
            <div><dt>Votes cast</dt><dd>{items ? stats.votes : '–'}</dd></div>
            <div><dt>In the works</dt><dd>{items ? stats.planned : '–'}</dd></div>
            <div><dt>Live now</dt><dd>{items ? stats.done : '–'}</dd></div>
          </dl>
        </div>
      </section>

      <section className="container ga-sg-layout">
        <aside className="ga-sg-side">
          <SuggestionForm authUser={authUser} onSent={reload} />
          <ol className="ga-sg-how">
            <li><span><strong>Share</strong> an idea in a line or two.</span></li>
            <li><span><strong>Vote</strong> for the ideas you want most.</span></li>
            <li><span><strong>Hear back</strong> when the team plans or ships it.</span></li>
          </ol>
        </aside>

        <div className="ga-sg-board">
          <div className="ga-sg-toolbar">
            <div className="ga-sg-tabs" role="tablist" aria-label="Show">
              {VIEWS.filter(([id]) => id !== 'mine' || authUser).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={view === id}
                  className={`ga-sg-tab ${view === id ? 'is-on' : ''}`}
                  onClick={() => setView(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <select className="ga-sg-filter" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Topic">
              <option value="all">All topics</option>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </div>

          {loadError ? <p className="ga-sg-error" role="alert">{loadError}</p> : null}
          {!items && !loadError ? (
            <div className="ga-sg-skeletons" aria-hidden="true">
              <div /><div /><div />
            </div>
          ) : null}
          {items && shown.length === 0 ? (
            <div className="ga-sg-empty">
              <Icon d={BULB} size={30} />
              <p>
                {view === 'mine'
                  ? 'You have not shared an idea yet. Your first one is a click away.'
                  : view === 'done'
                    ? 'Nothing here yet. Ideas move here when they go live on the site.'
                    : 'No ideas here yet. Be the first to share one!'}
              </p>
            </div>
          ) : null}

          <div className="ga-sg-list">
            {shown.map((item) => (
              <SuggestionCard
                key={item.id}
                item={item}
                authUser={authUser}
                isAdmin={isAdmin}
                highlighted={item.id === focusId}
                onVote={vote}
                onDelete={remove}
                onReload={reload}
              />
            ))}
          </div>
        </div>
      </section>

      {toast ? (
        <div className="ga-sg-toast" role="status">
          {toast}
          {!authUser ? <Link to="/signin" state={{ from: '/suggestions' }}>Sign in</Link> : null}
        </div>
      ) : null}
    </main>
  )
}
