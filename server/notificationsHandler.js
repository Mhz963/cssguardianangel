// Guardian Angel notifications, one serverless function (Vercel Hobby allows only a few):
//
//   /api/notifications?action=tick         cron, every ~15 min: check YouTube for new videos, then send pop-ups
//   /api/notifications?action=dispatch     cron: send pop-ups for notifications not pushed yet
//   /api/notifications?action=digest       cron, daily: weekly email digest to the users who are due one
//   /api/notifications?action=unsubscribe  link in every email (GET page, or RFC 8058 one-click POST)
//
// Cron actions need `Authorization: Bearer <CRON_SECRET>`. Tables and SQL functions:
// supabase/migrations/20261207_notifications.sql
import { createHmac, timingSafeEqual } from 'node:crypto'
import webpush from 'web-push'
import { getSupabaseAdmin, sendJson } from './payment.js'

const SITE = String(process.env.VITE_PUBLIC_SITE_URL || 'https://www.cssguardianangel.com').replace(/\/+$/, '')
const YOUTUBE_CHANNEL_ID = String(process.env.YOUTUBE_CHANNEL_ID || 'UC0y9Zf4Nc6NcpEIyWyE3TCw').trim()
const CRON_SECRET = String(process.env.CRON_SECRET || '').trim()
const UNSUB_SECRET = String(process.env.NOTIFY_SECRET || process.env.CRON_SECRET || '').trim()
const VAPID_PUBLIC = String(process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY || '').trim()
const VAPID_PRIVATE = String(process.env.VAPID_PRIVATE_KEY || '').trim()
const VAPID_SUBJECT = String(process.env.VAPID_SUBJECT || `${SITE}/about-guardian-angel`).trim()
const RESEND_KEY = String(process.env.RESEND_API_KEY || '').trim()
const MAIL_FROM = String(process.env.NOTIFY_FROM_EMAIL || '').trim()
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const absolute = (url) => (/^https?:\/\//i.test(url || '') ? url : `${SITE}${String(url || '/').startsWith('/') ? '' : '/'}${url || ''}`)

function isCron(req) {
  if (!CRON_SECRET) return false
  const got = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '').trim()
  const a = Buffer.from(got)
  const b = Buffer.from(CRON_SECRET)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Pop-ups wait for the morning: nothing between 11 pm and 7 am Pakistan time. */
function isQuietHours(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', hourCycle: 'h23' }).format(now))
  return hour >= 23 || hour < 7
}

// ---------------------------------------------------------------- YouTube
function decodeXml(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim()
}

export function parseYouTubeFeed(xml) {
  const entries = []
  for (const m of String(xml || '').matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1]
    const id = e.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/)?.[1]
    const title = decodeXml(e.match(/<title>([\s\S]*?)<\/title>/)?.[1])
    const published = e.match(/<published>([^<]+)<\/published>/)?.[1]
    if (id && title && published) entries.push({ id, title, published: new Date(published) })
  }
  return entries
}

async function checkYouTube(admin) {
  if (!YOUTUBE_CHANNEL_ID) return { added: 0 }
  const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(YOUTUBE_CHANNEL_ID)}`, {
    signal: AbortSignal.timeout(8000),
  })
  if (!r.ok) throw new Error(`YouTube feed returned ${r.status}`)
  // Only recent uploads, so the first run does not announce the whole channel.
  const since = Date.now() - 3 * 24 * 60 * 60 * 1000
  const fresh = parseYouTubeFeed(await r.text()).filter((v) => v.published.getTime() > since)
  if (!fresh.length) return { added: 0 }
  const rows = fresh.map((v) => ({
    kind: 'youtube_new',
    title: `New video: ${v.title}`.slice(0, 200),
    body: 'Watch it free on the Guardian Angel YouTube channel.',
    url: `https://www.youtube.com/watch?v=${v.id}`,
    image: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
    dedupe_key: `youtube:${v.id}`,
    created_at: v.published.toISOString(),
  }))
  const { data, error } = await admin.from('notifications').upsert(rows, { onConflict: 'dedupe_key', ignoreDuplicates: true }).select('id')
  if (error) throw error
  return { added: data?.length || 0 }
}

// ---------------------------------------------------------------- pop-ups (Web Push + Expo push for the Android app)
function messageFor(list) {
  if (list.length === 1) {
    const n = list[0]
    return { title: n.title, body: n.body, url: n.url, image: n.image || undefined, tag: n.id }
  }
  return {
    title: `${list.length} new updates on Guardian Angel`,
    body: list.slice(0, 3).map((n) => n.title).join(' · '),
    url: '/notifications',
    tag: 'ga-digest',
  }
}

