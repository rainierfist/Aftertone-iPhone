import { iphone, native } from './iphone.js'
import { invoke, desktop, aac, STREAM } from './api.svelte.js'
import { library, patchTrack, remember, save, toast } from './library.svelte.js'
import { wear } from './color.js'
import { sized, smaller } from './format.js'
import { official } from './covers.svelte.js'
import { findRelease, putRight, releaseOf, stays } from './releases.js'
import { idIn, idOf, leadOf } from './spotify.js'
import { beatAt, detectBeats, BEAT_STEP } from './beats.js'
import { level, loudness, plug, sounding } from './sound.svelte.js'
import { nav, go, places, restore } from './nav.svelte.js'

export const player = $state({
  queue: [],
  index: -1,
  context: '',
  playing: false,
  loading: false,
  time: 0,
  duration: 0,
  shuffle: false,
  repeat: 'off', // off | all | one
  media: null, // what the backend found to play
  peaks: null,
  lyrics: null, // null while searching, [] when nothing exists
})

export const current = () => player.queue[player.index]
let nativeClock = { time: 0, rate: 0, received: 0 }
export const audio = iphone ? {
  get currentTime() {
    const elapsed = Math.min(0.25, Math.max(0, performance.now() - nativeClock.received) / 1000)
    return nativeClock.time + elapsed * nativeClock.rate
  },
  addEventListener() {}
} : new Audio()
audio.preload = 'auto'
if (desktop) plug(audio)

let run = 0 // goes up with every song change, so late answers for an old song are ignored
let failures = 0
let unshuffled = null
let beat = null

export const energy = () => (player.playing && !player.loading ? beatAt(beat, audio.currentTime) : 0)

// Phones only allow sound that a tap started. Playing a silent moment on the first tap opens the
// element up for the songs that follow, which take a few seconds to find.
if (!desktop && !iphone) {
  const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='
  const unlock = () => {
    if (!audio.src) { audio.src = SILENCE; audio.play().catch(() => {}) }
    removeEventListener('pointerup', unlock, true)
  }
  addEventListener('pointerup', unlock, true)
}

const streamUrl = (key) => STREAM + key
const ready = new Map() // songs already found, so the next one starts even while a phone is locked
const named = (t) => `${t.id}|${t.pin ?? ''}|${level()}`

// A song on its way is not asked for again. Should what was only meant to be ahead fail, the listener gets a try of their own.
const coming = new Map()
function resolve(track, fresh = false, ahead = false) {
  const name = named(track), had = !fresh && coming.get(name)
  if (had) return ahead ? had : had.catch(() => resolve(track))
  const asked = invoke('resolve', { track: $state.snapshot(track), fresh, aac, ahead, level: level() }).then((found) => {
    if (ready.size > 24) ready.delete(ready.keys().next().value)
    ready.set(name, found)
    return found
  }).finally(() => coming.get(name) === asked && coming.delete(name))
  coming.set(name, asked)
  return asked
}

// Resting on a song starts preparing it, so the click feels immediate.
let resting
export function prepare(track) {
  clearTimeout(resting)
  if (track) resting = setTimeout(() => {
    if (iphone) warm([track])
    else if (!ready.has(named(track))) resolve(track, false, true).catch(() => {})
    wordsOf(track)
  }, 120)
}

// Opening a new song takes several seconds, much of it YouTube's own hold on fresh addresses. So the songs
// most likely to be played next are opened beforehand: a few at a time, and only so many an hour, because
// YouTube turns away guests who ask for too much.
const [LANES, HOURLY] = [5, 60] // a page asks for three, which leaves room for the page after it
let line = []
let working = 0
const opened = [] // when each song was opened that was not already saved

export function warm(tracks) {
  if (iphone) return void native('ahead', { tracks }).catch(() => {}) // it knows its own limits (ios/Ahead.swift)
  const fresh = tracks.filter((t) => !t.id.startsWith('file:') && !ready.has(named(t)))
  const names = new Set(fresh.map(named))
  line = [...fresh, ...line.filter((t) => !names.has(named(t)))].slice(0, 8)
  pump()
}

function pump() {
  while (opened[0] < performance.now() - 3600e3) opened.shift()
  while (working < LANES && line.length && opened.length < HOURLY) {
    const track = line.shift()
    if (ready.has(named(track)) || coming.has(named(track))) continue
    const from = performance.now()
    working++
    resolve(track, false, true).catch(() => {}).finally(() => {
      working--
      if (performance.now() - from > 1000) opened.push(performance.now())
      pump()
    })
  }
}

