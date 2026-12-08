import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../styles/interview.css'
import ListenButton from '../voice/ListenButton.jsx'
import VoiceRecorder from '../voice/VoiceRecorder.jsx'
import AudioPlayer from '../voice/AudioPlayer.jsx'
import { recordingSupported } from '../voice/useRecorder.js'
import { voiceUrl } from '../voice/voiceStorage.js'
import { timeAgo } from '../knowledge/knowledgeClient.js'
import { ALL_QUESTIONS, CATEGORY_BY_ID, INTERVIEW_CATEGORIES, QUESTION_BY_ID } from '../interview/interviewQuestions.js'
import { deleteAttempt, fetchAttempts, saveAttempt, updateAttempt } from '../interview/interviewClient.js'

const MAX_ANSWER_SECONDS = 180

function pickQuestion(category, exceptId) {
  const pool = ALL_QUESTIONS.filter((q) => (category === 'all' || q.category === category) && q.id !== exceptId)
  return pool[Math.floor(Math.random() * pool.length)] || ALL_QUESTIONS[0]
}

function Stars({ value, onChange, size = 22, label = 'Rate your answer' }) {
  return (
    <span className="ip-stars" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} out of 5`}
          className={n <= (value || 0) ? 'is-on' : ''}
          onClick={() => onChange?.(value === n ? null : n)}
          disabled={!onChange}
          style={{ fontSize: size }}
        >
          ★
        </button>
      ))}
    </span>
  )
}

function Attempt({ attempt, onChange, onDelete }) {
  return (
    <div className="ip-attempt">
      <div className="ip-attempt-head">
        <span>{timeAgo(attempt.created_at)}</span>
        <Stars value={attempt.rating} size={16} label="Your rating" onChange={(rating) => onChange({ rating })} />
      </div>
      <AudioPlayer loadSrc={() => voiceUrl(attempt.audio_path)} seconds={attempt.seconds} label="Your recorded answer" />
      {attempt.note ? <p className="ip-attempt-note">{attempt.note}</p> : null}
      <button type="button" className="ga-rec-link is-danger" onClick={onDelete}>
        Delete
      </button>
    </div>
  )
}

export default function InterviewPracticePage({ authUser }) {
  const [category, setCategory] = useState('all')
  const [question, setQuestion] = useState(() => pickQuestion('all'))
  const [recording, setRecording] = useState(null)
  const [recorderKey, setRecorderKey] = useState(0)
  const [rating, setRating] = useState(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [attempts, setAttempts] = useState(null)
  const [historyError, setHistoryError] = useState('')
  const canRecord = recordingSupported()

  useEffect(() => {
    if (!authUser?.id) return undefined
    let alive = true
    fetchAttempts()
      .then((list) => alive && setAttempts(list))
      .catch((err) => {
        if (!alive) return
        setAttempts([])
        setHistoryError(err.message)
      })
    return () => {
      alive = false
    }
  }, [authUser?.id])

  const resetAnswer = () => {
    setRecording(null)
    setRecorderKey((k) => k + 1)
    setRating(null)
    setNote('')
    setMessage('')
  }

  const next = (cat = category) => {
    setQuestion((q) => pickQuestion(cat, q.id))
    resetAnswer()
  }

  const chooseCategory = (cat) => {
    setCategory(cat)
    next(cat)
  }

  const save = async () => {
    if (!recording || !authUser?.id) return
    setBusy(true)
    setMessage('')
    try {
      const saved = await saveAttempt(authUser.id, { question, recording, rating, note })
      setAttempts((list) => [saved, ...(list || [])])
      resetAnswer()
      setMessage('Saved. You can listen to it any time under “Your answers”.')
    } catch (err) {
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  const changeAttempt = async (attempt, patch) => {
    setAttempts((list) => list.map((a) => (a.id === attempt.id ? { ...a, ...patch } : a)))
    updateAttempt(attempt.id, patch).catch(() => {})
  }

  const removeAttempt = async (attempt) => {
    if (!window.confirm('Delete this recorded answer? This cannot be undone.')) return
    try {
      await deleteAttempt(attempt)
      setAttempts((list) => list.filter((a) => a.id !== attempt.id))
    } catch (err) {
      setMessage(err.message)
    }
  }

  const sameQuestion = useMemo(() => (attempts || []).filter((a) => a.question_id === question.id), [attempts, question.id])
  const grouped = useMemo(() => {
    const map = new Map()
    for (const a of attempts || []) {
      if (!map.has(a.question_id)) map.set(a.question_id, [])
      map.get(a.question_id).push(a)
    }
    return [...map.entries()]
  }, [attempts])
  const cat = CATEGORY_BY_ID[question.category]

  return (
    <main className="page-main ip-page" id="main-content">
      <section className="ip-hero">
        <div className="container ip-hero-inner">
          <p className="ip-kicker">Guardian Interview Practice</p>
          <h1>Practise your CSS interview out loud</h1>
          <p>
            Hear a question, record your answer, then listen back like the panel would. Rate yourself, note what to improve, and record
            again to hear your progress.
          </p>
        </div>
      </section>

      <section className="container ip-layout">
        <div className="ip-main">
          <div className="ip-cats" role="radiogroup" aria-label="Question type">
            {[{ id: 'all', label: 'All topics' }, ...INTERVIEW_CATEGORIES].map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={category === c.id}
                className={`ip-cat ${category === c.id ? 'is-on' : ''}`}
                onClick={() => chooseCategory(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>

          <article className="ip-card">
            <div className="ip-card-top">
              <span className="ip-tag">{cat?.label}</span>
              <button type="button" className="ga-rec-link" onClick={() => next()}>
                Next question →
              </button>
            </div>
            <h2 className="ip-question">{question.text}</h2>
            <ListenButton key={question.id} text={question.text} label="Hear the question" stopLabel="Stop" rate={0.95} />

            <div className="ip-tip">
              <strong>What the panel looks for</strong>
              <p>{cat?.tip}</p>
            </div>

            <div className="ip-answer">
              <h3>Your answer</h3>
              {canRecord ? (
                <>
                  <p className="ip-muted">Take a few seconds to think, then record. Aim for 60 to 90 seconds; the limit is 3 minutes.</p>
                  <VoiceRecorder key={recorderKey} label="Start answering" maxSeconds={MAX_ANSWER_SECONDS} onChange={setRecording} />
                </>
              ) : (
                <p className="ip-muted">
                  Recording is not available in this browser. Try Chrome, Edge, Firefox or Safari. You can still practise by answering out
                  loud.
                </p>
              )}

              {recording ? (
                <div className="ip-review">
                  <span className="ip-label">How did it go?</span>
                  <Stars value={rating} onChange={setRating} />
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="What will you improve next time? For example: slower, add one fact, shorter opening."
                  />
                  {authUser ? (
                    <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
                      {busy ? 'Saving…' : 'Save this answer'}
                    </button>
                  ) : (
                    <p className="ip-muted">
                      <Link to="/signin" state={{ from: '/interview-practice' }}>Sign in</Link> to save your answers and compare them later.
                    </p>
                  )}
                </div>
              ) : null}
              {message ? <p className="ip-message" role="status">{message}</p> : null}
            </div>

            {sameQuestion.length ? (
              <div className="ip-compare">
                <h3>Your earlier answers to this question</h3>
                {sameQuestion.map((a) => (
                  <Attempt key={a.id} attempt={a} onChange={(patch) => changeAttempt(a, patch)} onDelete={() => removeAttempt(a)} />
                ))}
              </div>
            ) : null}
          </article>
        </div>

        <aside className="ip-side">
          <div className="ip-history">
            <h3>Your answers</h3>
            {!authUser ? (
              <p className="ip-muted">
                <Link to="/signin" state={{ from: '/interview-practice' }}>Sign in</Link> to keep your recordings. Only you can listen to them.
              </p>
            ) : attempts === null ? (
              <p className="ip-muted">Loading…</p>
            ) : historyError ? (
              <p className="ip-message">{historyError}</p>
            ) : grouped.length === 0 ? (
              <p className="ip-muted">Nothing yet. Record your first answer and save it.</p>
            ) : (
              <ul className="ip-history-list">
                {grouped.map(([qid, list]) => {
                  const best = Math.max(0, ...list.map((a) => a.rating || 0))
                  return (
                    <li key={qid}>
                      <button
                        type="button"
                        onClick={() => {
                          setQuestion(QUESTION_BY_ID[qid] || { id: qid, category: list[0].category, text: list[0].question })
                          resetAnswer()
                          window.scrollTo({ top: 0, behavior: 'smooth' })
                        }}
                      >
                        <span className="ip-history-q">{list[0].question}</span>
                        <span className="ip-muted">
                          {list.length} {list.length === 1 ? 'answer' : 'answers'}
                          {best ? ` · best ${best}★` : ''}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          <div className="ip-history ip-howto">
            <h3>How to practise</h3>
            <ol>
              <li>Hear the question, as if the panel asked it.</li>
              <li>Think for 10 seconds, then record your answer.</li>
              <li>Listen back at 1.5× and rate yourself honestly.</li>
              <li>Write one thing to fix, then record again.</li>
            </ol>
          </div>
        </aside>
      </section>
    </main>
  )
}
