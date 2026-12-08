// Turns a spoken or typed task into { title, due, hasTime }.
// Understands: today, tonight, tomorrow, day after tomorrow, weekdays ("on Friday", "next Monday"),
// dates ("15 December", "December 15", "15/12"), "in 2 hours", "in 3 days", and times ("at 7", "7 pm", "19:30", "7:30 am", "morning").

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const PARTS = { morning: 9, afternoon: 15, evening: 18, tonight: 20, night: 21 }

const monthIndex = (word) => MONTHS.findIndex((m) => m.startsWith(word.slice(0, 3).toLowerCase()))
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

export function parseTask(input, now = new Date()) {
  let text = ` ${String(input || '').replace(/\s+/g, ' ').trim()} `
  let day = null
  let hour = null
  let minute = 0
  let relativeMs = null

  const take = (re, fn) => {
    const m = text.match(re)
    if (!m) return false
    fn(m)
    text = text.replace(m[0], ' ')
    return true
  }

  // "in 2 hours", "in 30 minutes", "in 3 days"
  take(/\bin (\d{1,3}|an?|one|two|three) (minutes?|mins?|hours?|hrs?|days?|weeks?)\b/i, (m) => {
    const n = { a: 1, an: 1, one: 1, two: 2, three: 3 }[m[1].toLowerCase()] ?? Number(m[1])
    const unit = m[2].toLowerCase()
    if (unit.startsWith('min')) relativeMs = n * 60e3
    else if (unit.startsWith('h')) relativeMs = n * 3600e3
    else if (unit.startsWith('w')) day = new Date(startOfDay(now).getTime() + n * 7 * 864e5)
    else day = new Date(startOfDay(now).getTime() + n * 864e5)
  })

  take(/\b(?:the )?day after tomorrow\b/i, () => (day = new Date(startOfDay(now).getTime() + 2 * 864e5)))
  take(/\btomorrow\b/i, () => (day = new Date(startOfDay(now).getTime() + 864e5)))
  take(/\btoday\b/i, () => (day = startOfDay(now)))
  take(/\btonight\b/i, () => {
    day = day || startOfDay(now)
    hour = hour ?? PARTS.tonight
  })

  // Weekdays: "on Friday", "next Monday", "this Sunday", "Friday"
  take(new RegExp(`\\b(?:on |next |this |coming )?(${WEEKDAYS.join('|')})\\b`, 'i'), (m) => {
    const target = WEEKDAYS.indexOf(m[1].toLowerCase())
    let diff = (target - now.getDay() + 7) % 7
    if (diff === 0) diff = 7 // "Friday" said on a Friday means next Friday
    day = new Date(startOfDay(now).getTime() + diff * 864e5)
  })

  // Dates: "15 December", "15th of Dec", "December 15", "15/12" (day/month, as in Pakistan)
  const setDate = (d, mon) => {
    if (mon < 0 || d < 1 || d > 31) return
    let date = new Date(now.getFullYear(), mon, d)
    if (date < startOfDay(now)) date = new Date(now.getFullYear() + 1, mon, d)
    day = date
  }
  take(new RegExp(`\\b(?:on )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MONTH_RE}\\b`, 'i'), (m) => setDate(Number(m[1]), monthIndex(m[2]))) ||
    take(new RegExp(`\\b(?:on )?${MONTH_RE} (\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'), (m) => setDate(Number(m[2]), monthIndex(m[1]))) ||
    take(/\b(?:on )?(\d{1,2})\/(\d{1,2})\b/, (m) => setDate(Number(m[1]), Number(m[2]) - 1))

  // Times: "at 7:30 pm", "7 pm", "19:30", "at 7", "in the morning"
  const fixHour = (h, ampm) => {
    let v = h % 24
    if (ampm) {
      const pm = /p/i.test(ampm)
      if (pm && v < 12) v += 12
      if (!pm && v === 12) v = 0
    } else if (v >= 1 && v <= 6) {
      v += 12 // "at 5" for study usually means 5 pm
    }
    return v
  }
  take(/\b(?:at |by )?(\d{1,2})[:.](\d{2}) ?(a\.?m\.?|p\.?m\.?)?(?=\s|$)/i, (m) => {
    hour = fixHour(Number(m[1]), m[3])
    minute = Math.min(59, Number(m[2]))
  }) ||
    take(/\b(?:at |by )?(\d{1,2}) ?(a\.?m\.?|p\.?m\.?)(?=\s|$)/i, (m) => {
      hour = fixHour(Number(m[1]), m[2])
    }) ||
    take(/\b(?:at|by) (\d{1,2})(?: o'?clock)?\b/i, (m) => {
      hour = fixHour(Number(m[1]), '')
    })
  take(/\b(?:in the |this |tomorrow )?(morning|afternoon|evening|night)\b/i, (m) => {
    hour = hour ?? PARTS[m[1].toLowerCase()]
  })

  let due = null
  let hasTime = false
  if (relativeMs != null) {
    due = new Date(now.getTime() + relativeMs)
    hasTime = true
  } else if (day || hour != null) {
    const base = day || startOfDay(now)
    if (hour != null) {
      due = new Date(base.getFullYear(), base.getMonth(), base.getDate(), hour, minute)
      hasTime = true
      // "at 7" said in the evening, with no day, means the next 7 o'clock
      if (!day && due < now) due = new Date(due.getTime() + 864e5)
    } else {
      due = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 23, 59)
    }
  }

  const title = text
    .replace(/\s+/g, ' ')
    .replace(/^\s*(remind me to|i need to|i have to|add( a)? task( to)?|task)\s+/i, '')
    .replace(/\s+(on|at|by|for|in|the)\s*$/i, '')
    .replace(/[\s,.;:-]+$/, '')
    .trim()

  return {
    title: title ? title.charAt(0).toUpperCase() + title.slice(1) : '',
    due: due ? due.getTime() : null,
    hasTime,
  }
}

/** "Today, 7:00 pm", "Tomorrow", "Fri 15 Dec, 9:00 am" */
export function describeDue(due, hasTime, now = new Date()) {
  if (!due) return ''
  const d = new Date(due)
  const days = Math.round((startOfDay(d) - startOfDay(now)) / 864e5)
  const dayLabel =
    days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days === -1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  if (!hasTime) return dayLabel
  return `${dayLabel}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase()}`
}
