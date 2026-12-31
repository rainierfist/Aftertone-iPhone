import { busy, invoke } from './api.svelte.js'
import { idIn, leadOf, meet } from './spotify.js'

// Which album a song was officially released on, with that album's cover. Songs come from many places, some of which
// file one under a single or a collection. Each song played or kept is asked about once and then remembered.
const known = JSON.parse(localStorage.getItem('releases') ?? '{}') // by song id; empty when it may stay as it is
const asked = new Set() // got no answer; the next start tries again
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const bare = (t = '') => t.toLowerCase().replace(/\s*[([-].*$/, '').trim()
const without = (t) => t.replace(/\s*[([](feat|ft|with|prod)\b[^)\]]*[)\]]/i, '')

function keep(id, fields) {
  known[id] = fields
  const all = Object.keys(known)
  if (all.length > 4000) for (const old of all.slice(0, 400)) delete known[old]
  localStorage.setItem('releases', JSON.stringify(known))
}

/** A song from an album's own page belongs there. */
export function stays(track) {
  if (!known[track.id] && bare(track.album) !== bare(track.title)) keep(track.id, {})
}

/** What a song has to say about its album, `{}` when that is right already, or null while nobody knows. */
export const releaseOf = (track) => track.id.startsWith('file:') ? {} : known[track.id] ?? null
export async function findRelease(track) {
  const had = releaseOf(track)
  if (had || asked.has(track.id)) return had
  asked.add(track.id)
  const query = `${without(track.title)} ${track.artist.split(/,| & | feat/)[0]}`
  const rows = await invoke('official', { query, later: true }).catch(() => [])
  if (!rows.length) return null
  const now = await invoke('release', { track, rows }).catch(() => null)
  const fields = now && now.album !== track.album ? { album: now.album, albumId: now.albumId ?? null, albumUrl: now.albumUrl ?? null, art: now.art, artistUrl: now.artistUrl } : {}
  keep(track.id, fields)
  if (now?.artistUrl) leadOf(track.artist).then((name) => meet({ [name]: idIn(now.artistUrl) }))
  return fields
}

/** Goes through the listener's own songs, one by one while nothing else goes on. `change` is told what to put right. */
export async function putRight(songs, change) {
  let silent = 0
  for (const t of songs) {
    if (releaseOf(t) || asked.has(t.id)) continue
    do await wait(2500); while (busy.count || document.hidden)
    const fields = await findRelease(t)
    if (fields?.album) change(t, fields)
    silent = fields ? 0 : silent + 1
    if (silent > 2) return // offline, or on mobile data
  }
}
