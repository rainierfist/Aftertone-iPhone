// An artist's music videos: the official list first, then what else there is of theirs. Each stands under the name of
// its song alone, and with a picture out of the film. The thumbnail people upload with a video is never shown: it has
// the channel's stamp or big words on it.
import { desktop, invoke, page, STREAM } from './api.svelte.js'
import { sized } from './format.js'
import { idIn } from './spotify.js'
import { iphone, native } from './iphone.js'

const MAKE = /\b(official|video|videoclip|clip|visuali[sz]er|visual|lyrics?|lirik|audio|hd|hq|4k|uhd|explicit|clean|censored|remaster(ed)?|mv|m\/v|chyron|clear channel|vertical|edited|vevo)\b|^\W*(from|by|music from)\b/i
const ASIDE = /\b(visuali[sz]er|lyrics?|lirik|audio|teaser|trailer|behind the scenes|making of|karaoke|snippet|interview|commentary|covers?|tutorial|lessons?|how to play|sheet music|synthesia|reaction|unofficial|fan[ -]?(made|video|edit))\b/i
const KEEP = /\b(live|remix|feat|ft)\b/i, STAGE = /\b(live|konser|concert|performances?|festival|tour)\b/i
const folded = (t) => t.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
const plain = (t) => folded(t).replace(/[^\p{L}\p{N}]+/gu, '')
const people = (names) => names.split(/\s*(?:,|&|\bx\b|\bfeat\.?|\bft\.?|\bwith\b)\s*/i).map(plain)

