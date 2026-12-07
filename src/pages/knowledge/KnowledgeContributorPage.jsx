import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import '../../styles/knowledge.css'
import Icon from '../../knowledge/Icon.jsx'
import { Avatar, Badges, ItemCard } from '../../knowledge/KnowledgeParts.jsx'
import { FollowContributorButton } from '../../notifications/FollowButtons.jsx'
import { STATUSES, fetchContributor, subjectLabel } from '../../knowledge/knowledgeClient.js'

export default function KnowledgeContributorPage({ authUser }) {
  const { userId } = useParams()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [subject, setSubject] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    fetchContributor(userId)
      .then((d) => {
        if (!active) return
        setData(d)
        document.title = `${d.contributor?.display_name || 'Contributor'} | Guardian Knowledge Hub`
      })
      .catch((e) => active && setError(e.message))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [userId])

  const shown = useMemo(() => (data?.items || []).filter((i) => !subject || i.subject === subject), [data, subject])
  const isMe = authUser?.id === userId

  if (loading) {
    return (
      <main className="page-main kh-page">
        <section className="container kh-profile">
          <div className="kh-profile-head kh-skeleton" />
        </section>
      </main>
    )
  }
  if (error || !data) {
    return (
      <main className="page-main kh-page">
        <section className="container kh-empty">
          <h1>Profile not available</h1>
          <p>{error || 'This contributor could not be found.'}</p>
          <Link className="btn btn-primary" to="/knowledge-hub">Back to the Knowledge Hub</Link>
        </section>
      </main>
    )
  }

  const { contributor, stats, portfolioSlug } = data
  const c = contributor || { user_id: userId, display_name: 'Guardian Jawan', status: 'aspirant' }
  const statusLabel = STATUSES.find((s) => s.id === c.status)?.label

  return (
    <main className="page-main kh-page">
      <section className="container kh-profile">
        <Link className="kh-back" to="/knowledge-hub"><Icon name="back" size={16} /> Knowledge Hub</Link>
        <div className="kh-profile-head">
          <Avatar contributor={c} size={108} />
          <div className="kh-profile-id">
            <h1>
              {c.display_name || 'Guardian Jawan'}
              {c.verified ? <span className="kh-verified kh-verified-lg" title="Verified by Guardian Angel"><Icon name="check" size={16} /></span> : null}
            </h1>
            {c.headline ? <p className="kh-profile-headline">{c.headline}</p> : null}
            <p className="kh-muted">
              {[statusLabel, c.city].filter(Boolean).join(' · ')}
            </p>
            <Badges contributor={c} stats={stats} limit={5} />
            <div className="kh-profile-actions">
              {isMe ? null : <FollowContributorButton authUser={authUser} contributorId={userId} name={c.display_name} />}
              {portfolioSlug ? (
                <Link className="btn btn-secondary" to={`/p/${portfolioSlug}`}>View portfolio</Link>
              ) : isMe ? (
                <Link className="btn btn-secondary" to="/guardian-portfolio/edit">Create my portfolio</Link>
              ) : null}
              {isMe ? (
                <>
                  <Link className="btn btn-secondary" to="/knowledge-hub/share?step=profile">Edit my card</Link>
                  <Link className="btn btn-primary" to="/knowledge-hub/share">Share something new</Link>
                </>
              ) : null}
            </div>
          </div>
        </div>

        <dl className="kh-profile-stats">
          {[
            ['Contributions', stats.items],
            ['Likes received', stats.likes],
            ['Downloads', stats.downloads],
            ['Views', stats.views],
          ].map(([label, value]) => (
            <div key={label} className="kh-stat-tile">
              <dt>{label}</dt>
              <dd>{(value || 0).toLocaleString('en-PK')}</dd>
            </div>
          ))}
        </dl>

        {stats.subjects.length ? (
          <div className="kh-kinds kh-subject-chips">
            <button type="button" className={`kh-kind ${!subject ? 'is-on' : ''}`} onClick={() => setSubject('')}>All subjects</button>
            {stats.subjects.map((s) => (
              <button key={s} type="button" className={`kh-kind ${subject === s ? 'is-on' : ''}`} onClick={() => setSubject(subject === s ? '' : s)}>
                {subjectLabel(s)}
              </button>
            ))}
          </div>
        ) : null}

        {shown.length ? (
          <div className="kh-grid">
            {shown.map((item, i) => (
              <ItemCard key={item.id} item={{ ...item, contributor: c }} index={i} />
            ))}
          </div>
        ) : (
          <div className="kh-empty">
            <span className="kh-empty-icon" aria-hidden="true"><Icon name="sprout" size={40} /></span>
            <h3>{isMe ? 'Your first contribution starts here' : 'Nothing shared yet'}</h3>
            {isMe ? <Link className="btn btn-primary" to="/knowledge-hub/share">Share your knowledge</Link> : null}
          </div>
        )}
      </section>
    </main>
  )
}
