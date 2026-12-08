import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import '../../styles/knowledge.css'
import Icon from '../../knowledge/Icon.jsx'
import VideoGuide from '../../components/VideoGuide.jsx'
import VoiceInputButton from '../../components/VoiceInputButton.jsx'
import { FollowSubjectButton } from '../../notifications/FollowButtons.jsx'
import { Avatar, Badges, ItemCard } from '../../knowledge/KnowledgeParts.jsx'
import { KINDS, SUBJECT_OPTIONS, fetchFeed, fetchHubStats, fetchMyLikes, setLike, subjectLabel } from '../../knowledge/knowledgeClient.js'

const SORTS = [
  ['new', 'Newest'],
  ['liked', 'Most liked'],
  ['downloaded', 'Most downloaded'],
  ['viewed', 'Most viewed'],
]

const WHY = [
  {
    icon: 'sprout',
    title: 'A reward that keeps growing',
    text: 'Every note you share is sadaqah jariyah. Its reward does not stop when you log off: it continues for as long as any Jawan learns from it, and everyone they go on to teach.',
  },
  {
    icon: 'unlock',
    title: 'Break the paid-notes culture',
    text: "Aspirants across Pakistan still pay for photocopies of someone else's notes. Share yours openly, and the next Jawan never has to buy what you have already given.",
  },
  {
    icon: 'award',
    title: 'Build a name people trust',
    text: 'Every upload grows your public contributor profile: badges, likes, downloads and a link to your Guardian Portfolio. Qualifiers become the mentors the community looks for.',
  },
]

const STEPS = [
  ['Sign in', 'Free, with Google or email. Your name and credentials go on everything you share.'],
  ['Share your work', 'Notes, PDFs, slides, mind maps, lecture videos, audio, or a YouTube or Drive link.'],
  ['Spread it', 'Tag the subject, then share it on WhatsApp, Facebook, LinkedIn and X in one tap.'],
]

function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms)
    return () => window.clearTimeout(t)
  }, [value, ms])
  return v
}

