import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import '../styles/notifications.css'
import { getPrefs, isFollowing, setFollowing, toggleSubjectFollow } from './notificationsClient.js'

function SignInToFollow({ label }) {
  return (
    <Link className="ga-follow-btn" to="/signin" state={{ from: window.location.pathname, message: 'Sign in to follow and get notified.' }}>
      + {label}
    </Link>
  )
}

/** Follow a Knowledge Hub contributor: get notified when they share something new. */
export function FollowContributorButton({ authUser, contributorId, name }) {
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    let alive = true
    if (!authUser?.id || !contributorId || authUser.id === contributorId) return undefined
    isFollowing(authUser.id, contributorId)
      .then((v) => alive && setOn(v))
      .catch(() => {})
      .finally(() => alive && setBusy(false))
    return () => {
      alive = false
    }
  }, [authUser?.id, contributorId])

  if (!contributorId || authUser?.id === contributorId) return null
  if (!authUser?.id) return <SignInToFollow label="Follow" />

  const click = async () => {
    setBusy(true)
    try {
      await setFollowing(authUser.id, contributorId, !on)
      setOn(!on)
    } catch {
      // leave it as it was
    } finally {
      setBusy(false)
    }
  }
  return (
    <button
      type="button"
      className={`ga-follow-btn ${on ? 'is-on' : ''}`}
      onClick={click}
      disabled={busy}
      aria-pressed={on}
      title={on ? `You get notified when ${name || 'they'} share something new` : `Get notified when ${name || 'they'} share something new`}
    >
      {on ? '✓ Following' : '+ Follow'}
    </button>
  )
}

/** Follow a subject: get notified when notes for it are shared. */
export function FollowSubjectButton({ authUser, subject, label }) {
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    let alive = true
    if (!authUser?.id || !subject) return undefined
    getPrefs(authUser.id)
      .then((p) => alive && setOn((p.follow_subjects || []).includes(subject)))
      .catch(() => {})
      .finally(() => alive && setBusy(false))
    return () => {
      alive = false
    }
  }, [authUser?.id, subject])

  if (!subject) return null
  if (!authUser?.id) return <SignInToFollow label={`Follow ${label || 'subject'}`} />

  const click = async () => {
    setBusy(true)
    try {
      await toggleSubjectFollow(authUser.id, subject, !on)
      setOn(!on)
    } catch {
      // leave it as it was
    } finally {
      setBusy(false)
    }
  }
  return (
    <button type="button" className={`ga-follow-btn ${on ? 'is-on' : ''}`} onClick={click} disabled={busy} aria-pressed={on}>
      {on ? `✓ Following ${label || 'subject'}` : `+ Follow ${label || 'subject'}`}
    </button>
  )
}
