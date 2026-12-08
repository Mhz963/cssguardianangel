import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import '../../styles/knowledge.css'
import Icon from '../../knowledge/Icon.jsx'
import { Avatar, Badges, ShareBar } from '../../knowledge/KnowledgeParts.jsx'
import {
  ACCEPT,
  KINDS,
  STATUSES,
  SUBJECT_OPTIONS,
  driveId,
  fetchMyContributor,
  formatSize,
  itemPath,
  kindForFile,
  makeCover,
  saveMyContributor,
  shareItem,
  toHttpUrl,
  uploadAvatar,
  validateFile,
  youTubeId,
} from '../../knowledge/knowledgeClient.js'

import VoiceInputButton from '../../components/VoiceInputButton.jsx'
import { appendSpoken } from '../../utils/voiceInput.js'
import VoiceRecorder from '../../voice/VoiceRecorder.jsx'
import { extensionFor, recordingSupported } from '../../voice/useRecorder.js'

const STEP_LABELS = ['About you', 'Your file', 'Details', 'Publish']
const THIS_YEAR = new Date().getFullYear()

export default function KnowledgeSharePage({ authUser }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const profileOnly = params.get('step') === 'profile'
  const [step, setStep] = useState(0)
  const [profile, setProfile] = useState(null)
  const [profileDraft, setProfileDraft] = useState({ display_name: authUser.fullName || '', headline: '', status: 'aspirant', qualifier_year: '', city: '' })
  const [profileBusy, setProfileBusy] = useState(false)
  const [mode, setMode] = useState('file')
  const [file, setFile] = useState(null)
  const [cover, setCover] = useState(null)
  const [coverUrl, setCoverUrl] = useState('')
  const [link, setLink] = useState('')
  const [kind, setKind] = useState('notes')
  const [title, setTitle] = useState('')
  const [subject, setSubject] = useState('')
  const [tags, setTags] = useState([])
  const [tagInput, setTagInput] = useState('')
  const [description, setDescription] = useState('')
  const [rights, setRights] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef(null)

  useEffect(() => {
    let active = true
    fetchMyContributor(authUser.id)
      .then((c) => {
        if (!active) return
        if (c) {
          setProfile(c)
          setProfileDraft({ display_name: c.display_name, headline: c.headline, status: c.status, qualifier_year: c.qualifier_year || '', city: c.city, avatar_path: c.avatar_path, avatarUrl: c.avatarUrl })
          if (!profileOnly) setStep(1)
        }
      })
      .catch((e) => active && setError(e.message))
    return () => {
      active = false
    }
  }, [authUser.id, profileOnly])

  useEffect(() => () => coverUrl && URL.revokeObjectURL(coverUrl), [coverUrl])

  const pickFile = async (f) => {
    setError('')
    const problem = validateFile(f)
    if (problem) {
      setError(problem)
      return
    }
    setFile(f)
    setKind(kindForFile(f))
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim().slice(0, 140))
    setCover(null)
    setCoverUrl('')
    if (kindForFile(f) === 'image') {
      setCoverUrl(URL.createObjectURL(f))
    } else {
      const blob = await makeCover(f)
      if (blob) {
        setCover(blob)
        setCoverUrl(URL.createObjectURL(blob))
      }
    }
  }

  const linkInfo = useMemo(() => {
    const url = toHttpUrl(link)
    if (!url) return null
    const yt = youTubeId(url)
    if (yt) return { label: 'YouTube video', thumb: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` }
    if (driveId(url)) return { label: 'Google Drive file', thumb: '' }
    try {
      return { label: new URL(url).hostname.replace(/^www\./, ''), thumb: '' }
    } catch {
      return null
    }
  }, [link])

  const addTag = (raw) => {
    const t = String(raw || '').trim().replace(/^#/, '').slice(0, 30)
    if (!t || tags.includes(t) || tags.length >= 8) return
    setTags([...tags, t])
    setTagInput('')
  }

  const saveProfile = async () => {
    setError('')
    setProfileBusy(true)
    try {
      const saved = await saveMyContributor(authUser, profileDraft)
      setProfile(saved)
      if (profileOnly) navigate(`/knowledge-hub/contributor/${authUser.id}`)
      else setStep(1)
    } catch (e) {
      setError(e.message)
    } finally {
      setProfileBusy(false)
    }
  }

  const onAvatar = async (f) => {
    if (!f) return
    setError('')
    try {
      const res = await uploadAvatar(authUser.id, f)
      setProfileDraft((d) => ({ ...d, ...res }))
    } catch (e) {
      setError(e.message)
    }
  }

  const canNext = [
    Boolean(profileDraft.display_name.trim()),
    mode === 'file' ? Boolean(file) : Boolean(linkInfo),
    title.trim().length >= 3 && Boolean(subject),
    rights,
  ]

  const publish = async () => {
    setError('')
    setBusy(true)
    setProgress(0)
    try {
      const item = await shareItem({
        userId: authUser.id,
        file: mode === 'file' ? file : null,
        thumbBlob: mode === 'file' ? cover : null,
        externalUrl: mode === 'link' ? link : '',
        title,
        description,
        subject,
        kind: mode === 'file' ? kind : 'link',
        tags,
        onProgress: setProgress,
      })
      setDone(item)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <main className="page-main kh-page">
        <section className="container kh-done">
          <div className="kh-done-burst" aria-hidden="true"><Icon name="sprout" size={44} /></div>
          <h1>JazakAllah khair. Your sadaqah jariyah has begun.</h1>
          <p>
            <strong>{done.title}</strong> is now in the Knowledge Hub for every CSS Jawan. May every Jawan who learns from it add to
            your reward. Share it where your friends prepare, so it reaches the people who need it.
          </p>
          <ShareBar item={done} />
          <div className="kh-done-actions">
            <Link className="btn btn-primary" to={itemPath(done)}>View it</Link>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setDone(null)
                setFile(null)
                setLink('')
                setTitle('')
                setDescription('')
                setTags([])
                setRights(false)
                setCover(null)
                setCoverUrl('')
                setStep(1)
              }}
            >
              Share another
            </button>
            <Link className="btn btn-secondary" to={`/knowledge-hub/contributor/${authUser.id}`}>My contributions</Link>
          </div>
        </section>
      </main>
    )
  }

  return (
    <main className="page-main kh-page">
      <section className="container kh-share">
        <Link className="kh-back" to="/knowledge-hub"><Icon name="back" size={16} /> Knowledge Hub</Link>
        <h1 className="kh-share-title">{profileOnly ? 'Your contributor card' : 'Share your knowledge'}</h1>
        <p className="kh-muted kh-share-lead">
          {profileOnly
            ? 'This is how you appear on everything you share.'
            : 'Takes a minute. What you share stays free for every CSS Jawan, with your name on it, as sadaqah jariyah that keeps rewarding you.'}
        </p>

        {!profileOnly ? (
          <ol className="kh-stepper">
            {STEP_LABELS.map((label, i) => (
              <li key={label} className={`${i === step ? 'is-current' : ''} ${i < step ? 'is-done' : ''}`}>
                <button type="button" onClick={() => i < step && setStep(i)} disabled={i > step}>
                  <span className="kh-stepper-dot">{i < step ? <Icon name="check" size={14} /> : i + 1}</span>
                  <span className="kh-stepper-label">{label}</span>
                </button>
              </li>
            ))}
          </ol>
        ) : null}

        <div className="kh-panel">
          {step === 0 || profileOnly ? (
            <div className="kh-form">
              <div className="kh-profile-preview">
                <Avatar contributor={{ ...profileDraft }} size={72} />
                <div>
                  <strong>{profileDraft.display_name || 'Your name'}</strong>
                  <span className="kh-muted">{profileDraft.headline || 'Your headline, e.g. "CSS 2025, PAS | I share my Pakistan Affairs notes"'}</span>
                  <Badges contributor={{ ...profileDraft, verified: profile?.verified }} stats={{}} />
                </div>
                <label className="btn btn-secondary kh-file-btn">
                  {profileDraft.avatarUrl ? 'Change photo' : 'Add photo'}
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => onAvatar(e.target.files?.[0])} hidden />
                </label>
              </div>
              <label>
                Name shown on your contributions
                <input value={profileDraft.display_name} maxLength={80} onChange={(e) => setProfileDraft({ ...profileDraft, display_name: e.target.value })} required />
              </label>
              <label>
                <span className="kh-label">Headline <span className="kh-muted">(optional)</span></span>
                <input value={profileDraft.headline} maxLength={140} placeholder="e.g. CSS 2025 qualifier, PAS | Pakistan Affairs and Essay" onChange={(e) => setProfileDraft({ ...profileDraft, headline: e.target.value })} />
              </label>
              <div className="kh-row">
                <label>
                  I am a
                  <select value={profileDraft.status} onChange={(e) => setProfileDraft({ ...profileDraft, status: e.target.value })}>
                    {STATUSES.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </label>
                {profileDraft.status === 'qualifier' ? (
                  <label>
                    Qualified in
                    <select value={profileDraft.qualifier_year || ''} onChange={(e) => setProfileDraft({ ...profileDraft, qualifier_year: e.target.value })}>
                      <option value="">Year</option>
                      {Array.from({ length: 30 }, (_, i) => THIS_YEAR - i).map((y) => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <label>
                  <span className="kh-label">City <span className="kh-muted">(optional)</span></span>
                  <input value={profileDraft.city} maxLength={60} onChange={(e) => setProfileDraft({ ...profileDraft, city: e.target.value })} />
                </label>
              </div>
              <p className="kh-note">
                Credentials you enter show as you write them. A gold <strong>Verified</strong> badge is added only after
                Guardian Angel confirms them.
              </p>
              <div className="kh-actions">
                <button type="button" className="btn btn-primary" onClick={saveProfile} disabled={!canNext[0] || profileBusy}>
                  {profileBusy ? 'Saving…' : profileOnly ? 'Save my card' : 'Save and continue'}
                </button>
              </div>
            </div>
          ) : null}

          {!profileOnly && step === 1 ? (
            <div className="kh-form">
              <div className="kh-mode" role="tablist">
                <button type="button" className={mode === 'file' ? 'is-on' : ''} onClick={() => setMode('file')}><Icon name="upload" size={16} /> Upload a file</button>
                <button type="button" className={mode === 'link' ? 'is-on' : ''} onClick={() => setMode('link')}><Icon name="link" size={16} /> Share a link</button>
              </div>
              {mode === 'file' ? (
                <>
                  <div
                    className={`kh-drop ${dragging ? 'is-drag' : ''} ${file ? 'has-file' : ''}`}
                    onDragOver={(e) => {
                      e.preventDefault()
                      setDragging(true)
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault()
                      setDragging(false)
                      pickFile(e.dataTransfer.files?.[0])
                    }}
                    onClick={() => inputRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
                  >
                    <input ref={inputRef} type="file" accept={ACCEPT} hidden onChange={(e) => pickFile(e.target.files?.[0])} />
                    {file ? (
                      <div className="kh-drop-file">
                        {coverUrl ? <img className={['notes', 'document', 'slides'].includes(kind) ? 'kh-cover-top' : ''} src={coverUrl} alt="" /> : <Icon name={kind} size={40} className="kh-cover-icon" />}
                        <span>
                          <strong>{file.name}</strong>
                          <span className="kh-muted">{formatSize(file.size)} {'·'} click to change</span>
                        </span>
                      </div>
                    ) : (
                      <>
                        <span className="kh-drop-icon" aria-hidden="true"><Icon name="upload" size={40} /></span>
                        <strong>Drop your file here, or click to choose</strong>
                        <span className="kh-muted">PDF, Word, PowerPoint, Excel, images, video (MP4) or audio, up to 50 MB</span>
                      </>
                    )}
                  </div>
                  {file ? (
                    <div className="kh-kind-pick">
                      <span className="kh-muted">Shared as</span>
                      {KINDS.filter((k) => k.id !== 'link').map((k) => (
                        <button key={k.id} type="button" className={`kh-kind ${kind === k.id ? 'is-on' : ''}`} onClick={() => setKind(k.id)}>
                          <Icon name={k.id} size={15} /> {k.label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {recordingSupported() ? (
                    <div className="kh-record">
                      <p className="kh-record-title">
                        <strong>Or record an audio lecture now</strong>
                        <span className="kh-muted">Explain a topic in your own voice, up to 30 minutes. Listen back before you share it.</span>
                      </p>
                      <VoiceRecorder
                        label="Start recording"
                        maxSeconds={30 * 60}
                        onChange={async (rec) => {
                          if (!rec) return
                          const name = `Audio lecture ${new Date().toLocaleDateString('en-GB')}.${extensionFor(rec.mime)}`
                          await pickFile(new File([rec.blob], name.replace(/\//g, '-'), { type: rec.mime.split(';')[0] }))
                          setKind('audio')
                        }}
                      />
                    </div>
                  ) : null}
                  <p className="kh-note">Long lecture videos work best on YouTube: upload there, then share the link here.</p>
                </>
              ) : (
                <>
                  <label>
                    Link
                    <input type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://youtube.com/watch?v=… or a Google Drive link" />
                  </label>
                  {linkInfo ? (
                    <div className="kh-drop-file kh-link-card">
                      {linkInfo.thumb ? <img src={linkInfo.thumb} alt="" /> : <Icon name="link" size={40} className="kh-cover-icon" />}
                      <span>
                        <strong>{linkInfo.label}</strong>
                        <span className="kh-muted">{toHttpUrl(link)}</span>
                      </span>
                    </div>
                  ) : null}
                  <p className="kh-note">For Google Drive, set sharing to "Anyone with the link" so everyone can open it.</p>
                </>
              )}
              <div className="kh-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setStep(0)}>Back</button>
                <button type="button" className="btn btn-primary" onClick={() => setStep(2)} disabled={!canNext[1]}>Continue</button>
              </div>
            </div>
          ) : null}

          {!profileOnly && step === 2 ? (
            <div className="kh-form">
              <label>
                Title
                <span className="ga-voice-row">
                  <input value={title} maxLength={140} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Pakistan Affairs: complete notes on the 1973 Constitution" />
                  <VoiceInputButton compact label="Speak the title" onText={(text) => setTitle((v) => appendSpoken(v, text).slice(0, 140))} />
                </span>
                <span className="kh-counter">{title.length}/140</span>
              </label>
              <label>
                Subject
                <select value={subject} onChange={(e) => setSubject(e.target.value)} required>
                  <option value="">Choose the subject</option>
                  {SUBJECT_OPTIONS.map((g) => (
                    <optgroup key={g.group} label={g.group}>
                      {g.subjects.map(([slug, label]) => (
                        <option key={slug} value={slug}>{label}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label>
                <span className="kh-label">Topics <span className="kh-muted">(press Enter after each, up to 8)</span></span>
                <div className="kh-tags-input">
                  {tags.map((t) => (
                    <span key={t} className="kh-tag">
                      #{t}
                      <button type="button" aria-label={`Remove ${t}`} onClick={() => setTags(tags.filter((x) => x !== t))}>{'×'}</button>
                    </span>
                  ))}
                  <input
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault()
                        addTag(tagInput)
                      }
                    }}
                    onBlur={() => addTag(tagInput)}
                    placeholder={tags.length ? '' : 'e.g. 18th Amendment, federalism'}
                  />
                </div>
              </label>
              <label>
                <span className="kh-label">What will people learn? <span className="kh-muted">(optional)</span></span>
                <span className="ga-voice-field">
                  <textarea rows={5} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} placeholder="What is inside, who it is for, and how you used it in your own preparation. You can also tap the mic and speak." />
                  <VoiceInputButton compact label="Speak the description" onText={(text) => setDescription((v) => appendSpoken(v, text).slice(0, 2000))} />
                </span>
                <span className="kh-counter">{description.length}/2000</span>
              </label>
              <div className="kh-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setStep(1)}>Back</button>
                <button type="button" className="btn btn-primary" onClick={() => setStep(3)} disabled={!canNext[2]}>Continue</button>
              </div>
            </div>
          ) : null}

          {!profileOnly && step === 3 ? (
            <div className="kh-form">
              <div className="kh-review">
                <span className="kh-review-cover">
                  {coverUrl || linkInfo?.thumb ? <img className={mode === 'file' && ['notes', 'document', 'slides'].includes(kind) ? 'kh-cover-top' : ''} src={coverUrl || linkInfo.thumb} alt="" /> : <Icon name={mode === 'link' ? 'link' : kind} size={36} className="kh-cover-icon" />}
                </span>
                <span>
                  <strong>{title}</strong>
                  <span className="kh-muted">
                    {mode === 'file' ? `${file?.name} · ${formatSize(file?.size)}` : toHttpUrl(link)}
                  </span>
                  <span className="kh-review-by">
                    <Avatar contributor={profileDraft} size={24} /> {profileDraft.display_name}
                  </span>
                </span>
              </div>
              <label className="kh-check">
                <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} />
                <span>
                  I made this, or I have the right to share it. It is not a paid book, a leaked paper or someone else&apos;s
                  work shared without permission. Anyone can report content that breaks this, and it can be removed.
                </span>
              </label>
              {busy && mode === 'file' ? (
                <div className="kh-progress" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <span style={{ width: `${Math.round(progress * 100)}%` }} />
                  <em>{progress < 1 ? `Uploading ${Math.round(progress * 100)}%` : 'Publishing…'}</em>
                </div>
              ) : null}
              <div className="kh-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setStep(2)} disabled={busy}>Back</button>
                <button type="button" className="btn btn-primary kh-cta" onClick={publish} disabled={!canNext[3] || busy}>
                  {busy ? 'Publishing…' : 'Publish as sadaqah jariyah'}
                </button>
              </div>
            </div>
          ) : null}

          {error ? <p className="kh-error" role="alert">{error}</p> : null}
        </div>
      </section>
    </main>
  )
}
