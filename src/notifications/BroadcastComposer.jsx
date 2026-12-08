import { useState } from 'react'
import '../styles/notifications.css'
import { sendBroadcast } from './notificationsClient.js'

const TYPES = [
  ['social_post', 'Social media post'],
  ['blog_new', 'Blog'],
  ['youtube_new', 'YouTube video'],
  ['announcement', 'Announcement'],
]

const PLATFORMS = ['Facebook', 'Instagram', 'X (Twitter)', 'LinkedIn', 'TikTok', 'WhatsApp channel', 'YouTube community', 'Other']

/** Admin only: send a notification (bell, pop-up and weekly email) to everyone. */
export default function BroadcastComposer() {
  const [kind, setKind] = useState('social_post')
  const [platform, setPlatform] = useState('Facebook')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  const fullTitle = kind === 'social_post' && title.trim() ? `New on ${platform}: ${title.trim()}` : title.trim()

  const send = async (event) => {
    event.preventDefault()
    if (url.trim() && !/^(https?:\/\/|\/)/i.test(url.trim())) {
      setNote('The link must start with https:// or /')
      return
    }
    if (!window.confirm(`Send "${fullTitle}" to everyone now?`)) return
    setBusy(true)
    setNote('')
    try {
      await sendBroadcast({ kind, title: fullTitle, body, url })
      setNote('Sent. It is in everyone’s bell now, and pop-ups go out within 15 minutes.')
      setTitle('')
      setBody('')
      setUrl('')
    } catch (error) {
      setNote(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="ga-bc" aria-label="Send a notification">
      <h3>Send a notification to everyone</h3>
      <p>
        New YouTube videos, Knowledge Hub documents and member blogs are announced automatically. Use this for social media posts,
        blogs added to the site and anything else.
      </p>
      <form onSubmit={send}>
        <div className="ga-np-options" role="radiogroup" aria-label="Type">
          {TYPES.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={kind === id}
              className={`ga-np-chip ${kind === id ? 'is-on' : ''}`}
              onClick={() => setKind(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="ga-bc-grid">
          {kind === 'social_post' ? (
            <label>
              Platform
              <select value={platform} onChange={(e) => setPlatform(e.target.value)}>
                {PLATFORMS.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="is-wide">
            Title
            <input value={title} maxLength={170} onChange={(e) => setTitle(e.target.value)} placeholder="For example: 5 tips for the CSS Essay paper" required />
          </label>
          <label className="is-wide">
            <span>
              Message <small>(optional)</small>
            </span>
            <textarea rows={2} value={body} maxLength={600} onChange={(e) => setBody(e.target.value)} placeholder="One or two lines about it" />
          </label>
          <label className="is-wide">
            Link
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://facebook.com/... or /blogs/..." />
          </label>
        </div>
        {fullTitle ? <p className="ga-bc-preview">Preview: <strong>{fullTitle}</strong></p> : null}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Sending...' : 'Send to everyone'}
        </button>
        {note ? <p className="ga-bc-note" role="status">{note}</p> : null}
      </form>
    </section>
  )
}
