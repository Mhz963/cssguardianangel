// Notifications: the bell feed, preferences, follows and pop-up (push) registration.
// Tables and SQL functions: supabase/migrations/20261207_notifications.sql
import { supabase } from '../utils/supabaseClient.js'
import { appCan, isNativeApp, onAppMessage, postToApp } from '../utils/nativeApp.js'

const VAPID_PUBLIC_KEY = String(import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim()
export const PUSH_SW_URL = '/push-sw.js'

export const DEFAULT_PREFS = {
  new_documents: 'all',
  follow_subjects: [],
  youtube: true,
  milestones: true,
  email_digest: 'weekly',
}

// ---------------------------------------------------------------- feed
export async function fetchFeed(limit = 30) {
  if (!supabase) return []
  const { data, error } = await supabase.rpc('notification_feed', { p_limit: limit })
  if (error) throw error
  return data || []
}

export async function markSeen() {
  if (!supabase) return
  await supabase.rpc('notification_mark_seen')
}

/** Calls onNew() whenever a notification row is added (RLS decides which rows reach this user). */
export function subscribeToNew(onNew) {
  if (!supabase) return () => {}
  const channel = supabase
    .channel(`ga-notifications-${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, () => onNew())
    .subscribe()
  return () => {
    supabase.removeChannel(channel)
  }
}

export function isExternal(url) {
  return /^https?:\/\//i.test(String(url || ''))
}

// ---------------------------------------------------------------- preferences
export async function getPrefs(userId) {
  if (!supabase || !userId) return { ...DEFAULT_PREFS }
  const { data, error } = await supabase
    .from('notification_prefs')
    .select('new_documents, follow_subjects, youtube, milestones, email_digest')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  return { ...DEFAULT_PREFS, ...(data || {}) }
}

export async function savePrefs(userId, patch) {
  if (!supabase || !userId) return
  const { data: existing } = await supabase.from('notification_prefs').select('user_id').eq('user_id', userId).maybeSingle()
  const row = { ...patch, updated_at: new Date().toISOString() }
  const { error } = existing
    ? await supabase.from('notification_prefs').update(row).eq('user_id', userId)
    : await supabase.from('notification_prefs').insert({ user_id: userId, ...DEFAULT_PREFS, ...row })
  if (error) throw error
}

export async function toggleSubjectFollow(userId, subject, on) {
  const prefs = await getPrefs(userId)
  const set = new Set(prefs.follow_subjects || [])
  if (on) set.add(subject)
  else set.delete(subject)
  const patch = { follow_subjects: [...set] }
  // Following something only matters if documents are not switched off entirely.
  if (on && prefs.new_documents === 'off') patch.new_documents = 'followed'
  await savePrefs(userId, patch)
  return { ...prefs, ...patch }
}

// ---------------------------------------------------------------- follow a contributor
export async function isFollowing(userId, contributorId) {
  if (!supabase || !userId || !contributorId || userId === contributorId) return false
  const { data } = await supabase
    .from('knowledge_follows')
    .select('contributor_id')
    .eq('user_id', userId)
    .eq('contributor_id', contributorId)
    .maybeSingle()
  return Boolean(data)
}

export async function setFollowing(userId, contributorId, on) {
  if (!supabase || !userId || !contributorId || userId === contributorId) return
  if (on) {
    const { error } = await supabase.from('knowledge_follows').upsert({ user_id: userId, contributor_id: contributorId }, { onConflict: 'user_id,contributor_id', ignoreDuplicates: true })
    if (error) throw error
  } else {
    const { error } = await supabase.from('knowledge_follows').delete().eq('user_id', userId).eq('contributor_id', contributorId)
    if (error) throw error
  }
}

// ---------------------------------------------------------------- pop-ups (push)
/** 'app' (Android app), 'web' (browser Web Push) or 'none'. */
export function pushSupport() {
  if (typeof window === 'undefined') return 'none'
  if (isNativeApp()) return appCan('push') ? 'app' : 'none'
  if (!VAPID_PUBLIC_KEY) return 'none'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') return 'none'
  return 'web'
}

function keyToBytes(base64) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function currentWebSubscription() {
  const reg = await navigator.serviceWorker.getRegistration(PUSH_SW_URL)
  return reg ? reg.pushManager.getSubscription() : null
}

/** 'on' | 'off' | 'blocked' | 'unsupported' for this browser. */
export async function webPushState() {
  if (pushSupport() !== 'web') return 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  try {
    return (await currentWebSubscription()) && Notification.permission === 'granted' ? 'on' : 'off'
  } catch {
    return 'off'
  }
}

async function saveSubscription(userId, row) {
  const { error } = await supabase
    .from('push_subscriptions')
    .upsert({ user_id: userId, user_agent: navigator.userAgent.slice(0, 300), ...row }, { onConflict: 'endpoint' })
  if (error) throw error
}

export async function enableWebPush(userId) {
  if (pushSupport() !== 'web' || !supabase || !userId) throw new Error('Pop-ups are not supported in this browser.')
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Notifications are blocked. Allow them for this site in your browser settings.')
  const reg = await navigator.serviceWorker.register(PUSH_SW_URL, { scope: '/' })
  await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(VAPID_PUBLIC_KEY) }))
  const json = sub.toJSON()
  await saveSubscription(userId, { kind: 'web', endpoint: json.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth })
}

export async function disableWebPush() {
  const sub = await currentWebSubscription()
  if (!sub) return
  const endpoint = sub.endpoint
  await sub.unsubscribe()
  if (supabase) await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint)
}

/** Asks the Android app for an Expo push token and saves it. */
export function enableAppPush(userId) {
  return new Promise((resolve, reject) => {
    if (pushSupport() !== 'app' || !supabase || !userId) {
      reject(new Error('Update the Guardian Angel app to get pop-ups.'))
      return
    }
    const timer = window.setTimeout(() => {
      stop()
      reject(new Error('The app did not answer. Check that notifications are allowed for Guardian Angel.'))
    }, 20000)
    const stop = onAppMessage('ga_push_token', async (msg) => {
      window.clearTimeout(timer)
      stop()
      if (!msg.token) {
        reject(new Error(msg.error || 'Notifications are not allowed for the Guardian Angel app.'))
        return
      }
      try {
        await saveSubscription(userId, { kind: 'expo', endpoint: String(msg.token) })
        try {
          localStorage.setItem('ga-app-push', '1')
        } catch {
          // ignore
        }
        resolve()
      } catch (error) {
        reject(error)
      }
    })
    postToApp({ type: 'ga_push_register' })
  })
}

export function appPushRemembered() {
  try {
    return localStorage.getItem('ga-app-push') === '1'
  } catch {
    return false
  }
}

/** Admin only: send a notification to everyone (SQL: notification_broadcast). */
export async function sendBroadcast({ kind, title, body, url }) {
  if (!supabase) throw new Error('Notifications are not available right now.')
  const { data, error } = await supabase.rpc('notification_broadcast', {
    p_kind: kind,
    p_title: title,
    p_body: body,
    p_url: url,
    p_image: null,
  })
  if (error) throw new Error(/function|schema cache/i.test(error.message) ? 'Run the latest SQL file in Supabase first.' : error.message)
  return data
}