async function sendWebPush(targets, admin) {
  if (!targets.length || !VAPID_PUBLIC || !VAPID_PRIVATE) return { sent: 0, skipped: targets.length }
  webpush.setVapidDetails(VAPID_SUBJECT.startsWith('mailto:') || VAPID_SUBJECT.startsWith('http') ? VAPID_SUBJECT : `mailto:${VAPID_SUBJECT}`, VAPID_PUBLIC, VAPID_PRIVATE)
  let sent = 0
  const dead = []
  await Promise.all(
    targets.map(async ({ sub, message }) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify({ ...message, url: absolute(message.url), icon: `${SITE}/favicon.png` }),
          { TTL: 12 * 60 * 60, urgency: 'normal' },
        )
        sent += 1
      } catch (error) {
        if (error?.statusCode === 404 || error?.statusCode === 410) dead.push(sub.id)
      }
    }),
  )
  if (dead.length) await admin.from('push_subscriptions').delete().in('id', dead)
  return { sent }
}

async function sendExpoPush(targets, admin) {
  if (!targets.length) return { sent: 0 }
  let sent = 0
  const dead = []
  for (let i = 0; i < targets.length; i += 100) {
    const chunk = targets.slice(i, i + 100)
    const r = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(
        chunk.map(({ sub, message }) => ({
          to: sub.endpoint,
          title: message.title,
          body: message.body,
          sound: 'default',
          channelId: 'default',
          data: { url: absolute(message.url) },
        })),
      ),
      signal: AbortSignal.timeout(10000),
    })
    const json = await r.json().catch(() => ({}))
    ;(json?.data || []).forEach((ticket, j) => {
      if (ticket?.status === 'ok') sent += 1
      else if (ticket?.details?.error === 'DeviceNotRegistered') dead.push(chunk[j].sub.id)
    })
  }
  if (dead.length) await admin.from('push_subscriptions').delete().in('id', dead)
  return { sent }
}

async function dispatch(admin) {
  if (isQuietHours()) return { deferred: 'quiet hours (11 pm to 7 am PKT)' }
  const { data: pending, error } = await admin
    .from('notifications')
    .select('id')
    .is('pushed_at', null)
    .gt('created_at', new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString())
    .order('created_at', { ascending: true })
    .limit(25)
  if (error) throw error
  if (!pending?.length) return { notifications: 0 }

  // Claim them first, so two overlapping runs never send the same pop-up twice.
  const { data: claimed, error: claimError } = await admin
    .from('notifications')
    .update({ pushed_at: new Date().toISOString() })
    .in('id', pending.map((p) => p.id))
    .is('pushed_at', null)
    .select('id, title, body, url, image, created_at')
  if (claimError) throw claimError
  if (!claimed?.length) return { notifications: 0 }

  const { data: rows, error: targetError } = await admin.rpc('notification_push_targets', { p_ids: claimed.map((n) => n.id) })
  if (targetError) throw targetError

  const byId = new Map(claimed.map((n) => [n.id, n]))
  const perSub = new Map()
  for (const row of rows || []) {
    const entry = perSub.get(row.subscription_id) || {
      sub: { id: row.subscription_id, kind: row.kind, endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth },
      list: [],
    }
    entry.list.push(byId.get(row.notification_id))
    perSub.set(row.subscription_id, entry)
  }
  const targets = [...perSub.values()].map(({ sub, list }) => ({
    sub,
    message: messageFor(list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))),
  }))
  const web = await sendWebPush(targets.filter((t) => t.sub.kind === 'web'), admin)
  const app = await sendExpoPush(targets.filter((t) => t.sub.kind === 'expo'), admin)
  return { notifications: claimed.length, devices: targets.length, web, app }
}

// ---------------------------------------------------------------- weekly email digest
export function unsubscribeToken(userId) {
  return createHmac('sha256', UNSUB_SECRET).update(`unsubscribe:${userId}`).digest('base64url')
}

function unsubscribeUrl(userId) {
  return `${SITE}/api/notifications?action=unsubscribe&u=${userId}&t=${unsubscribeToken(userId)}`
}

function digestEmail(items, userId) {
  const list = (items || []).slice(0, 12)
  const unsub = unsubscribeUrl(userId)
  const rows = list
    .map(
      (n) => `<tr><td style="padding:14px 0;border-bottom:1px solid #2a2c3a">
  <a href="${esc(absolute(n.url))}" style="color:#ffd880;font-weight:700;font-size:16px;text-decoration:none">${esc(n.title)}</a>
  ${n.body ? `<div style="color:#c9c6bd;font-size:14px;margin-top:4px">${esc(n.body)}</div>` : ''}
</td></tr>`,
    )
    .join('')
  const html = `<!doctype html><html><body style="margin:0;background:#0d0e14;font-family:Arial,Helvetica,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#0d0e14"><tr><td align="center" style="padding:28px 14px">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#151722;border:1px solid #3a3320;border-radius:14px">
<tr><td style="padding:26px 26px 8px">
  <div style="color:#e8b84a;font-family:Georgia,serif;font-weight:700;letter-spacing:3px;font-size:13px">CSS GUARDIAN ANGEL</div>
  <h1 style="color:#f4f0e8;font-size:22px;margin:10px 0 4px">Your week on Guardian Angel</h1>
  <p style="color:#aaaab8;font-size:14px;margin:0">New notes, lectures and videos for your CSS preparation.</p>
</td></tr>
<tr><td style="padding:0 26px"><table width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr>
<tr><td style="padding:22px 26px">
  <a href="${SITE}/knowledge-hub" style="display:inline-block;background:#e8b84a;color:#12121a;font-weight:700;padding:12px 20px;border-radius:24px;text-decoration:none">Open the Knowledge Hub</a>
</td></tr>
<tr><td style="padding:0 26px 24px;color:#7d7d8c;font-size:12px;line-height:1.6">
  You get this weekly email because you have a Guardian Angel account.
  <a href="${SITE}/notifications" style="color:#aaaab8">Change what you get</a> or
  <a href="${unsub}" style="color:#aaaab8">unsubscribe</a>. Knowledge is priceless.
</td></tr>
</table></td></tr></table></body></html>`
  const text = [
    'Your week on Guardian Angel',
    '',
    ...list.map((n) => `${n.title}\n${absolute(n.url)}\n`),
    `Change what you get: ${SITE}/notifications`,
    `Unsubscribe: ${unsub}`,
  ].join('\n')
  return { html, text, unsub }
}

