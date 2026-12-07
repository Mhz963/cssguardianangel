// Guardian Knowledge Hub: data access (Supabase tables knowledge_*, storage bucket ga-knowledge).
// Tables and policies: supabase/migrations/20261130_knowledge_hub.sql
import { SUBJECT_GROUPS, SUBJECT_LABEL } from '../keydocs/cssSubjects.js'
import { ensureFreshSession, hasSupabaseConfig, isJwtExpiredError, recoverFromExpiredJwt, supabase } from '../utils/supabaseClient.js'

export const KNOWLEDGE_BUCKET = 'ga-knowledge'
export const MAX_FILE_BYTES = 50 * 1024 * 1024
export const MAX_AVATAR_BYTES = 4 * 1024 * 1024

export const KINDS = [
  { id: 'notes', label: 'Notes', hint: 'Handwritten or typed notes, PDFs' },
  { id: 'document', label: 'Documents', hint: 'Word, text, spreadsheets, e-books' },
  { id: 'slides', label: 'Slides', hint: 'PowerPoint and lecture decks' },
  { id: 'video', label: 'Videos', hint: 'Recorded lectures and explainers' },
  { id: 'image', label: 'Images', hint: 'Mind maps, charts, infographics' },
  { id: 'audio', label: 'Audio', hint: 'Podcasts and recorded talks' },
  { id: 'link', label: 'Links', hint: 'YouTube, Google Drive, articles' },
]
export const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.id, k.label]))

export const STATUSES = [
  { id: 'aspirant', label: 'CSS aspirant' },
  { id: 'qualifier', label: 'CSS qualifier' },
  { id: 'officer', label: 'Civil servant' },
  { id: 'teacher', label: 'Teacher / mentor' },
  { id: 'other', label: 'Other' },
]

export const SUBJECT_OPTIONS = [
  { group: 'General', subjects: [['general', 'General CSS preparation'], ['mpt', 'MPT (screening test)'], ['interview', 'Interview & psychological test']] },
  ...SUBJECT_GROUPS.map((g) => ({ group: g.label, subjects: g.subjects })),
]
const EXTRA_SUBJECTS = { general: 'General CSS preparation', mpt: 'MPT (screening test)', interview: 'Interview & psychological test' }
export function subjectLabel(slug) {
  return EXTRA_SUBJECTS[slug] || SUBJECT_LABEL[slug] || 'General CSS preparation'
}

const EXT_KIND = {
  pdf: 'notes',
  doc: 'document', docx: 'document', odt: 'document', rtf: 'document', txt: 'document', md: 'document',
  xls: 'document', xlsx: 'document', csv: 'document', epub: 'document',
  ppt: 'slides', pptx: 'slides', odp: 'slides', key: 'slides',
  png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image',
  mp4: 'video', webm: 'video', mov: 'video', m4v: 'video',
  mp3: 'audio', m4a: 'audio', wav: 'audio', ogg: 'audio', aac: 'audio',
}
export const ACCEPT = Object.keys(EXT_KIND).map((e) => `.${e}`).join(',')

export function extensionOf(name) {
  const m = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/)
  return m ? m[1] : ''
}

export function kindForFile(file) {
  return EXT_KIND[extensionOf(file?.name)] || ''
}

export function validateFile(file) {
  if (!file) return 'Choose a file to share.'
  if (!kindForFile(file)) return 'This file type is not supported. Share a PDF, Word, PowerPoint, image, video or audio file, or add a link.'
  if (file.size > MAX_FILE_BYTES) {
    return `"${file.name}" is over 50 MB. Compress it, or upload it to YouTube or Google Drive and share the link.`
  }
  return ''
}

export function youTubeId(url) {
  const s = String(url || '')
  const m = s.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/i)
  return m ? m[1] : ''
}

export function driveId(url) {
  const m = String(url || '').match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]{20,})/i)
  return m ? m[1] : ''
}

export function toHttpUrl(raw) {
  const t = String(raw || '').trim()
  if (!t) return ''
  return /^https?:\/\//i.test(t) ? t : `https://${t}`
}

