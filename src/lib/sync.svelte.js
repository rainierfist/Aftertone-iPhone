// Keeps the library on the iPhone and the one on the PC the same, over the home network. The iPhone does it all: it
// remembers what both had when they last met (`base`), brings together what changed on either side since, and gives both
// the outcome. Nothing leaves the home.
import { native } from './iphone.js'
import { library, onSave, synced, takeIn, toast } from './library.svelte.js'
import { merge, same } from './merge.js'
import { go, showStage } from './nav.svelte.js'

// What belongs to the listener. Loudness, sound, quality and the folders of a PC stay with each device.
const PARTS = { liked: [], playlists: [], history: [], searched: [], recent: null, offsets: {}, lyricSource: {}, photos: {} }
const MOST = { history: 200, searched: 20, recent: 30 }

/** How things stand: the `name` of the PC, `when` both last met, and what is in the way, if anything. */
export const pc = $state({ name: '', when: 0, busy: false, trouble: '', invited: null })

// { at: addresses, key, name, when, rev: of the PC's library then, base, photos: [[address on the PC, address here]] }
let kept = null
const all = (of) => Object.fromEntries(Object.keys(PARTS).map((k) => [k, of[k] ?? PARTS[k]]))
const empty = (l) => !l.liked.length && !l.playlists.length && !l.history.length

async function ask(path, body, raw = false) {
  const got = await native('pc', { at: kept.at, key: kept.key, path, raw, ...(body && { body: JSON.stringify(body) }) }).catch(() => { throw 'away' })
  if (got.at) kept.at = [kept.at[got.at], ...kept.at.filter((_, i) => i !== got.at)] // it has moved
  if (got.status === 401) throw 'forgotten'
  if (got.status !== 200) throw 'away'
  return raw ? got.body : JSON.parse(got.body)
}

// Each device keeps the listener's own photos as files of its own, so their addresses differ.
const own = (url) => url?.includes('/picture/')
async function photos(playlists, to, carry) {
  const from = 1 - to
  return Promise.all(playlists.map(async (p) => {
    const out = { ...p }
    for (const k of ['cover', 'back']) {
      if (!own(p[k])) continue
      let pair = kept.photos.find((x) => x[from] === p[k])
      if (!pair) {
        const url = await carry(p[k])
        if (!url) { delete out[k]; continue }
        kept.photos.push(pair = to ? [p[k], url] : [url, p[k]])
      }
      out[k] = pair[to]
    }
    return out
  }))
}
const fetched = (url) => ask('/stream/picture/' + url.split('/picture/')[1], null, true).then((data) => data && native('picture', { data }))
const sent = (url) => native('photo', { url }).then((data) => data && ask('/api/picture', { data }))

/** Two that meet for the first time may have the same playlist under different names of their own. */
function align(theirs, mine) {
  const bare = (s = '') => s.trim().toLowerCase()
  const ids = new Set(mine.map((p) => p.id))
  return theirs.map((p) => {
    const twin = !ids.has(p.id) && mine.find((m) => (m.from || p.from ? m.from === p.from : bare(m.title) === bare(p.title)) && !theirs.some((t) => t.id === m.id))
    return twin ? { ...p, id: twin.id } : p
  })
}

