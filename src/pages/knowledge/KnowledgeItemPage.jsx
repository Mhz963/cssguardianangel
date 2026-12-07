import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import '../../styles/knowledge.css'
import Icon from '../../knowledge/Icon.jsx'
import { Badges, ContributorChip, ItemCard, Meta, Preview, ShareBar } from '../../knowledge/KnowledgeParts.jsx'
import { FollowContributorButton } from '../../notifications/FollowButtons.jsx'
import { bump, deleteItem, fetchItem, fetchMyLikes, reportItem, setLike, subjectLabel } from '../../knowledge/knowledgeClient.js'

const REASONS = [
  ['copyright', "It's someone else's work or a paid book"],
  ['wrong', 'It has wrong or misleading information'],
  ['spam', "It's spam or not about CSS"],
  ['offensive', "It's offensive"],
  ['other', 'Something else'],
]

export default function KnowledgeItemPage({ authUser }) {
  const [afterDownload, setAfterDownload] = useState(false)
  const { id } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [liked, setLiked] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [reason, setReason] = useState('copyright')
  const [details, setDetails] = useState('')
  const [reported, setReported] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    fetchItem(id)
      .then((d) => {
        if (!active) return
        setData(d)
        if (d?.item) {
          bump(d.item.id, 'view')
          document.title = `${d.item.title} | Guardian Knowledge Hub`
        }
      })
      .catch((e) => active && setError(e.message))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [id])

  useEffect(() => {
    if (!authUser || !data?.item) return
    fetchMyLikes(authUser.id, [data.item.id]).then((s) => setLiked(s.has(data.item.id))).catch(() => {})
  }, [authUser, data?.item])

  if (loading) {
    return (
      <main className="page-main kh-page">
        <section className="container kh-item">
          <div className="kh-frame kh-skeleton" />
        </section>
      </main>
    )
  }
  if (error || !data?.item) {
    return (
      <main className="page-main kh-page">
        <section className="container kh-empty">
          <span className="kh-empty-icon" aria-hidden="true"><Icon name="search" size={40} /></span>
          <h1>{error ? 'Something went wrong' : 'This resource is not available'}</h1>
          <p>{error || 'It may have been removed by its contributor.'}</p>
          <Link className="btn btn-primary" to="/knowledge-hub">Back to the Knowledge Hub</Link>
        </section>
      </main>
    )
  }

  const { item, related } = data
  const isOwner = authUser?.id === item.user_id

  const toggleLike = async () => {
    if (!authUser) {
      navigate('/signin', { state: { from: `/knowledge-hub/${item.id}`, message: 'Sign in to like this.' } })
      return
    }
    const next = !liked
    setLiked(next)
    setData((d) => ({ ...d, item: { ...d.item, like_count: Math.max(0, (d.item.like_count || 0) + (next ? 1 : -1)) } }))
    try {
      await setLike(authUser.id, item.id, next)
    } catch {
      setLiked(!next)
    }
  }

  const sendReport = async () => {
    if (!authUser) {
      navigate('/signin', { state: { from: `/knowledge-hub/${item.id}`, message: 'Sign in to report this.' } })
      return
    }
    try {
      await reportItem(authUser.id, item.id, reason, details)
      setReported(true)
    } catch (e) {
      setError(e.message)
    }
  }

  const remove = async () => {
    if (!window.confirm('Delete this from the Knowledge Hub? This cannot be undone.')) return
    try {
      await deleteItem(item)
      navigate(`/knowledge-hub/contributor/${authUser.id}`)
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <main className="page-main kh-page">
      <section className="container kh-item">
        <nav className="kh-crumbs">
          <Link to="/knowledge-hub">Knowledge Hub</Link>
          <span aria-hidden="true">/</span>
          <Link to={`/knowledge-hub?subject=${item.subject}`}>{subjectLabel(item.subject)}</Link>
        </nav>

        <div className="kh-item-grid">
          <div className="kh-item-main">
            <Preview item={item} />
            <h1 className="kh-item-title">{item.title}</h1>
            <Meta item={item} />
            {item.tags.length ? (
              <p className="kh-tags">
                {item.tags.map((t) => (
                  <Link key={t} className="kh-tag" to={`/knowledge-hub?q=${encodeURIComponent(t)}`}>#{t}</Link>
                ))}
              </p>
            ) : null}
            {item.description ? <p className="kh-item-desc">{item.description}</p> : null}

            <div className="kh-item-actions">
              <button type="button" className={`kh-like kh-like-big ${liked ? 'is-liked' : ''}`} onClick={toggleLike} aria-pressed={liked}>
                <Icon name="heart" size={18} filled={liked} className="kh-heart" /> {liked ? 'Liked' : 'Like'} {'·'} {item.like_count || 0}
              </button>
              {item.fileUrl ? (
                <a className="btn btn-primary" href={item.fileUrl} download={item.file_name || true} target="_blank" rel="noreferrer" onClick={() => {
                  bump(item.id, 'download')
                  setAfterDownload(true)
                }}>
                  <Icon name="download" size={18} /> Download
                </a>
              ) : (
                <a className="btn btn-primary" href={item.external_url} target="_blank" rel="noreferrer" onClick={() => {
                  bump(item.id, 'download')
                  setAfterDownload(true)
                }}>
                  Open link <Icon name="external" size={16} />
                </a>
              )}
              <span className="kh-counts">
                {item.view_count || 0} views {'·'} {item.download_count || 0} downloads {'·'} {item.share_count || 0} shares
              </span>
            </div>

            <div className={`kh-share-box ${afterDownload ? 'kh-share-box-nudge' : ''}`}>
              <h2>{afterDownload ? 'Found it useful? Share it with your study group' : 'Share it with your study circle'}</h2>
              <ShareBar item={item} />
            </div>

            <div className="kh-report">
              {isOwner ? (
                <button type="button" className="kh-text-btn kh-danger" onClick={remove}>Delete this contribution</button>
              ) : reported ? (
                <p className="kh-muted">Thank you. We will review this report.</p>
              ) : reportOpen ? (
                <div className="kh-report-form">
                  <strong>What is wrong with it?</strong>
                  {REASONS.map(([value, label]) => (
                    <label key={value} className="kh-radio">
                      <input type="radio" name="reason" value={value} checked={reason === value} onChange={() => setReason(value)} />
                      {label}
                    </label>
                  ))}
                  <textarea rows={2} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Anything we should know (optional)" />
                  <div className="kh-actions">
                    <button type="button" className="btn btn-secondary" onClick={() => setReportOpen(false)}>Cancel</button>
                    <button type="button" className="btn btn-primary" onClick={sendReport}>Send report</button>
                  </div>
                </div>
              ) : (
                <button type="button" className="kh-text-btn" onClick={() => setReportOpen(true)}><Icon name="flag" size={15} /> Report this</button>
              )}
            </div>
          </div>

          <aside className="kh-item-side">
            <div className="kh-author-card">
              <p className="kh-kicker">Shared by</p>
              <ContributorChip contributor={item.contributor} />
              <Badges contributor={item.contributor} stats={{}} limit={3} />
              <FollowContributorButton authUser={authUser} contributorId={item.user_id} name={item.contributor?.display_name} />
              <Link className="btn btn-secondary kh-author-more" to={`/knowledge-hub/contributor/${item.user_id}`}>See all their contributions</Link>
            </div>
            <div className="kh-give-card">
              <strong>Have notes like these?</strong>
              <p>Someone helped you. Pass it on to the next Jawan, as sadaqah jariyah that keeps rewarding you.</p>
              <Link className="btn btn-primary" to={authUser ? '/knowledge-hub/share' : '/signin'} state={authUser ? undefined : { from: '/knowledge-hub/share' }}>
                Share your knowledge
              </Link>
            </div>
          </aside>
        </div>

        {related.length ? (
          <section className="kh-related">
            <h2 className="kh-section-title">More in {subjectLabel(item.subject)}</h2>
            <div className="kh-grid">
              {related.map((r, i) => (
                <ItemCard key={r.id} item={r} index={i} />
              ))}
            </div>
          </section>
        ) : null}
      </section>
    </main>
  )
}