export function formatSize(bytes) {
  const n = Number(bytes) || 0
  if (n <= 0) return ''
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

export function timeAgo(iso) {
  const t = new Date(iso).getTime()
  if (!t) return ''
  const s = Math.max(1, Math.round((Date.now() - t) / 1000))
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  if (d < 30) return `${d} d ago`
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function publicUrl(path) {
  if (!supabase || !path) return ''
  return supabase.storage.from(KNOWLEDGE_BUCKET).getPublicUrl(path).data?.publicUrl || ''
}

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return 'GA'
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

/** Badges earned from activity (computed) plus the owner-granted verified badge. */
export function badgesFor(contributor, stats = {}) {
  const out = []
  if (contributor?.verified) out.push({ id: 'verified', label: 'Verified', tone: 'gold' })
  if (contributor?.status === 'qualifier') {
    out.push({ id: 'qualifier', label: contributor.qualifier_year ? `CSS ${contributor.qualifier_year} qualifier` : 'CSS qualifier', tone: 'gold' })
  }
  if (contributor?.status === 'officer') out.push({ id: 'officer', label: 'Civil servant', tone: 'gold' })
  if (contributor?.status === 'teacher') out.push({ id: 'teacher', label: 'Mentor', tone: 'blue' })
  const n = stats.items || 0
  if (n >= 25) out.push({ id: 'guardian', label: 'Knowledge Guardian', tone: 'gold' })
  else if (n >= 10) out.push({ id: 'pillar', label: 'Top contributor', tone: 'gold' })
  else if (n >= 3) out.push({ id: 'rising', label: 'Rising contributor', tone: 'blue' })
  else if (n >= 1) out.push({ id: 'first', label: 'Contributor', tone: 'muted' })
  if ((stats.likes || 0) >= 50) out.push({ id: 'loved', label: 'Community favourite', tone: 'rose' })
  return out
}

// ---------------------------------------------------------------- plumbing
export const SETUP_HINT =
  'The Knowledge Hub is not set up yet. Run supabase/migrations/20261130_knowledge_hub.sql in the Supabase SQL editor.'

function explain(error) {
  const msg = String(error?.message || '')
  const code = String(error?.code || '')
  if (isJwtExpiredError(error)) return 'Your session expired. Sign in again and retry.'
  if (code === '42P01' || code === 'PGRST205' || code === 'PGRST202' || /schema cache|does not exist|bucket not found/i.test(msg)) return SETUP_HINT
  if (code === '23505') return 'You have already done that.'
  if (/payload too large|exceeded the maximum allowed size/i.test(msg)) return 'That file is too large. The limit is 50 MB.'
  return msg || 'Something went wrong. Please try again.'
}

async function run(fn, { anonymous = false } = {}) {
  if (!hasSupabaseConfig || !supabase) throw new Error('Sign-in is not configured on this site.')
  await ensureFreshSession()
  try {
    return await fn(supabase)
  } catch (error) {
    if (isJwtExpiredError(error)) {
      const session = await recoverFromExpiredJwt()
      if (session || anonymous) {
        try {
          return await fn(supabase)
        } catch (again) {
          throw new Error(explain(again))
        }
      }
    }
    throw new Error(explain(error))
  }
}

function must({ data, error }) {
  if (error) throw error
  return data
}

function mapItem(row) {
  return {
    ...row,
    tags: Array.isArray(row.tags) ? row.tags : [],
    fileUrl: publicUrl(row.file_path),
    thumbUrl: row.thumb_path ? publicUrl(row.thumb_path) : row.kind === 'image' ? publicUrl(row.file_path) : '',
    youtube: youTubeId(row.external_url),
  }
}

function mapContributor(row, userId) {
  const c = row || { user_id: userId, display_name: '', headline: '', status: 'aspirant', city: '', verified: false }
  return { ...c, avatarUrl: c.avatar_path ? publicUrl(c.avatar_path) : '' }
}

async function attachContributors(client, items) {
  const ids = [...new Set(items.map((i) => i.user_id))]
  if (!ids.length) return items
  const rows = must(await client.from('knowledge_contributors').select('*').in('user_id', ids))
  const byId = Object.fromEntries((rows || []).map((r) => [r.user_id, mapContributor(r)]))
  return items.map((i) => ({ ...i, contributor: byId[i.user_id] || mapContributor(null, i.user_id) }))
}

// ---------------------------------------------------------------- reads
export async function fetchFeed({ subject = '', kind = '', q = '', sort = 'new', limit = 60 } = {}) {
  return run(async (client) => {
    let query = client.from('knowledge_items').select('*').eq('status', 'published')
    if (subject) query = query.eq('subject', subject)
    if (kind) query = query.eq('kind', kind)
    const term = String(q || '').trim().replace(/[%,()]/g, ' ')
    if (term) query = query.or(`title.ilike.%${term}%,description.ilike.%${term}%`)
    if (sort === 'liked') query = query.order('like_count', { ascending: false })
    else if (sort === 'downloaded') query = query.order('download_count', { ascending: false })
    else if (sort === 'viewed') query = query.order('view_count', { ascending: false })
    query = query.order('created_at', { ascending: false }).limit(limit)
    const items = (must(await query) || []).map(mapItem)
    return attachContributors(client, items)
  }, { anonymous: true })
}

/** Site-wide numbers and the contributor leaderboard, from the latest 500 items. */
export async function fetchHubStats() {
  return run(async (client) => {
    const rows = must(await client.from('knowledge_items').select('user_id, subject, like_count, download_count').eq('status', 'published')
      .order('created_at', { ascending: false }).limit(500)) || []
    const per = {}
    for (const r of rows) {
      const p = (per[r.user_id] ||= { user_id: r.user_id, items: 0, likes: 0, downloads: 0 })
      p.items += 1
      p.likes += r.like_count || 0
      p.downloads += r.download_count || 0
    }
    const leaders = Object.values(per).sort((a, b) => b.items * 3 + b.likes - (a.items * 3 + a.likes)).slice(0, 8)
    const withNames = await attachContributors(client, leaders)
    return {
      items: rows.length,
      contributors: Object.keys(per).length,
      subjects: new Set(rows.map((r) => r.subject)).size,
      downloads: rows.reduce((s, r) => s + (r.download_count || 0), 0),
      leaders: withNames,
    }
  }, { anonymous: true })
}

export async function fetchItem(id) {
  return run(async (client) => {
    const row = must(await client.from('knowledge_items').select('*').eq('id', id).maybeSingle())
    if (!row) return null
    const [item] = await attachContributors(client, [mapItem(row)])
    const related = (must(await client.from('knowledge_items').select('*').eq('status', 'published').eq('subject', row.subject)
      .neq('id', id).order('like_count', { ascending: false }).limit(6)) || []).map(mapItem)
    return { item, related: await attachContributors(client, related) }
  }, { anonymous: true })
}

export async function fetchContributor(userId) {
  return run(async (client) => {
    const row = must(await client.from('knowledge_contributors').select('*').eq('user_id', userId).maybeSingle())
    const items = (must(await client.from('knowledge_items').select('*').eq('user_id', userId).eq('status', 'published')
      .order('created_at', { ascending: false }).limit(200)) || []).map(mapItem)
    let portfolioSlug = ''
    try {
      const p = must(await client.from('user_portfolios').select('slug').eq('user_id', userId).eq('is_public', true).maybeSingle())
      portfolioSlug = p?.slug || ''
    } catch {
      portfolioSlug = ''
    }
    const stats = {
      items: items.length,
      likes: items.reduce((s, i) => s + (i.like_count || 0), 0),
      downloads: items.reduce((s, i) => s + (i.download_count || 0), 0),
      views: items.reduce((s, i) => s + (i.view_count || 0), 0),
      subjects: [...new Set(items.map((i) => i.subject))],
    }
    return { contributor: row ? mapContributor(row) : null, items, stats, portfolioSlug }
  }, { anonymous: true })
}

export async function fetchMyContributor(userId) {
  return run(async (client) => {
    const row = must(await client.from('knowledge_contributors').select('*').eq('user_id', userId).maybeSingle())
    return row ? mapContributor(row) : null
  })
}

export async function fetchMyLikes(userId, itemIds) {
  if (!userId || !itemIds.length) return new Set()
  return run(async (client) => {
    const rows = must(await client.from('knowledge_likes').select('item_id').eq('user_id', userId).in('item_id', itemIds)) || []
    return new Set(rows.map((r) => r.item_id))
  })
}

// ---------------------------------------------------------------- writes
export async function saveMyContributor(authUser, draft) {
  const payload = {
    display_name: String(draft.display_name || '').trim().slice(0, 80),
    headline: String(draft.headline || '').trim().slice(0, 140),
    status: STATUSES.some((s) => s.id === draft.status) ? draft.status : 'aspirant',
    qualifier_year: draft.status === 'qualifier' && Number(draft.qualifier_year) ? Number(draft.qualifier_year) : null,
    city: String(draft.city || '').trim().slice(0, 60),
    avatar_path: draft.avatar_path || null,
    updated_at: new Date().toISOString(),
  }
  if (!payload.display_name) throw new Error('Add the name you want shown on your contributions.')
  return run(async (client) => {
    const updated = must(await client.from('knowledge_contributors').update(payload).eq('user_id', authUser.id).select('*'))
    if (updated && updated.length) return mapContributor(updated[0])
    const inserted = must(await client.from('knowledge_contributors').insert({ user_id: authUser.id, ...payload }).select('*').single())
    return mapContributor(inserted)
  })
}

function safeName(name) {
  return String(name || 'file').replace(/[/\\?%*:|"<>#]/g, '-').replace(/\s+/g, '-').slice(0, 90) || 'file'
}

/** Upload straight to Supabase Storage with XHR so the page can show real progress. */
async function uploadWithProgress(path, file, onProgress) {
  const { data } = await supabase.auth.getSession()
  const token = data?.session?.access_token
  if (!token) throw new Error('Please sign in again to upload.')
  const base = String(import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')
  const url = `${base}/storage/v1/object/${KNOWLEDGE_BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`
  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', url)
    xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.setRequestHeader('apikey', String(import.meta.env.VITE_SUPABASE_ANON_KEY || ''))
    xhr.setRequestHeader('x-upsert', 'false')
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream')
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve()
      else {
        let message = `Upload failed (${xhr.status}).`
        try {
          message = JSON.parse(xhr.responseText).message || message
        } catch {
          // keep the generic message
        }
        reject(new Error(explain({ message })))
      }
    }
    xhr.onerror = () => reject(new Error('Network error while uploading. Check your connection and try again.'))
    xhr.send(file)
  })
}

export async function uploadAvatar(userId, file) {
  if (!file || !String(file.type).startsWith('image/')) throw new Error('Choose a PNG, JPG or WEBP photo.')
  if (file.size > MAX_AVATAR_BYTES) throw new Error('Profile photos must be under 4 MB.')
  const path = `${userId}/avatar/${Date.now()}-${safeName(file.name)}`
  await run(async () => uploadWithProgress(path, file))
  return { avatar_path: path, avatarUrl: publicUrl(path) }
}

/**
 * Share one item: an uploaded file (with an optional generated cover image) or a link.
 * onProgress(0..1) reports the file upload.
 */
export async function shareItem({ userId, file, thumbBlob, externalUrl, title, description, subject, kind, tags, onProgress }) {
  const cleanTitle = String(title || '').trim()
  if (cleanTitle.length < 3) throw new Error('Give it a clear title (at least 3 characters).')
  const link = toHttpUrl(externalUrl)
  if (!file && !link) throw new Error('Upload a file or paste a link.')
  if (file) {
    const problem = validateFile(file)
    if (problem) throw new Error(problem)
  }
  const id = crypto.randomUUID()
  let filePath = null
  let thumbPath = null
  if (file) {
    filePath = `${userId}/${id}/${safeName(file.name)}`
    await run(async () => uploadWithProgress(filePath, file, onProgress))
  }
  if (thumbBlob) {
    thumbPath = `${userId}/${id}/cover.jpg`
    try {
      await run(async () => uploadWithProgress(thumbPath, new File([thumbBlob], 'cover.jpg', { type: 'image/jpeg' })))
    } catch {
      thumbPath = null
    }
  }
  return run(async (client) => {
    const { data, error } = await client
      .from('knowledge_items')
      .insert({
        id,
        user_id: userId,
        title: cleanTitle.slice(0, 140),
        description: String(description || '').trim().slice(0, 2000),
        subject: subject || 'general',
        kind: file ? kind || kindForFile(file) : 'link',
        tags: (tags || []).slice(0, 8),
        file_path: filePath,
        file_name: file?.name || null,
        file_mime: file?.type || null,
        file_size: file?.size || null,
        thumb_path: thumbPath,
        external_url: link || null,
      })
      .select('*')
      .single()
    if (error) {
      const paths = [filePath, thumbPath].filter(Boolean)
      if (paths.length) await client.storage.from(KNOWLEDGE_BUCKET).remove(paths)
      throw error
    }
    return mapItem(data)
  })
}

export async function deleteItem(item) {
  return run(async (client) => {
    const paths = [item.file_path, item.thumb_path].filter(Boolean)
    if (paths.length) await client.storage.from(KNOWLEDGE_BUCKET).remove(paths)
    must(await client.from('knowledge_items').delete().eq('id', item.id))
  })
}

export async function setLike(userId, itemId, liked) {
  return run(async (client) => {
    if (liked) {
      const { error } = await client.from('knowledge_likes').insert({ item_id: itemId, user_id: userId })
      if (error && error.code !== '23505') throw error
    } else {
      must(await client.from('knowledge_likes').delete().eq('item_id', itemId).eq('user_id', userId))
    }
  })
}

export async function bump(itemId, kind) {
  try {
    if (!supabase) return
    await supabase.rpc('knowledge_bump', { p_item: itemId, p_kind: kind })
  } catch {
    // counters are best-effort
  }
}

export async function reportItem(userId, itemId, reason, details) {
  return run(async (client) => {
    const { error } = await client.from('knowledge_reports').insert({ item_id: itemId, user_id: userId, reason, details: String(details || '').slice(0, 500) })
    if (error && error.code !== '23505') throw error
  })
}

// ---------------------------------------------------------------- covers
/** A JPEG cover for PDFs (page 1) and videos (a frame at 1 s), made in the browser before upload. */
export async function makeCover(file) {
  const ext = extensionOf(file?.name)
  try {
    if (ext === 'pdf') {
      const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default
      const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
      const page = await doc.getPage(1)
      const vp0 = page.getViewport({ scale: 1 })
      const vp = page.getViewport({ scale: 640 / vp0.width })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(vp.width)
      canvas.height = Math.round(vp.height)
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise
      return await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.82))
    }
    if (['mp4', 'webm', 'mov', 'm4v'].includes(ext)) {
      const url = URL.createObjectURL(file)
      try {
        const video = document.createElement('video')
        video.muted = true
        video.preload = 'auto'
        video.src = url
        await new Promise((res, rej) => {
          video.onloadeddata = res
          video.onerror = rej
        })
        video.currentTime = Math.min(1, (video.duration || 2) / 3)
        await new Promise((res) => {
          video.onseeked = res
        })
        const canvas = document.createElement('canvas')
        canvas.width = 640
        canvas.height = Math.round((640 * video.videoHeight) / Math.max(1, video.videoWidth)) || 360
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height)
        return await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.82))
      } finally {
        URL.revokeObjectURL(url)
      }
    }
  } catch {
    return null
  }
  return null
}

// ---------------------------------------------------------------- sharing
export function itemPath(item) {
  return `/knowledge-hub/${item.id}`
}

/** Link used on social media: /share/k/<id> serves Open Graph tags, then opens the item. */
export function shareUrl(item, origin = typeof window !== 'undefined' ? window.location.origin : '') {
  return `${origin}/share/k/${item.id}`
}

export function socialLinks(item, url) {
  const text = `${item.title}: free CSS ${KIND_LABEL[item.kind]?.toLowerCase() || 'resource'} on Guardian Angel`
  const u = encodeURIComponent(url)
  const t = encodeURIComponent(text)
  return [
    { id: 'whatsapp', label: 'WhatsApp', href: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}` },
    { id: 'facebook', label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
    { id: 'x', label: 'X', href: `https://twitter.com/intent/tweet?text=${t}&url=${u}` },
    { id: 'linkedin', label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}` },
    { id: 'telegram', label: 'Telegram', href: `https://t.me/share/url?url=${u}&text=${t}` },
    {
      id: 'email',
      label: 'Email',
      href: `mailto:?subject=${t}&body=${encodeURIComponent(`I found this free CSS resource on Guardian Angel and thought it could help you:

${item.title}
${url}`)}`,
    },
  ]
}
