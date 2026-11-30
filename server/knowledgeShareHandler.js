// Social share page for a Knowledge Hub item: /share/k/<id> (rewritten to /api/knowledge-share?id=<id>).
// Link-preview bots (WhatsApp, Facebook, LinkedIn, X) read the Open Graph tags; people are sent straight on
// to the item page. Reads only published rows through the public anon key, the same as the website does.

const SITE = String(process.env.VITE_PUBLIC_SITE_URL || 'https://www.cssguardianangel.com').replace(/\/+$/, '')
const SUPABASE_URL = String(process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').replace(/\/+$/, '')
const ANON_KEY = String(process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '')
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const KIND = { notes: 'notes', document: 'document', slides: 'slides', video: 'video lecture', image: 'visual notes', audio: 'audio', link: 'resource' }

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

async function rest(path) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` },
    signal: AbortSignal.timeout(5000),
  })
  if (!r.ok) return null
  const rows = await r.json()
  return Array.isArray(rows) ? rows[0] || null : null
}

function youTubeId(url) {
  const m = String(url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/i)
  return m ? m[1] : ''
}

export async function handleKnowledgeShare(req, res) {
  const id = String(req.query?.id || '').trim()
  const target = UUID.test(id) ? `${SITE}/knowledge-hub/${id}` : `${SITE}/knowledge-hub`
  let title = 'Guardian Knowledge Hub | Free CSS notes and lectures'
  let description = 'Free CSS notes, lectures, slides and videos shared by CSS qualifiers and aspirants on Guardian Angel.'
  let image = `${SITE}/og-image.jpg`

  if (UUID.test(id) && SUPABASE_URL && ANON_KEY) {
    try {
      const item = await rest(
        `knowledge_items?id=eq.${id}&status=eq.published&select=title,description,kind,thumb_path,file_path,external_url,user_id`,
      )
      if (item) {
        const who = await rest(`knowledge_contributors?user_id=eq.${item.user_id}&select=display_name,headline`)
        const by = who?.display_name ? ` by ${who.display_name}${who.headline ? ` (${who.headline})` : ''}` : ''
        title = `${item.title} | Free CSS ${KIND[item.kind] || 'resource'}`
        description = (item.description ? `${item.description.slice(0, 160)}` : `Free CSS ${KIND[item.kind] || 'resource'}`) + `${by}. Shared on Guardian Angel.`
        const pub = (p) => `${SUPABASE_URL}/storage/v1/object/public/ga-knowledge/${p.split('/').map(encodeURIComponent).join('/')}`
        const yt = youTubeId(item.external_url)
        if (item.thumb_path) image = pub(item.thumb_path)
        else if (item.kind === 'image' && item.file_path) image = pub(item.file_path)
        else if (yt) image = `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`
      }
    } catch {
      // fall back to the hub's own preview
    }
  }

  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(target)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Guardian Angel">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(target)}">
<meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
<meta http-equiv="refresh" content="0;url=${esc(target)}">
</head><body>
<p>Opening <a href="${esc(target)}">${esc(title)}</a>…</p>
<script>location.replace(${JSON.stringify(target)})</script>
</body></html>`

  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600')
  res.status(200).send(html)
}