// While nothing else goes on, the listener's own songs are saved whole, one by one, so they start at once
// even after a restart. Half of the hourly share stays free for browsing.
const stocked = new Set()
async function stock() {
  const idle = !working && !line.length && !player.loading && opened.length < HOURLY / 2
  const own = idle ? [...library.liked, ...library.history, ...library.playlists.flatMap((p) => p.tracks)].slice(0, 800) : []
  const track = own.find((t) => !t.id.startsWith('file:') && !stocked.has(named(t)))
  if (track) {
    const from = performance.now()
    stocked.add(named(track))
    await invoke('store', { track: $state.snapshot(track), aac, level: level() }).catch(() => {})
    if (performance.now() - from > 1000) opened.push(performance.now())
  }
  setTimeout(stock, track ? 500 : 5000)
}
if (desktop) setTimeout(stock, 8000)

export function setVolume(v) {
  library.volume = Math.min(1, Math.max(0, v))
  audio.volume = loudness(library.volume)
  save('volume')
}

export function playList(tracks, index = 0, context = '') {
  if (!tracks.length) return
  let queue = $state.snapshot(tracks)
  unshuffled = null
  if (player.shuffle) {
    unshuffled = queue
    const first = queue[index]
    queue = [first, ...mix(queue.filter((_, i) => i !== index))]
    index = 0
  }
  player.queue = queue
  player.context = context
  start(index)
}

export function shufflePlay(tracks, context) {
  player.shuffle = true
  playList(tracks, Math.floor(Math.random() * tracks.length), context)
}

