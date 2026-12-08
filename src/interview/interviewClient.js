// Interview practice attempts. Table and rules: supabase/migrations/20261210_voice.sql
import { supabase } from '../utils/supabaseClient.js'
import { removeVoice, uploadVoice } from '../voice/voiceStorage.js'

export async function fetchAttempts() {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('interview_attempts')
    .select('id, question_id, question, category, audio_path, seconds, rating, note, created_at')
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) {
    if (/relation|does not exist|schema cache/i.test(error.message)) throw new Error('Interview practice is not switched on yet. Run the latest SQL file in Supabase.')
    throw new Error('Could not load your past answers.')
  }
  return data || []
}

export async function saveAttempt(userId, { question, recording, rating, note }) {
  const path = await uploadVoice(userId, 'interview', recording)
  const { data, error } = await supabase
    .from('interview_attempts')
    .insert({
      user_id: userId,
      question_id: question.id,
      question: question.text,
      category: question.category,
      audio_path: path,
      seconds: recording.seconds,
      rating: rating || null,
      note: String(note || '').slice(0, 1000),
    })
    .select('id, question_id, question, category, audio_path, seconds, rating, note, created_at')
    .single()
  if (error) {
    removeVoice(path).catch(() => {})
    throw new Error('Could not save your answer. Please try again.')
  }
  return data
}

export async function updateAttempt(id, patch) {
  const { error } = await supabase.from('interview_attempts').update(patch).eq('id', id)
  if (error) throw new Error('Could not save. Please try again.')
}

export async function deleteAttempt(attempt) {
  const { error } = await supabase.from('interview_attempts').delete().eq('id', attempt.id)
  if (error) throw new Error('Could not delete this answer.')
  removeVoice(attempt.audio_path).catch(() => {})
}