/** The name of the song in the title of its video: "Artist - Song (Official Video)" is "Song". */
export function songIn(title, artist = '') {
  let t = title.replace(/\s*[([{【][^)\]}】]*[)\]}】]/g, (part) => (MAKE.test(part) && !KEEP.test(part) ? '' : part))
  const cut = t.match(/^(.{1,90}?)\s+[-–—:|]\s+(.+)$/)
  const quoted = t.match(/^(.+?)\s*(?:\([^)]*\)\s*)?['‘“"「『](.+?)['’”"」』](?=\s|$)/) // BTS (방탄소년단) 'Butter' Official MV
  if (quoted && artist && people(quoted[1]).includes(plain(artist))) t = quoted[2]
  else if (cut && artist && people(cut[1]).includes(plain(artist))) t = cut[2]
  t = t.replace(/\s+[-–—|]\s+[^-–—|]*$/, (end) => (MAKE.test(end) && (!KEEP.test(end) || /vevo/i.test(end)) ? '' : end)).replace(/\s*\b(official )?(music )?(video|m\/?v)( clip)?$/i, '')
  t = t.replace(/\s+(?:ft|feat)\.?\s+([^()]+)$/i, ' (feat. $1)')
  return t.replace(/^["“‘'](.+)["”’']$/, '$1').trim() || title
}
// The same song, whatever guests or years its title adds.
const key = (title) => plain(title.replace(/\s*[([].*$/, '').replace(/\s+(feat|ft)\. .*$/i, '').replace(/\s+[-–—]\s+.*$/, '')) || plain(title)

// How good a picture from a film is: neither dark nor mostly flat, as a card with words on it is. Bars around the film,
// black or white, are measured, so that they can be left out.
const [W, H] = [64, 36]
const rest = (ms) => new Promise((r) => setTimeout(r, ms))
const pen = () => Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true })
function judge(picture) {
  const ctx = pen()
  ctx.drawImage(picture, 0, 0, W, H)
  const p = ctx.getImageData(0, 0, W, H).data, at = (x, y) => { const i = (y * W + x) * 4; return (p[i] * 3 + p[i + 1] * 6 + p[i + 2]) / 10 }
  // A bar is black or white all along; a channel's sign may stand in it.
  const plain = (n, of) => { let black = 0, white = 0; for (let k = 0; k < n; k++) { const v = of(k); black += v < 26; white += v > 238 } return Math.max(black, white) / n > 0.96 }
  const bar = (most, line) => { let n = 0; while (n < most && line(n)) n++; return n }
  let tall = Math.min(bar(H / 3, (d) => plain(W, (k) => at(k, d))), bar(H / 3, (d) => plain(W, (k) => at(k, H - 1 - d))))
  let wide = Math.min(bar(W / 3, (d) => plain(H, (k) => at(d, k))), bar(W / 3, (d) => plain(H, (k) => at(W - 1 - d, k))))
  if (tall >= H / 3 - 1 && wide >= W / 3 - 1) tall = wide = 0 // an empty picture
  let light = 0, lively = 0, n = 0
  for (let y = tall; y < H - tall - 1; y++) for (let x = wide; x < W - wide - 1; x++, n++) {
    light += at(x, y)
    if (Math.abs(at(x, y) - at(x + 1, y)) + Math.abs(at(x, y) - at(x, y + 1)) > 5) lively++
  }
  light /= n || 1
  const look = Array.from({ length: 160 }, (_, i) => at((i % 16) * 4 + 2, Math.floor(i / 16) * 3.6 + 1 | 0)) // to compare it with others
  // The line where a bar ends is half of each, so a little more goes.
  return { look, light, tall: tall && (tall + 0.8) / H, wide: wide && (wide + 0.8) / W, good: (lively / (n || 1)) * Math.min(1, light / 60) * (light > 215 ? 0.5 : 1) }
}
/** How much larger a picture of `w` × `h` must be drawn in a 16:9 frame, so that its bars fall outside. */
const zoomFor = ({ tall, wide }, w = 16, h = 9) => Math.max(16 / (w * (1 - 2 * wide)), 9 / (h * (1 - 2 * tall))) / Math.max(16 / w, 9 / h)
async function study(url) {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.src = url
  await Promise.race([img.decode(), rest(7000).then(() => { if (!img.complete) { img.src = ''; throw 'late' } })])
  const r = judge(img)
  return { good: r.good, light: r.light, look: r.look, tall: r.tall, wide: r.wide, zoom: zoomFor(r, img.naturalWidth, img.naturalHeight) }
}

/** Is there anything to see? Some films open black, and YouTube's pictures out of them can be black as well. */
const clear = (r) => r?.good > 0.03 && r.light > 14
const inside = (film, size, n) => `https://i.ytimg.com/vi/${film}/${size}${n}.jpg`
const large = (film, n) => ['maxres', 'sd', 'hq'].map((size) => inside(film, size, n))

const looked = new Map() // by video
/** The addresses of a video's picture, best first, and how much larger to draw it. `part` is where in the film it was
    taken. Every one is looked at before it is shown; `poor` says that there was only a cover or the artist. */
export function pictureOf(v) {
  if (!looked.has(v.id)) looked.set(v.id, choose(v).catch(() => (looked.delete(v.id), { urls: [v.spare].filter(Boolean), zoom: 1, poor: true })))
  return looked.get(v.id)
}
async function choose(v) {
  // The official list names some with neither a picture nor a film.
  if (!v.film && !v.still) v.film = await filmFor(songOf(v))
  const alone = async (url) => { const r = url && (await study(url).catch(() => null)); return clear(r) && { urls: [url], zoom: r.zoom } }
  const still = () => alone(v.still?.replace('/1280x720mv', devicePixelRatio > 1.4 ? '/960x540mv' : '/640x360mv')) // as large as a card
  const film = async () => {
    if (!v.film) return
    const all = await Promise.all([1, 2, 3].map((n) => study(inside(v.film, 'mq', n)).then((r) => ({ ...r, n }), () => ({ good: 0 }))))
    const r = all.reduce((a, b) => (b.good > a.good ? b : a))
    return clear(r) && { urls: large(v.film, r.n), zoom: r.zoom, part: r.n / 4 }
  }
  // Where the film itself will run, its picture is one out of it, so that it starts from there.
  for (const look of desktop && !v.clip ? [film, still] : [still, film]) { const found = await look(); if (found) return { ...found, urls: [...found.urls, v.spare].filter(Boolean) } }
  const cover = v.cover || sized((await invoke('lookup', { track: songOf(v) }).catch(() => null))?.art ?? '', 640)
  return { urls: [(await alone(cover)) && cover, v.spare].filter(Boolean), zoom: 1, poor: true }
}

/** The film's pictures worth showing large, the best one first. None when it is the cover standing still, as many are. */
export function framesOf(film) {
  if (!parts.has(film)) parts.set(film, partsOf(film))
  return parts.get(film)
}
const parts = new Map()
async function partsOf(film) {
  const all = (await Promise.all([1, 2, 3].map((n) => study(inside(film, 'mq', n)).then((r) => ({ ...r, n }), () => null)))).filter(Boolean)
  if (all.length && !all.some(clear)) return [{ zoom: 1, cut: { tall: 0, wide: 0 }, urls: [] }] // all black tells nothing about the film
  const apart = (a, b) => a.look.reduce((n, v, i) => n + Math.abs(v - b.look[i]), 0) / a.look.length
  if (all.length > 1 && all.slice(1).every((r) => apart(r, all[0]) < 7)) return []
  const real = all.filter((r) => r.good > 0.12).sort((a, b) => b.good - a.good)
  const cut = { tall: Math.min(...real.map((r) => r.tall)), wide: Math.min(...real.map((r) => r.wide)) } // what all of them have is a bar
  return real.map(({ n, zoom }) => ({ zoom, cut, urls: large(film, n) }))
}

// A video with a silent clip is shown by the clip's own first good frame, so it starts to move from just where it
// stood. The frame is kept, as a small picture, for the next time.
const frames = new Map(), SHELF = 'frames-3'
globalThis.caches?.delete('frames').catch(() => {}) // black ones were kept there
let busy = 0
/** Made small beside the page, which would stand still for a moment each time otherwise. */
async function glance(v) {
  const small = await createImageBitmap(v, { resizeWidth: W, resizeHeight: H }).catch(() => null)
  const r = judge(small ?? v)
  small?.close()
  return r
}
const line = []
/** Resolves with { url, at, zoom }, or null when the clip does not show itself in time. */
export const frameOf = (clip) => frame(clip, async () => ({ src: clip, at: [0, 0.6, 2, 4, 7, 11, 16, 22] }))
/** The same out of the whole film, for one that has no good picture anywhere. */
export const filmFrame = (v) => desktop && v.film ? frame(v.film, async () => {
  const { key, duration } = await invoke('preview', { film: v.film })
  return { src: STREAM + key, at: [0.25, 0.5, 0.75, 0.4, 0.6, 0.12].map((part) => part * duration) }
}) : Promise.resolve(null)
function frame(id, source) {
  if (!frames.has(id)) frames.set(id, take(id, source).catch(() => (frames.delete(id), null)))
  return frames.get(id)
}
async function take(id, source) {
  const shelf = await globalThis.caches?.open(SHELF).catch(() => null), name = `/frame/${encodeURIComponent(id)}`
  const had = await shelf?.match(name)
  if (had) return { url: URL.createObjectURL(await had.blob()), at: +had.headers.get('x-at'), zoom: +had.headers.get('x-zoom') }
  const { src, at } = await source()
  if (busy >= 3) await new Promise((r) => line.push(r))
  busy++
  const v = Object.assign(document.createElement('video'), { crossOrigin: 'anonymous', muted: true, playsInline: true, preload: 'auto' })
  const heard = (type) => new Promise((ok, no) => { v.addEventListener(type, ok, { once: true }); v.addEventListener('error', no, { once: true }); setTimeout(no, 6000) })
  try {
    const first = heard('loadedmetadata')
    v.src = src
    await first
    const see = async (t) => { const there = heard('seeked'); v.currentTime = t || 0.01; await there; let r = await glance(v); for (let n = 0; n < 3 && !clear(r); n++) { await rest(60); r = await glance(v) } return { t: v.currentTime, ...r } } // the graphics card may hand it over a little later
    let best = null
    for (const t of at) {
      if (t > v.duration - 2) break
      const r = await see(t)
      if (!best || (clear(r) && (!clear(best) || r.good > best.good * 1.6))) best = r
      if (best.good > 0.3) break
    }
    if (!clear(best)) return null
    // Night at the edge of one picture is no bar, so another one has to have it as well.
    let { tall, wide } = best
    if (tall || wide) { const r = await see(best.t + 3); [tall, wide] = [Math.min(tall, r.tall), Math.min(wide, r.wide)]; await see(best.t) }
    else if (v.currentTime !== best.t) await see(best.t)
    const [w, h] = [v.videoWidth, v.videoHeight], [iw, ih] = [w * (1 - 2 * wide), h * (1 - 2 * tall)]
    const cw = Math.min(iw, ih * 16 / 9), ch = cw * 9 / 16, wider = Math.min(Math.round(cw), devicePixelRatio > 2 ? 960 : 720)
    const sheet = Object.assign(document.createElement('canvas'), { width: wider, height: Math.round(wider * 9 / 16) })
    for (let n = 0; ; n++) {
      sheet.getContext('2d').drawImage(v, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, sheet.width, sheet.height)
      if (clear(await glance(sheet))) break
      if (n === 4) return null
      await rest(100)
    }
    const blob = await new Promise((r) => sheet.toBlob(r, 'image/jpeg', 0.88)), zoom = zoomFor({ tall, wide }, w, h)
    shelf?.put(name, new Response(blob, { headers: { 'x-at': best.t, 'x-zoom': zoom } })).then(() => trim(shelf)).catch(() => {})
    return { url: URL.createObjectURL(blob), at: best.t, zoom }
  } finally {
    v.removeAttribute('src')
    v.load()
    busy--
    line.shift()?.()
  }
}
async function trim(shelf) {
  const all = await shelf.keys()
  if (all.length > 600) await Promise.all(all.slice(0, 150).map((k) => shelf.delete(k)))
}
/** Clips are large, so mobile data is left to what is asked for. */
export const costly = async () => iphone && (await native('network').catch(() => ({ costly: true }))).costly

const shown = new Map() // by song, for the player, which shows the picture until the film runs
export const filmOf = (id) => shown.get(id)

/** Whether a video's title names this song. */
export const titled = (video, song) => key(songIn(video)) === key(song)
/** The bars a film has right now, as parts of its height and width; nothing when it is too dark to tell. */
export function edgesIn(film) {
  const { good, tall, wide } = judge(film)
  return good > 0.06 ? { tall, wide } : null
}
/** Films with the words written into the picture. */
export const WRITTEN = /\b(lyrics?|lirik|letras?|paroles|karaoke)\b/i

// Which film a song has is kept, so that it is looked for only once.
const filmed = new Map(Object.entries(JSON.parse(localStorage.getItem('filmed') ?? '{}')))
const nameOf = (track) => `${key(track.title)} ${track.artist}`
const note = () => localStorage.setItem('filmed', JSON.stringify(Object.fromEntries([...filmed].filter(([, v]) => v && typeof v === 'string').slice(-600))))
/** For one that cannot be shown any more. */
export const unfilm = (track) => { filmed.delete(nameOf(track)); note() }
/** The film made for a song, or nothing. */
export async function filmFor(track) {
  const has = filmOf(track.id)?.film
  if (has) return has
  const k = nameOf(track), singers = people(track.artist)
  if (!filmed.has(k)) filmed.set(k, invoke('search_source', { source: 'videos', query: `${track.artist} ${track.title} official video` }).then((found) => {
    const mine = found.filter((v) => !ASIDE.test(v.title) && !STAGE.test(v.title) && key(songIn(v.title, track.artist.split(/[,&]/)[0].trim())) === key(track.title)
      && singers.some((name) => plain(v.artist).includes(name) || plain(v.title).includes(name)))
    const own = mine.find((v) => singers.some((name) => plain(v.artist).includes(name))) // from their own channel, if it has one
    const film = (own ?? mine[0])?.id.slice(3) ?? ''
    filmed.set(k, film)
    if (film) note()
    return film
  }).catch(() => (filmed.delete(k), '')))
  return filmed.get(k)
}

const known = new Map() // by artist
export const filmsOf = (a) => known.get(a.url ?? a.name)
/** `others` are the videos found elsewhere, asked for by the page already; `sung` are songs known to be theirs. */
export async function films(a, others, sung = []) {
  const id = idIn(a.url), me = plain(a.name), out = new Map()
  const [list, clips, more] = await Promise.all([
    id ? Promise.race([invoke('official_videos', { id }).catch(() => []), new Promise((r) => setTimeout(r, 8000, []))]) : [], // other questions may be ahead of it
    page('clips', { name: a.name }).catch(() => []),
    others.catch(() => []),
  ])
  const add = (v, title) => { const k = key(title); if (!out.has(k)) out.set(k, { clip: '', film: '', explicit: false, spare: a.art, aside: ASIDE.test(v.title), ...v, title }) ; return out.get(k) }
  for (const v of list) if (v.id) add({ id: `sp:${v.id}`, title: v.title, artist: v.by.map((x) => x[0]).join(', '), people: v.by, still: /ab6742d3/.test(v.art) ? v.art : '', cover: v.art }, songIn(v.title))
  for (const v of more) {
    const title = songIn(v.title, a.name) // one with their name in it tells about them, and is no song
    const mine = add({ id: v.id, title: v.title, artist: a.name, people: [[a.name, id]], still: '', aside: ASIDE.test(v.title) || STAGE.test(v.title) || plain(title).includes(me) }, title)
    mine.film ||= v.id.slice(3)
  }
  // Several artists can go by one name. Theirs is the one whose videos are on the list already.
  const named = clips.filter((c) => c.clip && people(c.artist).includes(me)), theirs = (t) => out.has(t) || sung.some((s) => key(s) === t), sure = new Set(named.filter((c) => theirs(key(songIn(c.title, a.name)))).map((c) => c.by))
  for (const c of named.filter((c) => sure.has(c.by)).sort((a, b) => WRITTEN.test(a.title) - WRITTEN.test(b.title))) { // one without words in it is the video itself
    const title = songIn(c.title, a.name), had = out.get(key(title))
    if (had?.clip) continue
    // Another cut of the film, such as one of a concert, is not the picture of this one.
    if (had ? /\blive\b/i.test(c.title) === /\blive\b/i.test(had.title) : !ASIDE.test(c.title)) {
      const v = had ?? add({ id: `csv:${title}|${c.artist}`, title: c.title, artist: c.artist, people: [[c.artist, people(c.artist).length === 1 ? id : '']], still: '' }, title)
      Object.assign(v, { clip: c.clip, written: WRITTEN.test(c.title), still: v.still || c.art, explicit: v.explicit || c.explicit })
    }
  }
  const all = [...out.values()], real = all.filter((v) => !v.aside)
  const found = (real.length > 3 ? real : all).slice(0, 30)
  for (const v of found) shown.set(v.id, v)
  if (found.length) known.set(a.url ?? a.name, found)
  return found
}
/** As a song to play. Its cover is the album's, so none is named here; the player looks it up. */
export const songOf = (v) => ({ id: v.id, title: v.title, artist: v.artist, explicit: v.explicit, album: '', albumId: null, duration: 0, art: '' })
