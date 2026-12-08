// Voice recordings live in the private Supabase Storage bucket "voice-notes", under <user id>/<area>/<file>.
// Bucket and rules: supabase/migrations/20261210_voice.sql
import { supabase } from '../utils/supabaseClient.js'
import { extensionFor } from './useRecorder.js'

const BUCKET = 'voice-notes'

function newId() {
  try {
    return crypto.randomUUID()
  } catch {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`
  }
}

/** Uploads a recording and returns its storage path. area: 'notes' | 'suggestions' | 'interview'. */
export async function uploadVoice(userId, area, recording) {
  if (!supabase || !userId) throw new Error('Sign in to save voice notes.')
  const path = `${userId}/${area}/${newId()}.${extensionFor(recording.mime)}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, recording.blob, {
    contentType: recording.mime.split(';')[0],
    upsert: false,
  })
  if (error) {
    if (/bucket|not found/i.test(error.message)) throw new Error('Voice notes are not switched on yet. Run the latest SQL file in Supabase.')
    if (/size|large/i.test(error.message)) throw new Error('This recording is too long to save.')
    throw new Error('Could not save the recording. Check your connection and try again.')
  }
  return path
}

const cache = new Map()

/** A short-lived private link for playing a recording. */
export async function voiceUrl(path) {
  const hit = cache.get(path)
  if (hit && hit.expires > Date.now()) return hit.url
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60)
  if (error || !data?.signedUrl) throw new Error('Could not load this recording.')
  cache.set(path, { url: data.signedUrl, expires: Date.now() + 55 * 60 * 1000 })
  return data.signedUrl
}

export async function removeVoice(path) {
  if (!supabase || !path) return
  cache.delete(path)
  await supabase.storage.from(BUCKET).remove([path])
}
