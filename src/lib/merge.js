// Brings together two copies of a library that were changed apart from each other. `base` is what both had the last
// time they met: what one side lacks since then was removed there, and what only one side has was added there.

const isMap = (v) => v && typeof v === 'object' && !Array.isArray(v)
/** Whether two values say the same, whatever order their fields are in. */
export function same(a, b) {
  if (a === b) return true
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]))
  if (!isMap(a) || !isMap(b)) return (a ?? null) === (b ?? null)
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]))
}

// What an entry is told by: a song, playlist or artist by its id, a card by the page it leads to.
const keyOf = (v) => !isMap(v) ? JSON.stringify(v) : v.track ? `song ${v.track.id}` : v.kind && !v.tracks ? `${v.kind} ${v.url || v.id}` : `${v.id ?? v.name}`
// The same song may have been found in two places, under two ids.
const nameOf = (v) => (v?.title && v.artist ? `${v.title}|${v.artist}`.toLowerCase() : null)
const songs = (p) => [p.title, p.tracks.map((t) => t.id)]

/** `mine` and `theirs` as one. Where both changed the same thing, `mine` stays. */
export function merge(base, mine, theirs, name = '') {
  if (same(mine, theirs) || same(base, theirs)) return mine
  if (same(base, mine) || mine == null) return theirs
  if (theirs == null) return mine
  if (Array.isArray(mine) && Array.isArray(theirs)) return lists(Array.isArray(base) ? base : [], mine, theirs, name === 'tracks')
  if (!isMap(mine) || !isMap(theirs)) return mine
  const out = {}
  for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const v = merge(base?.[k], mine[k], theirs[k], k)
    if (v !== undefined) out[k] = v
  }
  return out
}

/** The entries put in front since `base`, which is all of them up to where the rest still has its order. */
function fresh(all, base) {
  const at = new Map(base.map((k, i) => [k, i]))
  let n = all.length, last = Infinity
  while (n && at.has(all[n - 1]) && at.get(all[n - 1]) < last) last = at.get(all[--n])
  return all.slice(0, n)
}

/** New songs join a playlist at its `end`, and everything else in front. */
function lists(base, mine, theirs, end) {
  const [B, M, T] = [base, mine, theirs].map((all) => new Map(all.map((v) => [keyOf(v), v])))
  const names = new Set(mine.map(nameOf).filter(Boolean))
  const find = (k) => {
    const [b, m, t] = [B.get(k), M.get(k), T.get(k)]
    if (m && t) return merge(b, m, t)
    const left = m ?? t
    if (!b) return t && names.has(nameOf(t)) ? null : left // added, unless it is there under another id
    return left?.tracks && !same(songs(left), songs(b)) ? left : null // removed, unless it has become another playlist since
  }
  const [b, m, t] = [B, M, T].map((all) => [...all.keys()])
  const order = end ? [...m, ...t] : [...fresh(m, b), ...fresh(t, b), ...b, ...m, ...t]
  return [...new Set(order)].map(find).filter(Boolean)
}