function mix(a) {
  a = [...a]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export async function start(index, { fresh = false, at = 0 } = {}) {
  const id = ++run
  player.index = index
  const track = current()
  if (player.context !== track.album) Object.assign(track, releaseOf(track))
  Object.assign(player, { loading: true, playing: true, time: at, duration: track.duration, media: null, peaks: null, lyrics: null })
  beat = null
  line = [] // the chosen song has the road to itself
  wordsOf(track).then((found) => found.length && id === run && (player.lyrics ??= found))
  if (iphone) {
    wear(track)
    try {
      await native('start', { ...queueState(), generation:id })
    } catch (e) {
      if (id === run) { player.loading = player.playing = false; toast(String(e)) }
    }
    return
  }
  audio.pause()
  wear(track)
  announce(track)
  // While a new song is waited for, the one after it gets going too, a little later, so as not to be in its way.
  setTimeout(() => {
    const then = player.queue[index + 1]
    if (id === run && player.loading && then && !ready.has(named(then))) resolve(then, false, true).catch(() => {})
  }, 2500)
  try {
    const media = (!fresh && ready.get(named(track))) || (await resolve(track, fresh))
    if (id !== run) return
    player.media = media
    adopt(track, media)
    rehome(track)
    audio.src = streamUrl(media.key)
    audio.currentTime = at
    if (player.playing) { sounding(); await audio.play() }
    if (id !== run) return
    failures = 0
    remember(track)
    findLyrics(id, track, media)
    drawWave(id, media)
    prepareNext(id)
  } catch (e) {
    if (id !== run || e?.name === 'AbortError') return
    if (!fresh && e?.name) return start(index, { fresh: true, at }) // the address may have expired
    player.loading = player.playing = false
    toast(`${track.title} can't be played. ${typeof e === 'string' ? e : 'No recording could be opened.'}`)
    findLyrics(id, track, {})
    if (++failures < 3 && index + 1 < player.queue.length) setTimeout(() => id === run && next(), 1500)
  }
}

// Fill in what the catalogue knows about songs that came from a bare link.
function adopt(track, media) {
  const c = media.catalog
  const fields = {}
  if (!track.duration) fields.duration = media.duration
  if (c) for (const k of ['art', 'album', 'albumId', 'artistId', 'isrc']) if (!track[k] && c[k]) fields[k] = c[k]
  if (fields.albumId && track.album && c.album.toLowerCase() !== track.album.toLowerCase()) delete fields.albumId
  if (!Object.keys(fields).length) return
  Object.assign(track, fields)
  patchTrack(track.id, fields)
  wear(track)
  if (!iphone) announce(track)
}

// Every song is shown on the album it was officially released on, wherever it was found. From an album's own page it
// stays on that one.
async function rehome(track) {
  if (track.album && player.context === track.album) return stays($state.snapshot(track))
  const fields = await findRelease($state.snapshot(track))
  if (fields?.album && track.album !== fields.album) correct(track, fields)
}
function correct(track, fields) {
  patchTrack(track.id, fields)
  const queued = player.queue.filter((t) => t.id === track.id)
  for (const t of queued) Object.assign(t, fields)
  if (iphone && queued.length) syncQueue()
  if (current()?.id !== track.id) return
  wear(current())
  if (!iphone) announce(current())
}
/** The songs the listener keeps, once each. */
export const tidyUp = () => putRight([...library.history, ...library.liked, ...library.playlists.flatMap((p) => p.tracks)].map((t) => $state.snapshot(t)), correct)

const details = (track) => invoke('lookup', { track: $state.snapshot(track) }).catch(() => null)

/** Where a song's artist and album have their pages, for `go`: at their official address, or found by name. */
export const artistOf = (t) => ['artist', { ...(t.artistUrl ? { url: t.artistUrl } : { id: t.artistId ?? t.artist, by: t.artist }), seed: /[,&]| feat/.test(t.artist) ? null : { kind: 'artist', title: t.artist, art: '' } }]
export const albumOf = (t) => t.album ? ['album', { ...(t.albumUrl ? { url: t.albumUrl } : { id: t.albumId ?? `${t.album}|${t.artist}` }), seed: { kind: 'album', title: t.album, art: t.art, by: t.artist } }] : null

/** Opens the page of a song's artist or album. A song without an album is looked up first. */
export async function visit(kind, track) {
  if (kind === 'artist') return go(...artistOf(track))
  const from = nav.view
  const to = albumOf(track) ?? albumOf((await details(track)) ?? {})
  if (nav.view !== from) return
  to ? go(...to) : go('search', { q: `${track.title} ${track.artist}`, source: 'all' })
}

// The words are looked for the moment a song is chosen, and for the next one beforehand, so that they are there with
// the first note. Where nothing certain is found that way, the recording that plays (`media`) may know them.
const words = new Map()
function wordsOf(track, media) {
  if (!words.has(track.id)) {
    if (words.size > 40) words.delete(words.keys().next().value)
    words.set(track.id, {})
  }
  const own = words.get(track.id)
  const ask = (more) => invoke('lyrics', { track: $state.snapshot(track), videoId: null, captions: null, all: track.id in library.lyricSource, ...more }).catch(() => [])
  own.early ??= track.duration ? ask({ ahead: true }) : Promise.resolve([])
  if (!media) return own.early
  return own.full ??= own.early.then((found) => (found.length ? found : ask({ videoId: media.videoId ?? null, captions: media.captions ?? null })))
    .then((found) => { if (!found.length) words.delete(track.id); return found })
}
async function findLyrics(id, track, media) {
  const found = await wordsOf(track, media)
  if (id === run && current()?.id === track.id && player.lyrics !== found) player.lyrics = found
}
/** What every source has for the song, for who looks for other words. */
export async function allWords() {
  const [id, track, media] = [run, current(), player.media]
  const found = await invoke('lyrics', { track: $state.snapshot(track), videoId: media?.videoId ?? null, captions: media?.captions ?? null, all: true }).catch(() => [])
  if (id === run && found.length) player.lyrics = found
}

/** Where a song's moments fall in a video: video time = song time * speed + shift. Null when the two
 *  are different recordings. */
export async function lineUp(soundKey) {
  const id = run
  const pcm = async (key) => (await new OfflineAudioContext(1, 1, 8000).decodeAudioData(await (await fetch(streamUrl(key))).arrayBuffer())).getChannelData(0)
  while (!player.media && id === run) await new Promise((r) => setTimeout(r, 250))
  if (id !== run) return null
  const [song, video] = await Promise.all([pcm(player.media.key), pcm(soundKey)])
  return bestShift(hits(song), hits(video))
}

// Where sounds begin, 20 times a second. Hits survive different mastering far better than loudness does.
function hits(pcm) {
  const level = new Float32Array(Math.floor(pcm.length / 400))
  for (let i = 0; i < level.length; i++) {
    let sum = 0
    for (let j = 0; j < 400; j++) sum += pcm[i * 400 + j] ** 2
    level[i] = Math.log(1e-3 + Math.sqrt(sum / 400))
  }
  const rise = level.map((v, i) => Math.max(0, v - (level[i - 1] ?? v)))
  const mean = rise.reduce((a, b) => a + b, 0) / rise.length
  return rise.map((v) => v - mean)
}

// Slides the song along the video in 20-second pieces and keeps the position most pieces agree on, so
// an added intro or another ending does no harm. Film speeds differ by 0.1%, which adds up over a
// song, so each piece may sit a little off and a line through them gives the video's true speed.
export function bestShift(song, video) {
  const [PIECE, FIRST, SLACK] = [400, -40 * 20, 4]
  const spots = Math.max(0, Math.min(150 * 20, video.length - PIECE) - FIRST)
  const fits = []
  for (let from = 0; from + PIECE <= song.length; from += PIECE) {
    const row = new Float32Array(spots)
    let ss = 0
    for (let i = from; i < from + PIECE; i++) ss += song[i] ** 2
    for (let k = 0; k < spots; k++) {
      const shift = FIRST + k
      if (from + shift < 0 || from + shift + PIECE > video.length) continue
      let [sv, vv] = [0, 0]
      for (let i = from; i < from + PIECE; i++) { const v = video[i + shift]; sv += song[i] * v; vv += v * v }
      row[k] = sv / Math.sqrt(ss * vv || 1)
    }
    fits.push(row)
  }
  const local = (row, k) => {
    let at = k
    for (let j = Math.max(0, k - SLACK); j <= Math.min(spots - 1, k + SLACK); j++) if (row[j] > row[at]) at = j
    return at
  }
  let best = { fit: 0, k: 0 }
  for (let k = 0; k < spots; k++) {
    const fit = fits.reduce((n, row) => n + row[local(row, k)], 0) / fits.length
    if (fit > best.fit) best = { fit, k }
  }
  if (best.fit < 0.5) return null
  const points = fits.map((row, p) => { const k = local(row, best.k); return { x: (p + 0.5) * 20, y: (FIRST + k) / 20, w: Math.max(0, row[k]) ** 2 } }).filter((p) => p.w > 0.3)
  const sum = (f) => points.reduce((n, p) => n + f(p) * p.w, 0)
  const all = sum(() => 1)
  const [mx, my] = [sum((p) => p.x) / all, sum((p) => p.y) / all]
  const spread = sum((p) => (p.x - mx) ** 2)
  const slope = spread ? sum((p) => (p.x - mx) * (p.y - my)) / spread : 0
  return { shift: my - slope * mx, speed: 1 + slope }
}

// The seek bar is the song's real waveform, measured from the audio itself.
async function drawWave(id, media) {
  if (media.duration > 900) return
  try {
    const data = await (await fetch(streamUrl(media.key))).arrayBuffer()
    if (id !== run) return
    const pcm = (await new OfflineAudioContext(1, 1, 8000).decodeAudioData(data)).getChannelData(0)
    if (id !== run) return
    const count = 400
    const size = Math.floor(pcm.length / count)
    const peaks = Array.from({ length: count }, (_, i) => {
      let sum = 0
      for (let j = i * size; j < (i + 1) * size; j++) sum += pcm[j] * pcm[j]
      return Math.sqrt(sum / size)
    })
    const top = Math.max(...peaks) || 1
    player.peaks = peaks.map((p) => (p / top) ** 1.4)
    beat = detectBeats(pcm)
  } catch {
    // Without a waveform the seek bar stays a plain line.
  }
}

/** After a change of quality: the next song is looked for anew. */
export const renew = () => { if (player.media) prepareNext(run) }

async function prepareNext(id) {
  if (player.index + 1 >= player.queue.length && player.repeat === 'off' && library.autoplay) await extend(id)
  if (id !== run) return
  const upcoming = player.queue[player.index + 1]
  if (upcoming) rehome(upcoming)
  if (upcoming) wordsOf(upcoming)
  if (iphone) return syncQueue()
  if (upcoming) resolve(upcoming).then((media) => wordsOf(upcoming, media)).catch(() => {}).then(() => id === run && warm(player.queue.slice(player.index + 2, player.index + 3)))
}

async function extend(id) {
  const track = current()
  let seed = player.media?.videoId
  if (!seed && track.id.startsWith('yt:')) seed = track.id.slice(3)
  if (!seed) {
    const matches = await invoke('search_source', { source: 'ytmusic', query: track.artist + ' ' + track.title }).catch(() => [])
    seed = matches.find(t => t.id.startsWith('yt:'))?.id.slice(3)
    if (id !== run) return
  }
  let more = seed ? await invoke('radio', { videoId: seed }).catch(() => []) : []
  if (id !== run || current()?.id !== track.id) return
  if (!iphone && track.artist && !more.some(t => t.id !== 'yt:' + seed && t.id !== track.id)) {
    more = await invoke('artist_radio', { seed: { id: track.artistId ?? null, name: track.artist, known: idIn(track.artistUrl) || await idOf(await leadOf(track.artist)) || null } }).catch(() => [])
    if (id !== run) return
  }
  const known = new Set(player.queue.map((t) => `${t.title}|${t.artist}`.toLowerCase()))
  if (!library.autoplay || player.repeat !== 'off') return
  const ids = new Set(player.queue.map(t => t.id))
  ids.add('yt:' + seed)
  for (const t of more) {
    const key = (t.title + '|' + t.artist).toLowerCase()
    if (known.has(key) || ids.has(t.id)) continue
    known.add(key)
    ids.add(t.id)
    player.queue.push(t)
  }
  putRight(player.queue.slice(player.index + 1, player.index + 13).map((t) => $state.snapshot(t)), correct) // the panel shows these
}

export function toggle() {
  if (player.index < 0) return
  if (iphone) return native('toggle').catch(toast)
  if (player.loading) player.playing = !player.playing
  else if (!audio.src) start(player.index)
  else audio.paused ? audio.play() : audio.pause()
}

export function next(auto = false) {
  if (auto && player.repeat === 'one') return start(player.index)
  if (player.index + 1 < player.queue.length) start(player.index + 1)
  else if (player.repeat === 'all') start(0)
  else player.playing = false
}

export function previous() {
  if (audio.currentTime > 4 || player.index <= 0) seek(0)
  else start(player.index - 1)
}

let held = false // the listener moves the song by hand, so its own clock does not count
let wanted = null // where a skip on the iPhone leads; what the player says until it is there does not count either
/** Shows another moment of the song while a finger is on it. `seek` goes there, `release` forgets it. */
export function hold(t) { held = true; player.time = t }
export function release() { held = false; tick() }
export const playhead = () => (held ? player.time : audio.currentTime)
export const tick = () => { if (!held && !player.loading) player.time = audio.currentTime }

export function seek(t) {
  held = false
  if (!player.media) return
  player.time = t = Math.min(Math.max(0, t), player.duration || 0)
  if (!iphone) return void (audio.currentTime = t)
  wanted = { t, until: performance.now() + 8000 }
  nativeClock = { time: t, rate: 0, received: performance.now() }
  return native('seek', {time:t}).catch(toast)
}

export function toggleShuffle() {
  player.shuffle = !player.shuffle
  const now = current()
  if (!now) return
  if (player.shuffle) {
    unshuffled = $state.snapshot(player.queue)
    player.queue = [...player.queue.slice(0, player.index + 1), ...mix(player.queue.slice(player.index + 1))]
  } else if (unshuffled) {
    player.queue = unshuffled
    player.index = Math.max(0, unshuffled.findIndex((t) => t.id === now.id))
    unshuffled = null
  }
  syncQueue()
}

export function cycleRepeat() {
  player.repeat = { off: 'all', all: 'one', one: 'off' }[player.repeat]
  syncQueue()
}

export function playNext(track) {
  if (player.index < 0) return playList([track])
  player.queue.splice(player.index + 1, 0, $state.snapshot(track))
  if (iphone) syncQueue()
  else resolve(track).catch(() => {})
  toast(`${track.title} plays next`)
}

export function enqueue(track) {
  if (player.index < 0) return playList([track])
  player.queue.push($state.snapshot(track))
  syncQueue()
  toast(`${track.title} added to the queue`)
}

export function removeAt(i) {
  if (i === player.index) return
  player.queue.splice(i, 1)
  if (i < player.index) player.index--
  syncQueue()
}

// Plays a different upload of the current song from the same moment.
export function useVersion(page) {
  const track = current()
  track.pin = page
  patchTrack(track.id, { pin: page })
  start(player.index)
}

// Safari counts YouTube's files twice (see ios/Length.swift), so there the length the source states ends the song.
const doubled = () => player.media?.duration > 0 && audio.duration > player.media.duration * 1.8
audio.addEventListener('timeupdate', () => {
  tick()
  if (!doubled() || audio.currentTime < player.media.duration) return
  audio.pause()
  audio.currentTime = 0
  next(true)
})
audio.addEventListener('durationchange', () => Number.isFinite(audio.duration) && (player.duration = doubled() ? player.media.duration : audio.duration))
audio.addEventListener('play', () => { player.playing = true; sounding() })
audio.addEventListener('pause', () => !player.loading && !audio.ended && (player.playing = false))
audio.addEventListener('playing', () => (player.loading = false))
audio.addEventListener('waiting', () => (player.loading = true))
audio.addEventListener('ended', () => player.media && next(true))
audio.addEventListener('error', () => {
  // A failure mid-song usually means the address expired; ask for a new one and carry on.
  if (player.media && audio.currentTime > 0) start(player.index, { fresh: true, at: audio.currentTime })
})

function announce(t) {
  navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: t.album, artwork: t.art ? [{ src: smaller(sized(t.art, 640)) }] : [] })
}
function queueState() {
  return {queue:player.queue.map((t) => ({ ...t, art: official(t.art) })),index:player.index,repeat:player.repeat,generation:run}
}
function syncQueue() {
  if (iphone) return native('queue',queueState()).catch(toast)
}
/** iPhone: goes on with the song that played on while iOS ended the page, in the place it was in. */
export async function resume() {
  const { place, song } = await native('resume')
  if (!song) return
  const was = JSON.parse(place)
  Object.assign(player, { queue: song.queue, index: song.index, repeat: song.repeat, loading: true, ...was?.player })
  player.duration = current().duration
  run = song.generation
  wear(current())
  if (was) restore(was.nav)
  syncQueue() // the answer says how far the song is
}
/** What the app keeps for that moment, besides the song itself. */
export const place = () => JSON.stringify({ player: { context: player.context, shuffle: player.shuffle }, nav: places() })
let lastStart = -1
// The iPhone hears the song a moment before it sounds and says when each beat falls. One that comes late counts from now.
if (iphone) window.aftertoneBeat = (serial, hits) => {
  if (serial !== lastStart) return
  const now = audio.currentTime
  beat ??= []
  for (const [at, value] of hits) beat[Math.floor((at > now && at < now + 5 ? at : now) / BEAT_STEP)] = value
}
if (iphone) window.aftertoneState = s => {
  if (s.generation !== run || player.queue[s.index]?.id !== s.id) return
  if (wanted && (s.serial !== lastStart || Math.abs(s.time - wanted.t) < 1.5 || performance.now() > wanted.until)) wanted = null
  if (!wanted) nativeClock = { time: s.time, rate: s.playing && !s.loading && !s.error ? Number(s.rate) || 0 : 0, received: performance.now() }
  player.index = s.index
  player.playing = s.playing
  player.loading = s.loading
  if (!held && !wanted) player.time = s.time
  player.duration = s.duration || current().duration
  if (s.error) { toast(s.error); return }
  if (s.serial === lastStart) {
    // What it is made of is known a moment after it was found.
    if (s.sound && player.media) Object.assign(player.media, s.sound, { source: s.videoId ? '' : 'Your files' })
    return
  }
  lastStart = s.serial
  beat = null
  const t = current()
  wear(t)
  player.lyrics = null
  player.media = {key:t.id, videoId:s.videoId || (t.id.startsWith('yt:') ? t.id.slice(3) : null),duration:t.duration,source:s.videoId ? '' : 'Your files',...s.sound}
  remember(t)
  rehome(t)
  if (!t.album || !t.artistId) details(t).then((catalog) => adopt(t, { duration: t.duration, catalog }))
  findLyrics(run,t,player.media)
  prepareNext(run)
}
const ms = !iphone && navigator.mediaSession
if (ms) {
ms.setActionHandler('play', toggle)
ms.setActionHandler('pause', toggle)
ms.setActionHandler('nexttrack', () => next())
ms.setActionHandler('previoustrack', previous)
ms.setActionHandler('seekto', (e) => seek(e.seekTime))
}
