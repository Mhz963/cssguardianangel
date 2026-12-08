const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z\s'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** True when what was heard contains the word (or each word of a phrase). */
export function heardWord(target, heard) {
  const t = norm(target)
  const h = ` ${norm(heard)} `
  if (!t) return false
  return t.split(' ').every((w) => h.includes(` ${w} `) || h.includes(` ${w}s `))
}
