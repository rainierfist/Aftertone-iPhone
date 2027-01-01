import { invoke, desktop } from './api.svelte.js'
import { playlistsIn } from './csv.js'
import { merge } from './merge.js'
import { choosePhoto, dropPhoto } from './photos.js'

// Everything the listener owns. Saved as one JSON file by the backend.
export const library = $state({
  liked: [],
  // { id, title, tracks, detail }, for imported ones also { from, kind, art, subtitle, count }, and the
  // listener's own photos: { cover, back }
  playlists: [],
  history: [], // most recent first
  folders: [],
  volume: 0.8,
  phone: false, // whether this PC serves the phone version
  autoplay: true,
  offsets: {}, // lyric timing nudges in seconds, by track id
  lyricSource: {}, // chosen lyric source index, by track id
  list: false, // the lyrics as a plain list instead of in motion
  photos: {}, // chosen artist pictures, by name in lower case
  searched: [], // artists looked for, { id, name }, most recent first
  eq: { on: false, bands: [5.5, 5.5, 1.5, -2.5, 1, 1.5, 2, 2.5, 4.5, 7], own: null }, // in dB, see `Signature` in lib/sound.svelte.js; `own` is the last shape made by hand
  quality: { pc: 'lossless', wifi: 'lossless', cellular: 'lossless', download: 'lossless' }, // the best wanted, by where songs come from
  film: { pc: '1080p', wifi: '1080p', cellular: '1080p' }, // how large videos may be, see FILMS in lib/ownfilm.svelte.js
  recent: null, // what was opened from a search, cards or { kind: 'song', track }, most recent first; null before the first
})

export const local = $state({ tracks: [], scanning: false })

let rev = 0
let saved = {} // each part as last known by the backend, to send only what changed
let timer
let waiting = false // a save failed and is being retried
const touched = new Set() // the parts to look through; reading a whole library takes long enough to be seen

/** Saves the named parts, or whatever changed. */
export function save(...parts) {
  for (const k of parts.length ? parts : Object.keys(library)) touched.add(k)
  clearTimeout(timer)
  timer = setTimeout(push, 300)
}

async function push() {
  timer = null
  const changes = {}, before = {}
  for (const k of touched) {
    const text = JSON.stringify(library[k])
    if (text !== saved[k]) [changes[k], before[k], saved[k]] = [JSON.parse(text), saved[k], text]
  }
  touched.clear()
  if (!Object.keys(changes).length) return
  try {
    const now = await invoke('save', { changes, rev })
    waiting = false
    if (now.library) { // the other device was faster: what both changed comes together, and is saved then
      Object.assign(saved, before)
      for (const [k, v] of Object.entries(now.library)) {
        if (!(k in library)) continue
        if (k in changes) { library[k] = merge(saved[k] && JSON.parse(saved[k]), $state.snapshot(library[k]), v); touched.add(k) } else if (JSON.stringify(v) !== saved[k]) library[k] = v
        saved[k] = JSON.stringify(v)
      }
      for (const k in changes) touched.add(k)
      rev = now.rev
      timer ??= setTimeout(push, 0)
    } else if (now.rev === rev + 1) rev = now.rev
    for (const heard of listeners) heard(Object.keys(changes))
  } catch (e) {
    for (const k in changes) { delete saved[k]; touched.add(k) }
    if (!waiting) toast(`That change is not saved yet; trying again. ${e}`)
    waiting = true
    timer ??= setTimeout(push, 4000)
  }
}

const listeners = new Set()
/** Tells `heard` which parts were saved, each time. */
export const onSave = (heard) => listeners.add(heard)
/** Takes in parts that were brought together with another device, and keeps `beside` with them, all in one go. */
export async function takeIn(parts, beside) {
  for (const [k, v] of Object.entries(parts)) { library[k] = v; saved[k] = JSON.stringify(v) }
  const now = (await invoke('save', { changes: { ...parts, ...beside } })).rev
  if (now === rev + 1) rev = now
}
/** What is kept with the library without being a part of it: how things stand with the PC. */
export let synced = null

