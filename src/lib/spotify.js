// The pages of artists, albums and radios as they are officially: from Spotify, which shows them to everyone. An artist
// or album named by its address there opens at once. One known by name only is looked up first. The catalogue the
// songs are found in stands in when there is no answer.
import { busy, invoke, page } from './api.svelte.js'
import { isBlank, photoOf, coverOf } from './pictures.js'

// Artists' ids by name: a list of the 2500 most heard comes with the app, others were met on the way.
const met = JSON.parse(localStorage.getItem('spotify-ids') ?? '{}')
const named = (name) => name.trim().toLowerCase()
export const idOf = async (name) => met[named(name)] ?? (await import('./spotify-ids.json')).default[named(name)] ?? ''
export async function meet(people) {
  for (const [name, id] of Object.entries(people)) if (id && !(await idOf(name))) met[named(name)] = id
  localStorage.setItem('spotify-ids', JSON.stringify(met))
}

/** The id in an address there, of an artist unless `kind` says otherwise. */
export const idIn = (url, kind = 'artist') => url?.match(new RegExp(`open\\.spotify\\.com/${kind}/(\\w{22})`))?.[1] ?? ''

/** The first of the artists a song names. Some names have a comma or an "&" of their own. */
export async function leadOf(artist) {
  const parts = artist.split(/(, | & | feat\.? )/)
  for (let n = parts.length; n > 1; n -= 2) {
    const name = parts.slice(0, n).join('')
    if (await idOf(name)) return name
  }
  return parts[0]
}

const asked = new Map()
// What a search finds at a glance: artists, albums and the first songs. Asked once, and ahead of time for a `guess`.
// It gives way to whatever else is asked, and may come back empty for that.
const glances = new Map()
export function overview(query, guess = false) {
  const key = query.toLowerCase().split(/\s+/).join(' '), had = glances.get(key)
  if (had && (guess || !had.guess || had.done)) return had.all // a guess still under way has others before it, so it is asked again in earnest
  const one = { guess, all: invoke('official_cards', { query, yields: true, later: guess }) }
  const drop = () => glances.get(key) === one && glances.delete(key)
  one.all.then((all) => { one.done = true; all.length || drop() }, drop)
  if (glances.size > 30) glances.delete(glances.keys().next().value)
  glances.set(key, one)
  return one.all
}

// Ways to go on with what is being typed, by the words so far in small letters.
const ways = new Map()
export function suggest(words) {
  if (!ways.has(words)) {
    if (ways.size > 200) ways.delete(ways.keys().next().value)
    ways.set(words, invoke('suggest', { query: words }).catch(() => (ways.delete(words), [])))
  }
  return ways.get(words)
}

/** The id of an artist by name: known already, named by the search there, or found through one of their songs. */
export function whoIs(name, tracks = []) {
  const key = named(name)
  if (!asked.has(key)) asked.set(key, find(name, tracks).catch(() => '').then((id) => { id ? meet({ [name]: id }) : asked.delete(key); return id }))
  return asked.get(key)
}
async function find(name, tracks) {
  const known = await idOf(name)
  if (known) return known
  const people = (await invoke('official_cards', { query: name })).filter((c) => c.kind === 'artist')
  const letters = (t) => named(t).replace(/[^\p{L}\p{N}]/gu, '') // ".Feast" is also written "Feast"
  const same = people.find((c) => named(c.title) === named(name)) ?? people.find((c) => letters(c.title) && letters(c.title) === letters(name))
  return same?.id ?? (tracks.length ? await invoke('spotify_who', { name, tracks }) : '')
}

