import { useMemo, useState } from 'react'
import '../styles/voice.css'
import VoiceInputButton from './VoiceInputButton.jsx'
import { voiceSupport } from '../utils/voiceInput.js'
import { describeDue, parseTask } from '../voice/parseTask.js'

const MAX_TASKS = 100

function newId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
}

/**
 * Quick tasks for the Study Planner. Say or type "Revise Islamiat tomorrow at 7 pm" and the date and time are filled in.
 * tasks: [{ id, title, due, hasTime, done, createdAt }]
 */
export default function PlannerVoiceTasks({ tasks = [], onChange }) {
  const [text, setText] = useState('')
  const [showDone, setShowDone] = useState(false)
  const [now] = useState(() => Date.now())
  const parsed = useMemo(() => parseTask(text), [text])

  const add = (raw = text) => {
    const p = parseTask(raw)
    if (!p.title) return
    const task = { id: newId(), title: p.title.slice(0, 160), due: p.due, hasTime: p.hasTime, done: false, createdAt: Date.now() }
    onChange([task, ...tasks].slice(0, MAX_TASKS))
    setText('')
  }

  const update = (id, patch) => onChange(tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)))
  const remove = (id) => onChange(tasks.filter((t) => t.id !== id))

  const open = tasks
    .filter((t) => !t.done)
    .sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity) || b.createdAt - a.createdAt)
  const done = tasks.filter((t) => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0))
  const voice = voiceSupport() !== 'none'

  return (
    <article className="planner-card ga-tasks">
      <div className="ga-tasks-head">
        <div>
          <h3>My tasks</h3>
          <p>
            {voice ? 'Tap the mic and say it, or type it.' : 'Type a task.'} For example: <em>&ldquo;Revise Islamiat tomorrow at 7 pm&rdquo;</em> or{' '}
            <em>&ldquo;Essay practice on Friday morning&rdquo;</em>.
          </p>
        </div>
        <span className="ga-tasks-count">{open.length} to do</span>
      </div>

      <form
        className="ga-tasks-add"
        onSubmit={(event) => {
          event.preventDefault()
          add()
        }}
      >
        <span className="ga-vsearch">
          <input
            value={text}
            maxLength={200}
            onChange={(event) => setText(event.target.value)}
            placeholder="What do you need to do, and when?"
            aria-label="New task"
          />
          <VoiceInputButton compact fixedLang="en-US" label="Say a task" onText={(spoken) => setText((v) => `${v} ${spoken}`.trim())} />
        </span>
        <button type="submit" className="btn btn-primary" disabled={!parsed.title}>
          Add
        </button>
      </form>
      {text.trim() && parsed.title ? (
        <p className="ga-tasks-preview">
          Will add <strong>{parsed.title}</strong>
          {parsed.due ? (
            <>
              {' '}
              for <strong>{describeDue(parsed.due, parsed.hasTime)}</strong>
            </>
          ) : (
            ' with no date'
          )}
        </p>
      ) : null}

      {open.length ? (
        <ul className="ga-tasks-list">
          {open.map((t) => {
            const late = t.due && t.due < now
            return (
              <li key={t.id} className={late ? 'is-late' : ''}>
                <label>
                  <input type="checkbox" checked={false} onChange={() => update(t.id, { done: true, doneAt: Date.now() })} />
                  <span className="ga-tasks-title">{t.title}</span>
                </label>
                {t.due ? <span className="ga-tasks-due">{late ? 'Overdue · ' : ''}{describeDue(t.due, t.hasTime)}</span> : null}
                <button type="button" className="ga-tasks-del" onClick={() => remove(t.id)} aria-label={`Delete ${t.title}`}>
                  ×
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="ga-tasks-empty">No tasks yet. Add your first one above.</p>
      )}

      {done.length ? (
        <div className="ga-tasks-done">
          <button type="button" className="ga-rec-link" onClick={() => setShowDone((v) => !v)}>
            {showDone ? 'Hide' : 'Show'} {done.length} completed
          </button>
          {showDone ? (
            <ul className="ga-tasks-list is-done">
              {done.map((t) => (
                <li key={t.id}>
                  <label>
                    <input type="checkbox" checked onChange={() => update(t.id, { done: false, doneAt: null })} />
                    <span className="ga-tasks-title">{t.title}</span>
                  </label>
                  <button type="button" className="ga-tasks-del" onClick={() => remove(t.id)} aria-label={`Delete ${t.title}`}>
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </article>
  )
}