export default function KnowledgeHubPage({ authUser }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const subject = params.get('subject') || ''
  const kind = params.get('kind') || ''
  const sort = params.get('sort') || 'new'
  const [q, setQ] = useState(params.get('q') || '')
  const dq = useDebounced(q)
  const [limit, setLimit] = useState(36)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [stats, setStats] = useState(null)
  const [liked, setLiked] = useState(new Set())
  const libraryRef = useRef(null)

  const setParam = useCallback(
    (key, value) => {
      const next = new URLSearchParams(params)
      if (value) next.set(key, value)
      else next.delete(key)
      setParams(next, { replace: true })
      setLimit(36)
    },
    [params, setParams],
  )

  useEffect(() => {
    const next = new URLSearchParams(params)
    if (dq) next.set('q', dq)
    else next.delete('q')
    if (next.toString() !== params.toString()) setParams(next, { replace: true })
    // only react to the debounced search text
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq])

  useEffect(() => {
    let active = true
    setLoading(true)
    fetchFeed({ subject, kind, q: dq, sort, limit })
      .then((rows) => {
        if (!active) return
        setItems(rows)
        setError('')
      })
      .catch((e) => active && setError(e.message))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [subject, kind, dq, sort, limit])

  useEffect(() => {
    let active = true
    fetchHubStats()
      .then((s) => active && setStats(s))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!authUser || !items.length) return
    fetchMyLikes(authUser.id, items.map((i) => i.id))
      .then(setLiked)
      .catch(() => {})
  }, [authUser, items])

  const onLike = async (item) => {
    if (!authUser) {
      navigate('/signin', { state: { from: '/knowledge-hub', message: 'Sign in to like and share knowledge.' } })
      return
    }
    const was = liked.has(item.id)
    const next = new Set(liked)
    if (was) next.delete(item.id)
    else next.add(item.id)
    setLiked(next)
    setItems((list) => list.map((i) => (i.id === item.id ? { ...i, like_count: Math.max(0, (i.like_count || 0) + (was ? -1 : 1)) } : i)))
    try {
      await setLike(authUser.id, item.id, !was)
    } catch {
      setLiked(liked)
    }
  }

  const shareTo = authUser ? '/knowledge-hub/share' : '/signin'
  const shareState = authUser ? undefined : { from: '/knowledge-hub/share', message: 'Sign in to share your knowledge with every CSS Jawan.' }
  const filtersOn = Boolean(subject || kind || dq)
  const kindCounts = useMemo(() => {
    const c = {}
    for (const i of items) c[i.kind] = (c[i.kind] || 0) + 1
    return c
  }, [items])

  return (
    <main className="page-main kh-page">
      <section className="kh-hero">
        <div className="container kh-hero-inner">
          <div className="kh-hero-copy">
            <p className="kh-kicker">Guardian Knowledge Hub {'·'} Sadaqah Jariyah</p>
            <h1 className="kh-hero-title">
              Share what you know.
              <span> Lift the next Jawan.</span>
            </h1>
            <p className="kh-hero-lead">
              Notes, lectures, slides, mind maps and videos from CSS qualifiers and aspirants, free for everyone. Every file you
              share becomes sadaqah jariyah: knowledge that keeps teaching, and keeps rewarding you, long after you share it.
            </p>
            <div className="kh-hero-actions">
              <Link className="btn btn-primary kh-cta" to={shareTo} state={shareState}>
                <Icon name="upload" size={18} /> Share your knowledge
              </Link>
              <button type="button" className="btn btn-secondary" onClick={() => libraryRef.current?.scrollIntoView({ behavior: 'smooth' })}>
                Browse the library
              </button>
            </div>
          </div>
          <dl className="kh-hero-stats">
            {[
              ['Shared resources', stats?.items],
              ['Contributors', stats?.contributors],
              ['Subjects covered', stats?.subjects],
              ['Downloads', stats?.downloads],
            ].map(([label, value]) => (
              <div key={label} className="kh-stat-tile">
                <dt>{label}</dt>
                <dd>{value == null ? '—' : value.toLocaleString('en-PK')}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <div className="container kh-promo">
        <VideoGuide
          id="kh-promo"
          kicker="Watch"
          src="/media/knowledge-hub-promo.mp4"
          poster="/media/knowledge-hub-promo-poster.webp"
          title="The heirs of the Prophets: share what you know as Sadqah Jaariyah"
          duration="1 min"
        >
          Knowledge was never meant to be sold. See how one set of notes, one lecture or one solved paper you share here keeps
          teaching CSS Jawans across Pakistan, and keeps rewarding you.
        </VideoGuide>
      </div>

      <section className="container kh-jariyah" aria-labelledby="kh-jariyah-title">
        <div className="kh-jariyah-card">
          <div className="kh-jariyah-copy">
            <p className="kh-kicker">Sadaqah jariyah</p>
            <h2 id="kh-jariyah-title">Knowledge is the inheritance of the Prophets</h2>
            <p>
              The Prophets did not leave wealth behind. They left knowledge. When you share what you learned, you pass on that
              same inheritance, and it becomes sadaqah jariyah: a charity whose reward continues for as long as anyone benefits
              from it. One set of notes can guide a Jawan to the civil service, who then serves millions.
            </p>
          </div>
          <figure className="kh-hadith">
            <blockquote>{'\u201c' + 'The scholars are the heirs of the Prophets. The Prophets do not leave behind dinar or dirham (gold or silver coins); rather, they leave behind knowledge. So whoever takes it has taken an abundant share.' + '\u201d'}</blockquote>
            <figcaption>Prophet Muhammad {'\uFDFA'} {'·'} Sunan Abi Dawud 3641, Jami{'\u2019'} at-Tirmidhi 2682</figcaption>
          </figure>
          <figure className="kh-hadith kh-hadith-sm">
            <blockquote>
              {'\u201c'}When a person dies, all their deeds come to an end except three: a continuing charity, knowledge that
              others benefit from, or a righteous child who prays for them.{'\u201d'}
            </blockquote>
            <figcaption>Sahih Muslim 1631</figcaption>
          </figure>
        </div>
      </section>

      <section className="container kh-why" aria-labelledby="kh-why-title">
        <h2 id="kh-why-title" className="kh-section-title">Why share?</h2>
        <div className="kh-why-grid">
          {WHY.map((w) => (
            <article key={w.title} className="kh-why-card">
              <span className="kh-why-icon" aria-hidden="true"><Icon name={w.icon} size={26} /></span>
              <h3>{w.title}</h3>
              <p>{w.text}</p>
            </article>
          ))}
        </div>
        <ol className="kh-steps">
          {STEPS.map(([t, d], i) => (
            <li key={t}>
              <span className="kh-step-num">{i + 1}</span>
              <span>
                <strong>{t}</strong>
                <span>{d}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      {stats?.leaders?.length ? (
        <section className="container kh-leaders" aria-labelledby="kh-leaders-title">
          <div className="kh-section-head">
            <h2 id="kh-leaders-title" className="kh-section-title">Top contributors</h2>
            <p className="kh-muted">The Jawans giving the most back. Tap a name to see everything they have shared.</p>
          </div>
          <div className="kh-leader-row">
            {stats.leaders.map((l, i) => (
              <Link key={l.user_id} className="kh-leader" to={`/knowledge-hub/contributor/${l.user_id}`}>
                <span className="kh-leader-rank">{i + 1}</span>
                <Avatar contributor={l.contributor} size={54} />
                <span className="kh-leader-name">{l.contributor?.display_name || 'Guardian Jawan'}</span>
                <Badges contributor={l.contributor} stats={l} limit={1} />
                <span className="kh-leader-stats">
                  {l.items} shared {'·'} {l.likes} <Icon name="heart" size={13} filled />
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="container kh-library" ref={libraryRef} id="kh-library" aria-labelledby="kh-library-title">
        <div className="kh-section-head">
          <h2 id="kh-library-title" className="kh-section-title">The library</h2>
          <Link className="kh-inline-cta" to={shareTo} state={shareState}>+ Share yours</Link>
        </div>

        <div className="kh-toolbar">
          <span className="ga-voice-row kh-search-row">
            <label className="kh-search">
              <span className="sr-only">Search the library</span>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes, lectures, topics…" />
            </label>
            <VoiceInputButton compact fixedLang="en-US" label="Search by voice" onText={(text) => setQ(text.trim().replace(/[.۔]$/, ''))} />
          </span>
          <select className="kh-select" value={subject} onChange={(e) => setParam('subject', e.target.value)} aria-label="Subject">
            <option value="">All subjects</option>
            {SUBJECT_OPTIONS.map((g) => (
              <optgroup key={g.group} label={g.group}>
                {g.subjects.map(([slug, label]) => (
                  <option key={slug} value={slug}>{label}</option>
                ))}
              </optgroup>
            ))}
          </select>
          <select className="kh-select" value={sort} onChange={(e) => setParam('sort', e.target.value === 'new' ? '' : e.target.value)} aria-label="Sort">
            {SORTS.map(([id, label]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
        </div>

        {subject ? (
          <div className="kh-follow-row">
            <FollowSubjectButton authUser={authUser} subject={subject} label={subjectLabel(subject)} />
            <span className="kh-muted">Get a notification when new {subjectLabel(subject)} notes are shared.</span>
          </div>
        ) : null}

        <div className="kh-kinds" role="tablist" aria-label="Type">
          <button type="button" className={`kh-kind ${!kind ? 'is-on' : ''}`} onClick={() => setParam('kind', '')}>All</button>
          {KINDS.map((k) => (
            <button key={k.id} type="button" className={`kh-kind ${kind === k.id ? 'is-on' : ''}`} onClick={() => setParam('kind', kind === k.id ? '' : k.id)} title={k.hint}>
              <Icon name={k.id} size={15} /> {k.label}
              {!kind && kindCounts[k.id] ? <span className="kh-kind-count">{kindCounts[k.id]}</span> : null}
            </button>
          ))}
        </div>

        {filtersOn ? (
          <p className="kh-filter-note">
            {loading ? 'Searching…' : `${items.length} result${items.length === 1 ? '' : 's'}`}
            {subject ? ` in ${subjectLabel(subject)}` : ''}
            <button type="button" className="kh-clear" onClick={() => { setQ(''); setParams({}, { replace: true }) }}>Clear filters</button>
          </p>
        ) : null}

        {error ? (
          <div className="kh-empty">
            <p>{error}</p>
          </div>
        ) : loading && !items.length ? (
          <div className="kh-grid">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="kh-card kh-skeleton" />
            ))}
          </div>
        ) : items.length ? (
          <>
            <div className="kh-grid">
              {items.map((item, i) => (
                <ItemCard key={item.id} item={item} index={i} liked={liked.has(item.id)} onLike={onLike} />
              ))}
            </div>
            {items.length >= limit ? (
              <button type="button" className="btn btn-secondary kh-more" onClick={() => setLimit((n) => n + 36)} disabled={loading}>
                {loading ? 'Loading…' : 'Load more'}
              </button>
            ) : null}
          </>
        ) : (
          <div className="kh-empty">
            <span className="kh-empty-icon" aria-hidden="true"><Icon name="book" size={40} /></span>
            <h3>{filtersOn ? 'Nothing here yet' : 'Be the first to share'}</h3>
            <p>
              {filtersOn
                ? 'No one has shared this yet. Your notes could be the first that every Jawan finds here.'
                : 'The library is waiting for its first contribution. Share the notes that helped you most.'}
            </p>
            <Link className="btn btn-primary" to={shareTo} state={shareState}>Share your knowledge</Link>
          </div>
        )}
      </section>

      <section className="container kh-closing">
        <div className="kh-closing-card">
          <h2>Your notes could be someone's turning point.</h2>
          <p>
            One clear outline, one solved paper, one recorded lecture. Somewhere in Pakistan a Jawan is searching for exactly what
            is sitting on your laptop. Share it as sadaqah jariyah, and let its reward outlive the exam.
          </p>
          <Link className="btn btn-primary kh-cta" to={shareTo} state={shareState}>Share your knowledge</Link>
        </div>
      </section>
    </main>
  )
}