async function pull() {
  if (timer) return
  const got = await invoke('library', { since: rev })
  if (!got.library || timer) return
  rev = got.rev
  synced = got.library.sync ?? null
  for (const [k, v] of Object.entries(got.library)) {
    if (k in library && JSON.stringify(v) !== saved[k]) library[k] = v
    saved[k] = JSON.stringify(v)
  }
}

export async function load() {
  await pull()
  setInterval(() => document.hidden || pull().catch(() => {}), 4000)
  document.addEventListener('visibilitychange', () => document.hidden || pull().catch(() => {}))
  if (!desktop) local.tracks = await invoke('local_tracks')
  else if (library.folders.length) scan()
}

export async function scan() {
  local.scanning = true
  try {
    local.tracks = await invoke('scan_local', { folders: $state.snapshot(library.folders) })
  } finally {
    local.scanning = false
  }
}

export function searched(artist) {
  library.searched = [artist, ...library.searched.filter((a) => a.name !== artist.name)].slice(0, 20)
  save('searched')
}

// An artist or album may be kept from before its official address was known; then the name tells.
const same = (a, b) => a.kind === b.kind && (a.track ? a.track.id === b.track.id : a.url && b.url ? a.url === b.url : a.url || b.url ? a.title === b.title && (a.kind === 'artist' || a.subtitle === b.subtitle) : a.id === b.id)
/** Recent searches. Artists looked for before the app kept them make the start. */
const pair = (r) => r.kind === 'artist' && /&|,/.test(r.title) && r.art?.includes('/artist//') // two names listed as one artist, without a photo
export const recents = () => library.recent?.filter((r) => !pair(r)) ?? library.searched.map(({ id, name }) => ({ kind: 'artist', id: id ?? name, title: name, subtitle: 'Artist', art: '' }))
export function keepRecent(item) {
  library.recent = [plain(item), ...recents().filter((r) => !same(r, item))].slice(0, 30)
  save('recent')
}
export function dropRecent(item) {
  library.recent = item ? recents().filter((r) => !same(r, item)) : []
  save('recent')
}

/** The artists closest to the listener: recent plays and searches count most, then likes and playlists. */
export function favourites() {
  const score = new Map()
  const add = (name, id, n) => {
    name = name.split(/[,&•]| feat\. /)[0].trim()
    if (!name) return
    const a = score.get(name.toLowerCase()) ?? { id: null, name, n: 0 }
    a.id ??= id ?? null
    a.n += n
    score.set(name.toLowerCase(), a)
  }
  library.history.slice(0, 60).forEach((t, i) => add(t.artist, t.artistId, 1 / (1 + i * 0.1)))
  library.searched.forEach((a, i) => add(a.name, a.id, 1 / (1 + i * 0.3)))
  library.liked.slice(0, 100).forEach((t) => add(t.artist, t.artistId, 0.3))
  library.playlists.forEach((p) => p.tracks.slice(0, 100).forEach((t) => add(t.artist, t.artistId, 0.05)))
  return [...score.values()].sort((a, b) => b.n - a.n).slice(0, 3).map(({ id, name }) => ({ id, name }))
}

const plain = (t) => $state.snapshot(t)

const likes = $derived(new Set(library.liked.map((t) => t.id)))
export const isLiked = (t) => likes.has(t.id)

export function toggleLike(t) {
  library.liked = isLiked(t) ? library.liked.filter((x) => x.id !== t.id) : [plain(t), ...library.liked]
  save('liked')
}

export function remember(t) {
  library.history = [plain(t), ...library.history.filter((x) => x.id !== t.id && (x.title !== t.title || x.artist !== t.artist))].slice(0, 200)
  save('history')
}

