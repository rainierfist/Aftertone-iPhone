// What Spotify shows everyone about an artist: followers, listeners, most played songs. Their id there is in a list of
// the 2500 most heard that comes with the app, or was named on the page of a similar artist. Anyone else is found
// through one of their songs, which takes some seconds the first time.
import { invoke } from './api.svelte.js'
import { isBlank, photoOf, coverOf } from './pictures.js'

const met = JSON.parse(localStorage.getItem('spotify-ids') ?? '{}')
const named = (name) => name.trim().toLowerCase()
export const idOf = async (name) => met[named(name)] ?? (await import('./spotify-ids.json')).default[named(name)] ?? ''

/** Ids that came with a search. A name in the list keeps the id it has there. */
export async function meet(people) {
  for (const [name, id] of Object.entries(people)) if (!(await idOf(name))) met[named(name)] = id
  localStorage.setItem('spotify-ids', JSON.stringify(met))
}

const asked = new Map()
export const seen = new Map() // answers by artist, so a page returned to has them at once
/** Resolves with null for artists who cannot be found there. */
export function onSpotify(name, tracks) {
  const key = named(name)
  if (!asked.has(key)) asked.set(key, ask(key, name, tracks).catch(() => (asked.delete(key), null)))
  return asked.get(key)
}

const around = new Map() // by the artist's id in the catalogue
export const listsOf = (id) => around.get(id) ?? []
/** Playlists around an artist: their radio, then what Spotify's page about them shows, or else what its search finds. */
export async function featuring({ id, name, art }, tracks) {
  if (around.has(id)) return around.get(id)
  const known = (await idOf(name)) || (await onSpotify(name, tracks))?.id || null
  let all = await invoke('featuring', { id, name, art, known })
  if (await isBlank(art, 500)) all[0].art = (await photoOf(name, art)) || (await coverOf(name))
  if (all.length < 2) all = [...all, ...await invoke('playlists', { query: name }).catch(() => [])]
  if (all.length > 1) around.set(id, all)
  return all
}
async function ask(key, name, tracks) {
  const got = await invoke('spotify_artist', { name, known: (await idOf(name)) || null, tracks })
  if (got) {
    for (const [other, id] of got.kin) met[named(other)] ??= id
    met[key] = got.id
    localStorage.setItem('spotify-ids', JSON.stringify(met))
  }
  seen.set(key, got)
  return got
}
