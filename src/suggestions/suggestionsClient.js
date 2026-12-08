// Suggestion Box data. SQL functions: supabase/migrations/20261208_suggestions.sql
import { supabase } from '../utils/supabaseClient.js'

export const CATEGORIES = [
  { id: 'feature', label: 'New feature', icon: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6' },
  { id: 'content', label: 'Study content', icon: 'M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h6' },
  { id: 'design', label: 'Look and feel', icon: 'M12 3a9 9 0 1 0 0 18c1 0 1.5-.7 1.5-1.5 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.8.7-1.5 1.5-1.5H16a5 5 0 0 0 5-5c0-4.4-4-7.8-9-7.8zM7.5 11.5h.01M10 7.5h.01M15 7.5h.01' },
  { id: 'app', label: 'Mobile app', icon: 'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2' },
  { id: 'bug', label: 'Something broken', icon: 'M8 8a4 4 0 0 1 8 0v6a4 4 0 0 1-8 0zM12 12v6M4 12h4M16 12h4M5 7l3 2M19 7l-3 2M5 18l3-2M19 18l-3-2' },
  { id: 'other', label: 'Something else', icon: 'M21 12a8 8 0 0 1-11.8 7L4 20l1.1-4.5A8 8 0 1 1 21 12z' },
]

export const STATUSES = {
  new: { label: 'New', tone: 'new' },
  reviewing: { label: 'Under review', tone: 'reviewing' },
  planned: { label: 'Planned', tone: 'planned' },
  done: { label: 'Live now', tone: 'done' },
  not_now: { label: 'Not for now', tone: 'not-now' },
}

export const categoryOf = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1]

function fail(error, fallback) {
  const message = String(error?.message || '')
  // Messages raised by our own SQL functions are written for people; anything else gets a plain fallback.
  if (message && !/^(permission|relation|function|column|JWT|new row|duplicate|violates)/i.test(message) && message.length < 160) {
    throw new Error(message)
  }
  if (/check constraint/i.test(message)) throw new Error('Please check the title (4 to 120 characters) and details.')
  throw new Error(fallback)
}

export async function fetchBoard() {
  if (!supabase) return []
  const { data, error } = await supabase.rpc('suggestion_board', { p_limit: 300 })
  if (error) fail(error, 'Could not load suggestions. Please refresh the page.')
  return data || []
}

export async function submitSuggestion({ category, title, details, isPublic, anonymous }) {
  if (!supabase) throw new Error('Suggestions are not available right now.')
  const { data, error } = await supabase.rpc('suggestion_submit', {
    p_category: category,
    p_title: title,
    p_details: details,
    p_public: isPublic,
    p_anonymous: anonymous,
  })
  if (error) fail(error, 'Could not send your suggestion. Please try again.')
  return data
}

export async function toggleVote(id) {
  const { data, error } = await supabase.rpc('suggestion_vote', { p_id: id })
  if (error) fail(error, 'Could not save your vote. Please try again.')
  return data
}

export async function deleteSuggestion(id) {
  const { error } = await supabase.rpc('suggestion_delete', { p_id: id })
  if (error) fail(error, 'Could not delete this suggestion.')
}

export async function adminUpdate(id, { status, reply, hidden }) {
  const { error } = await supabase.rpc('suggestion_admin_update', {
    p_id: id,
    p_status: status,
    p_reply: reply,
    p_hidden: hidden,
  })
  if (error) fail(error, 'Could not save. Please try again.')
}

export async function attachSuggestionAudio(id, path, seconds) {
  const { error } = await supabase.rpc('suggestion_attach_audio', { p_id: id, p_path: path, p_seconds: seconds })
  if (error) fail(error, 'Your suggestion was sent, but the voice note could not be attached.')
}
