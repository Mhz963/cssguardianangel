/** 75 -> "1:15" */
export function formatSeconds(total) {
  const s = Math.max(0, Math.round(Number(total) || 0))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