async function meet() {
  const got = await ask('/api/library', { since: kept.rev })
  const before = all($state.snapshot(library))
  if (!got.library && same(kept.base, before)) return true
  const theirs = got.library ? all(got.library) : structuredClone(kept.base)
  if (got.library) theirs.playlists = await photos(theirs.playlists, 1, fetched)
  const mine = all($state.snapshot(library))
  // One that has nothing at all was set up anew. That is no wish to empty the other.
  const base = kept.base && !empty(mine) && !empty(theirs) ? kept.base : null
  const ids = theirs.playlists.map((p) => p.id)
  if (!base) theirs.playlists = align(theirs.playlists, mine.playlists)
  const one = Object.fromEntries(Object.keys(PARTS).map((k) => [k, merge(base?.[k], mine[k], theirs[k], k)]))
  for (const k in MOST) one[k] = one[k]?.slice(0, MOST[k]) ?? null

  const changes = {}
  for (const k in PARTS) if (!same(one[k], theirs[k]) || (k === 'playlists' && !same(ids, one[k].map((p) => p.id)))) changes[k] = k === 'playlists' ? await photos(one[k], 0, sent) : one[k]
  let rev = got.rev
  if (Object.keys(changes).length) {
    const now = await ask('/api/save', { changes, rev })
    if (now.library) return false // changed there just now: once more
    rev = now.rev
  }
  if (!kept) return true // disconnected meanwhile
  // What was changed here in the meantime goes on top.
  const parts = {}
  for (const k in PARTS) {
    const now = $state.snapshot(library[k]) ?? PARTS[k], v = merge(mine[k], now, one[k], k)
    if (!same(v, now)) parts[k] = v
  }
  kept = { ...kept, rev, base: one, when: Date.now() }
  await takeIn(parts, { sync: kept })
  // Photos nobody shows any more, on either side.
  const shown = (lists) => new Set(lists.flatMap((p) => [p.cover, p.back]))
  const here = shown($state.snapshot(library.playlists)), then = shown(mine.playlists), there = shown(one.playlists)
  for (const url of then) if (own(url) && !here.has(url)) native('picture', { data: '', old: url }).catch(() => {})
  for (const pair of kept.photos.filter((x) => !here.has(x[1]) && !there.has(x[1]))) {
    ask('/api/picture', { data: '', old: pair[0] }).catch(() => {})
    kept.photos = kept.photos.filter((x) => x !== pair)
  }
  return true
}

let timer
/** Meets the PC now, and from then on every so often for as long as the app is on show. */
export async function syncNow() {
  if (!kept || pc.busy) return
  clearTimeout(timer)
  pc.busy = true
  try {
    for (let i = 0; i < 4 && !(await meet()); i++);
    Object.assign(pc, { when: Date.now(), trouble: '' })
  } catch (e) {
    pc.trouble = ['away', 'forgotten'].includes(e) ? e : 'failed'
    if (pc.trouble === 'failed') console.warn('sync', e)
  }
  pc.busy = false
  later(pc.trouble ? 30000 : 15000)
}
function later(ms) {
  clearTimeout(timer)
  if (kept && !document.hidden && pc.trouble !== 'forgotten') timer = setTimeout(syncNow, ms)
}

/** Reads the code of a PC that the camera has opened, which then waits in `pc.invited` for a yes. */
async function invitation() {
  const url = await native('invited').catch(() => '')
  if (!String(url).startsWith('aftertone://pair?')) return
  const q = new URL(url).searchParams, at = q.get('at') ?? '', host = q.get('host') ?? '', key = q.get('key') ?? ''
  if (!/^(10|127|172|192|169|100)(\.\d{1,3}){3}$/.test(at) || !/^[\w-]{1,63}$/.test(host) || !/^[0-9a-f]{32}$/.test(key)) return toast('That code is not from Aftertone.')
  pc.invited = { at: [at, `${host}.local`], name: host, key }
  showStage(false)
  go('sound')
}
export async function accept() {
  const { at, name, key } = pc.invited
  pc.invited = null
  kept = { at, name, key, when: 0, rev: 0, base: null, photos: [] }
  Object.assign(pc, { name, when: 0, trouble: '' })
  await syncNow()
  // The iPhone may just be asking whether the app may look around at home.
  for (let i = 0; i < 10 && pc.trouble === 'away' && !pc.when; i++) { await new Promise((r) => setTimeout(r, 2000)); await syncNow() }
  if (pc.when) toast(`In sync with ${name}`)
}
export async function part() {
  kept = null
  clearTimeout(timer)
  Object.assign(pc, { name: '', when: 0, trouble: '' })
  await takeIn({}, { sync: null })
}

export function keepInStep() {
  kept = synced
  if (kept) { Object.assign(pc, { name: kept.name, when: kept.when }); syncNow() }
  invitation()
  addEventListener('invited', invitation)
  onSave((parts) => parts.some((k) => k in PARTS) && later(2500))
  document.addEventListener('visibilitychange', () => (document.hidden ? clearTimeout(timer) : later(300)))
}