export function createPlaylist(title, tracks = [], info = {}) {
  const p = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, title, tracks: plain(tracks), ...info }
  library.playlists.unshift(p)
  save()
  return p
}

/** When a playlist was made, which its id begins with. */
export const madeOn = (p) => new Date(parseInt(p.id.slice(0, 8), 36))

/** Lets the listener choose a playlist's `cover` or `back`ground, or takes it away. */
export async function picture(playlist, kind, away = false) {
  try {
    const url = away ? '' : await choosePhoto(kind, playlist[kind])
    if (url === null) return
    if (away) dropPhoto(playlist[kind])
    playlist[kind] = url
    save()
  } catch (e) { toast(String(e?.message ?? e)) }
}

export function removePlaylist(id) {
  const gone = library.playlists.find((p) => p.id === id)
  if (!gone) return
  library.playlists = library.playlists.filter((p) => p.id !== id)
  save()
  for (const photo of [gone.cover, gone.back]) if (photo) dropPhoto(photo)
}

const songs = (n) => `${n} ${n === 1 ? 'song' : 'songs'}`

/** Saves what a link led to, with everything its service says about it. A link saved before leads to that same playlist. */
export function keepList({ kind, title, subtitle, detail, art, count, tracks }, url) {
  const from = url.trim().replace(/^https?:\/\//, '').replace(/([?&])(si|feature|pi|utm_\w+)=[^&]*/g, '$1').replace(/[?&]+$/, '')
  const had = library.playlists.find((p) => p.from === from)
  if (had) return { list: had, note: 'Already in your library' }
  const list = createPlaylist(title, tracks, { from, kind, subtitle, detail, art, count })
  return { list, note: count > tracks.length ? `The first ${tracks.length} of ${count} songs. Import a CSV file for the rest.` : songs(tracks.length) }
}

export async function importLink(url) {
  const got = await invoke('open_link', { url })
  if (got.kind === 'Song') throw new Error('That link is a single song, not a playlist')
  return keepList(got, url)
}

/** A file completes the playlist of the same name, so one imported by link keeps its cover and details. */
export async function importFile(file) {
  const same = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const made = playlistsIn(await file.text(), file.name).map(({ title, tracks }) => {
    const had = library.playlists.find((p) => same(p.title) && same(p.title) === same(title))
    if (!had) return { list: createPlaylist(title, tracks), note: songs(tracks.length) }
    const known = new Set(had.tracks.map((t) => t.id))
    const more = tracks.filter((t) => !known.has(t.id))
    had.tracks.push(...more)
    save()
    return { list: had, note: `${songs(more.length)} added, ${had.tracks.length} in all` }
  })
  return made.length === 1 ? made[0] : { list: made[0].list, note: `${made.length} playlists imported` }
}

export function addTo(playlist, track) {
  if (playlist.tracks.some((t) => t.id === track.id)) return toast(`Already in ${playlist.title}`)
  playlist.tracks.push(plain(track))
  save()
  toast(`Added to ${playlist.title}`)
}

// Keeps saved copies of a song current once its artwork or chosen version is known. An imported playlist's covers
// arrive one by one; they are put away together, as each time means going through every list.
const patches = new Map()
export function patchTrack(id, fields) {
  if (!patches.size) setTimeout(patch, 500)
  patches.set(id, { ...patches.get(id), ...fields })
}
function patch() {
  for (const part of ['liked', 'history', 'playlists']) {
    let hit = false
    for (const t of part === 'playlists' ? library.playlists.flatMap((p) => p.tracks) : library[part]) {
      if (patches.has(t.id)) hit = !!Object.assign(t, patches.get(t.id))
    }
    if (hit) save(part)
  }
  patches.clear()
}

export const toasts = $state([])
export function toast(text) {
  const item = { id: Math.random(), text }
  toasts.push(item)
  setTimeout(() => toasts.splice(toasts.findIndex((t) => t.id === item.id), 1), 4500)
}