async function sendDigest(admin) {
  if (!RESEND_KEY || !MAIL_FROM) return { skipped: 'RESEND_API_KEY or NOTIFY_FROM_EMAIL is not set' }
  if (!UNSUB_SECRET) return { skipped: 'NOTIFY_SECRET or CRON_SECRET is needed for unsubscribe links' }
  const { data: due, error } = await admin.rpc('notification_digest_due', { p_limit: 90 })
  if (error) throw error
  if (!due?.length) return { sent: 0 }
  let sent = 0
  for (let i = 0; i < due.length; i += 100) {
    const chunk = due.slice(i, i + 100)
    const emails = chunk.map((u) => {
      const { html, text, unsub } = digestEmail(u.items, u.user_id)
      return {
        from: MAIL_FROM,
        to: [u.email],
        subject: `This week on Guardian Angel: ${u.items?.[0]?.title || 'new CSS resources'}`.slice(0, 150),
        html,
        text,
        headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      }
    })
    const r = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(emails),
      signal: AbortSignal.timeout(20000),
    })
    if (!r.ok) throw new Error(`Resend returned ${r.status}: ${(await r.text()).slice(0, 300)}`)
    for (const u of chunk) {
      await admin.rpc('notification_digest_sent', { p_user: u.user_id })
      sent += 1
    }
  }
  return { sent }
}

async function unsubscribe(req, res, admin) {
  const userId = String(req.query?.u || '')
  const token = String(req.query?.t || '')
  let ok = false
  if (UUID.test(userId) && UNSUB_SECRET && token) {
    const want = Buffer.from(unsubscribeToken(userId))
    const got = Buffer.from(token)
    if (want.length === got.length && timingSafeEqual(want, got)) {
      await admin.rpc('notification_email_off', { p_user: userId })
      ok = true
    }
  }
  if (req.method === 'POST') {
    sendJson(res, ok ? 200 : 400, { ok })
    return
  }
  res.statusCode = ok ? 200 : 400
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${ok ? 'Unsubscribed' : 'Link not valid'} | Guardian Angel</title></head>
<body style="margin:0;background:#0d0e14;color:#f4f0e8;font-family:Arial,Helvetica,sans-serif;display:grid;place-items:center;min-height:100vh">
<main style="max-width:440px;padding:28px;text-align:center">
<div style="color:#e8b84a;font-family:Georgia,serif;font-weight:700;letter-spacing:3px;font-size:13px">CSS GUARDIAN ANGEL</div>
<h1 style="font-size:24px">${ok ? 'You are unsubscribed' : 'This link is not valid'}</h1>
<p style="color:#aaaab8">${ok ? 'You will not get the weekly email any more. You can turn it back on at any time.' : 'Open your notification settings to change your emails.'}</p>
<p><a href="${SITE}/notifications" style="color:#ffd880">Notification settings</a></p>
</main></body></html>`)
}

export async function handleNotifications(req, res) {
  const action = String(req.query?.action || '')
  try {
    const admin = getSupabaseAdmin()
    if (action === 'unsubscribe') {
      await unsubscribe(req, res, admin)
      return
    }
    if (!isCron(req)) {
      sendJson(res, 401, { error: 'Unauthorized.' })
      return
    }
    if (action === 'tick') {
      let youtube
      try {
        youtube = await checkYouTube(admin)
      } catch (error) {
        youtube = { error: error?.message || 'YouTube check failed' }
      }
      sendJson(res, 200, { youtube, push: await dispatch(admin) })
      return
    }
    if (action === 'dispatch') {
      sendJson(res, 200, { push: await dispatch(admin) })
      return
    }
    if (action === 'digest') {
      sendJson(res, 200, { digest: await sendDigest(admin) })
      return
    }
    sendJson(res, 400, { error: 'Unknown action.' })
  } catch (error) {
    sendJson(res, 500, { error: error?.message || 'Notifications failed.' })
  }
}
