import { useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icon.jsx'
import { appCan, postToApp } from '../utils/nativeApp.js'
import {
  KIND_LABEL,
  badgesFor,
  bump,
  driveId,
  extensionOf,
  formatSize,
  initials,
  itemPath,
  shareUrl,
  socialLinks,
  subjectLabel,
  timeAgo,
} from './knowledgeClient.js'

export function Avatar({ contributor, size = 40 }) {
  const name = contributor?.display_name || 'Guardian Jawan'
  return contributor?.avatarUrl ? (
    <img className="kh-avatar" src={contributor.avatarUrl} alt="" width={size} height={size} style={{ width: size, height: size }} loading="lazy" />
  ) : (
    <span className="kh-avatar kh-avatar-initials" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">
      {initials(name)}
    </span>
  )
}

export function Badges({ contributor, stats, limit = 3 }) {
  const list = badgesFor(contributor, stats).slice(0, limit)
  if (!list.length) return null
  return (
    <span className="kh-badges">
      {list.map((b) => (
        <span key={b.id} className={`kh-badge kh-badge-${b.tone}`}>
          {b.id === 'verified' ? <Icon name="check" size={12} /> : null}
          {b.label}
        </span>
      ))}
    </span>
  )
}

export function ContributorChip({ contributor, compact = false }) {
  const name = contributor?.display_name || 'Guardian Jawan'
  return (
    <Link className={`kh-chip ${compact ? 'kh-chip-compact' : ''}`} to={`/knowledge-hub/contributor/${contributor?.user_id}`} onClick={(e) => e.stopPropagation()}>
      <Avatar contributor={contributor} size={compact ? 26 : 34} />
      <span className="kh-chip-text">
        <span className="kh-chip-name">
          {name}
          {contributor?.verified ? <span className="kh-verified" title="Verified by Guardian Angel"><Icon name="check" size={11} /></span> : null}
        </span>
        {!compact && contributor?.headline ? <span className="kh-chip-headline">{contributor.headline}</span> : null}
      </span>
    </Link>
  )
}

export function Cover({ item, large = false }) {
  if (item.thumbUrl) {
    const top = ['notes', 'document', 'slides'].includes(item.kind)
    return <img className={`kh-cover-img ${top ? 'kh-cover-top' : ''}`} src={item.thumbUrl} alt="" loading="lazy" />
  }
  if (item.youtube) {
    return <img className="kh-cover-img" src={`https://i.ytimg.com/vi/${item.youtube}/hqdefault.jpg`} alt="" loading="lazy" />
  }
  const ext = item.file_name ? extensionOf(item.file_name).toUpperCase() : item.kind === 'link' ? 'LINK' : ''
  return (
    <span className={`kh-cover-art kh-cover-${item.kind}`}>
      <Icon name={item.kind} size={46} className="kh-cover-icon" />
      {ext ? <span className="kh-cover-ext">{ext}</span> : null}
      {large ? null : <span className="kh-cover-subject">{subjectLabel(item.subject)}</span>}
    </span>
  )
}

export function ItemCard({ item, liked, onLike, index = 0 }) {
  return (
    <article className="kh-card" style={{ '--i': index % 12 }}>
      <Link className="kh-card-link" to={itemPath(item)} aria-label={item.title}>
        <span className="kh-card-cover">
          <Cover item={item} />
          <span className="kh-kind-pill">
            <Icon name={item.kind} size={13} /> {KIND_LABEL[item.kind]}
          </span>
          {item.kind === 'video' || item.youtube ? <span className="kh-play" aria-hidden="true"><Icon name="play" size={22} /></span> : null}
        </span>
        <span className="kh-card-body">
          <span className="kh-card-subject">{subjectLabel(item.subject)}</span>
          <span className="kh-card-title">{item.title}</span>
          {item.description ? <span className="kh-card-desc">{item.description}</span> : null}
        </span>
      </Link>
      <div className="kh-card-foot">
        <ContributorChip contributor={item.contributor} compact />
        <span className="kh-card-stats">
          <button
            type="button"
            className={`kh-like ${liked ? 'is-liked' : ''}`}
            onClick={() => onLike?.(item)}
            aria-pressed={Boolean(liked)}
            aria-label={liked ? 'Remove like' : 'Like'}
          >
            <Icon name="heart" size={16} filled={Boolean(liked)} className="kh-heart" /> {item.like_count || 0}
          </button>
          <span className="kh-stat" title="Downloads"><Icon name="download" size={15} /> {item.download_count || 0}</span>
        </span>
      </div>
    </article>
  )
}

export function ShareBar({ item, onShared }) {
  const [copied, setCopied] = useState(false)
  const url = shareUrl(item)
  const links = socialLinks(item, url)
  // The Android app opens its own share sheet (WhatsApp, Gmail, Messenger and every other installed app).
  const appShare = appCan('share')
  const canShare = appShare || (typeof navigator !== 'undefined' && Boolean(navigator.share))
  const nativeShare = async () => {
    if (appShare) {
      if (postToApp({ type: 'ga_share', title: item.title, text: `${item.title}: free on Guardian Angel`, url })) {
        bump(item.id, 'share')
        onShared?.()
      }
      return
    }
    try {
      await navigator.share({ title: item.title, text: `${item.title} on Guardian Angel`, url })
      bump(item.id, 'share')
      onShared?.()
    } catch {
      // cancelled
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      bump(item.id, 'share')
      onShared?.()
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      window.prompt('Copy this link', url)
    }
  }
  return (
    <div className="kh-sharebar">
      {canShare ? (
        <button type="button" className="kh-share-btn kh-share-native" onClick={nativeShare}>Share</button>
      ) : null}
      {links.map((l) => (
        <a
          key={l.id}
          className={`kh-share-btn kh-share-${l.id}`}
          href={l.href}
          target={l.id === 'email' ? undefined : '_blank'}
          rel="noreferrer"
          onClick={() => {
            bump(item.id, 'share')
            onShared?.()
          }}
        >
          {l.label}
        </a>
      ))}
      <button type="button" className={`kh-share-btn kh-share-copy ${copied ? 'is-done' : ''}`} onClick={copy}>
        {copied ? 'Link copied' : 'Copy link'}
      </button>
    </div>
  )
}

/** In-page preview for every supported format. */
export function Preview({ item }) {
  const ext = extensionOf(item.file_name)
  if (item.youtube) {
    return (
      <div className="kh-frame kh-frame-video">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${item.youtube}`}
          title={item.title}
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          loading="lazy"
        />
      </div>
    )
  }
  const drive = driveId(item.external_url)
  if (drive) {
    return (
      <div className="kh-frame kh-frame-doc">
        <iframe src={`https://drive.google.com/file/d/${drive}/preview`} title={item.title} loading="lazy" allow="autoplay" />
      </div>
    )
  }
  if (item.kind === 'link') {
    return (
      <a className="kh-link-preview" href={item.external_url} target="_blank" rel="noreferrer">
        <Icon name="link" size={42} className="kh-cover-icon" />
        <span>
          <strong>Open the shared link</strong>
          <span className="kh-muted">{item.external_url}</span>
        </span>
      </a>
    )
  }
  if (item.kind === 'image') return <img className="kh-preview-img" src={item.fileUrl} alt={item.title} />
  if (item.kind === 'video') {
    return (
      <div className="kh-frame kh-frame-video">
        <video src={item.fileUrl} poster={item.thumbUrl || undefined} controls playsInline preload="metadata" />
      </div>
    )
  }
  if (item.kind === 'audio') return <audio className="kh-preview-audio" src={item.fileUrl} controls preload="metadata" />
  if (ext === 'pdf') {
    return (
      <div className="kh-frame kh-frame-doc">
        <iframe src={`${item.fileUrl}#view=FitH`} title={item.title} loading="lazy" />
      </div>
    )
  }
  if (['doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx'].includes(ext)) {
    return (
      <div className="kh-frame kh-frame-doc">
        <iframe
          src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(item.fileUrl)}`}
          title={item.title}
          loading="lazy"
        />
      </div>
    )
  }
  return (
    <div className="kh-link-preview">
      <Icon name={item.kind} size={46} className="kh-cover-icon" />
      <span>
        <strong>{item.file_name}</strong>
        <span className="kh-muted">Preview is not available for this format. Download it to open.</span>
      </span>
    </div>
  )
}

export function Meta({ item }) {
  return (
    <span className="kh-meta">
      <span>{subjectLabel(item.subject)}</span>
      <span>{KIND_LABEL[item.kind]}</span>
      {item.file_size ? <span>{formatSize(item.file_size)}</span> : null}
      <span>{timeAgo(item.created_at)}</span>
    </span>
  )
}