const bare = (t) => named(t).replace(/\s*[([].*$/, '')
/** The address of an album known by its title and artist. */
async function albumAt(title, by) {
  if (!title || !by) return ''
  const lead = named(await leadOf(by))
  const cards = await invoke('official_cards', { query: `${bare(title)} ${lead}` }).catch(() => [])
  const albums = cards.filter((c) => c.kind === 'album'), theirs = albums.filter((c) => named(c.by).includes(lead))
  const same = (c) => named(c.title) === named(title)
  // One of several artists together goes by other names than the song.
  const hit = theirs.find(same) ?? theirs.find((c) => bare(c.title) === bare(title)) ?? (albums.filter(same).length === 1 ? albums.find(same) : null)
  return hit ? `https://open.spotify.com/album/${hit.id}` : ''
}

const LOAD = {
  async artist({ url, id, by, seed }) {
    let old
    const known = Number.isInteger(id)
    const name = by ? await leadOf(by) : seed?.title ?? (known ? (old = await page('artist', { id })).name : '')
    const there = idIn(url) || await whoIs(name)
    if (there) try { return await page('spotify_page', { id: there }) } catch {}
    if (!known) id = (await invoke('search', { query: name })).artists?.find((a) => named(a.title) === named(name))?.id
    if (!id) throw `${name || 'This artist'} could not be found.`
    old ??= await page('artist', { id })
    const late = there || !old.tracks.length ? '' : await whoIs(name, old.tracks)
    return late ? page('spotify_page', { id: late }).catch(() => old) : old
  },
  async album({ url, id, seed }) {
    if (idIn(url, 'album')) try { return await page('open_link', { url }) } catch (e) { if (!Number.isInteger(id)) throw e }
    let old
    if (Number.isInteger(id) && !seed?.by && seed?.kind !== 'album') old = await page('album', { id })
    const at = await albumAt(old?.title ?? seed?.title, old?.subtitle ?? seed?.by ?? seed?.subtitle)
    if (at) try { return await page('open_link', { url: at }) } catch {}
    if (id && !String(id).includes('|')) return old ?? page('album', { id })
    if (url) return page('open_link', { url })
    throw `${seed?.title ?? 'This album'} could not be found.`
  },
  async mix({ url, id, seed }) {
    const known = idIn(url) || await whoIs(seed?.title?.replace(/ radio$/, '') ?? '')
    return page('mix', { id: id ?? null, known: known || null })
  },
  playlist: ({ id }) => page('playlist', { id }),
  link: ({ url }) => page('open_link', { url }),
}

const had = new Map() // pages opened before, so going back to one shows it whole at once
const keyOf = ({ name, url, id, by }) => [name, url, id, by].join('|')
export const opened = (view) => had.get(keyOf(view))
/** Whether there is anything to load for this page. */
export const loads = (view) => view.name in LOAD
/** What the page of an artist, album, radio, playlist or link shows. `view` says which, as for `go`. */
export async function load(view) {
  const seen = opened(view), key = keyOf(view)
  if (seen && (seen.url || !['artist', 'album'].includes(view.name))) return seen // a stand-in is asked for again
  if (!coming.has(key)) coming.set(key, LOAD[view.name](view).then((got) => {
    if (had.size > 60) had.delete(had.keys().next().value)
    had.set(key, got)
    return got
  }).finally(() => coming.delete(key)))
  return coming.get(key)
}
const coming = new Map() // pages on their way

let early = 0
/** Fetches a page that will probably be opened, so that it is there at once. */
export async function ahead(view) {
  if (!view || !loads(view) || opened(view) || coming.has(keyOf(view)) || early > 2) return
  early++
  busy.ahead++
  await load(view).catch(() => {})
  early--
  busy.ahead--
}
/** For a button that leads to a page: a mouse that stays on it is about to press it. `view` gives the page. */
export const soon = (view) => (node) => {
  let rest
  const on = (e) => { if (e.pointerType === 'mouse' && !e.buttons) rest = setTimeout(() => ahead(view()), 90) }, off = () => clearTimeout(rest)
  node.addEventListener('pointerenter', on)
  node.addEventListener('pointerleave', off)
  return () => { off(); node.removeEventListener('pointerenter', on); node.removeEventListener('pointerleave', off) }
}
/** What `go` was told, as the view it makes. */
export const toView = (to) => to && { name: to[0], ...to[1] }
/** Where a card leads, for `go` and `load`. */
export const viewOf = (c) => ({ name: c.kind, ...(c.url ? { url: c.url } : { id: c.id }), seed: c })

const around = new Map() // by the artist's address
export const listsOf = (url) => around.get(url) ?? []
/** Playlists around an artist: their radio, then those on their page, or else what a search finds. */
export async function featuring({ url, name }) {
  if (around.has(url)) return around.get(url)
  const a = await load({ name: 'artist', url })
  let art = a.art
  if (!art || (await isBlank(art, 500))) art = (await photoOf(name, art)) || (await coverOf(name))
  let lists = a.lists?.length ? await invoke('spotify_lists', { found: a.lists }).catch(() => []) : []
  if (!lists.length) lists = await invoke('playlists', { query: name }).catch(() => [])
  const all = [{ kind: 'mix', url, title: `${name} radio`, subtitle: 'Radio', art }, ...lists]
  if (lists.length) around.set(url, all)
  return all
}

const whole = new Map() // by id
/** All an artist has beyond their page: more songs, and every release. `tell` hears of each part as it comes. */
export async function beyond(a, tell) {
  const id = idIn(a.url)
  if (!id) return
  const got = whole.get(id) ?? {}
  whole.set(id, got)
  if (!got.tracks) {
    const rows = (await invoke('official', { query: a.name, later: true }).catch(() => [])).filter((r) => r.by.some((x) => x[1] === id))
    if (rows.length) {
      const { tracks } = await invoke('settle', { query: a.name, rows, tracks: a.tracks })
      const now = new Map(tracks.map((t) => [t.id, t]))
      const mine = a.tracks.map((t) => (t.album ? t : now.get(t.id) ?? t)), ids = new Set(mine.map((t) => t.id))
      got.tracks = [...mine, ...tracks.filter((t) => !ids.has(t.id))]
    }
    const plain = (got.tracks ?? a.tracks).filter((t) => !t.art && t.id.startsWith('sp:'))
    if (plain.length) {
      const cards = await invoke('spotify_cards', { found: plain.map((t) => ({ kind: 'track', id: t.id.slice(3), title: t.title })) }).catch(() => [])
      const art = new Map(cards.map((c) => [`sp:${c.url.slice(-22)}`, c.art]))
      if (cards.length) got.tracks = (got.tracks ?? a.tracks).map((t) => (t.art ? t : { ...t, art: art.get(t.id) ?? '' }))
    }
  }
  if (got.tracks) tell({ tracks: got.tracks })
  if (!got.albums) {
    const there = new Set(a.albums.map((c) => idIn(c.url, 'album')))
    const all = await invoke('official_releases', { id }).catch(() => [])
    const more = all.filter((c) => !there.has(c.id)).map((c) => ({ ...c, by: a.name }))
    if (all.length) got.albums = [...a.albums, ...more.length ? await invoke('spotify_cards', { found: more }) : []]
  }
  if (got.albums) tell({ albums: got.albums })
}
