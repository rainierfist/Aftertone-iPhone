// What Spotify shows everyone about an artist: followers, listeners, most played songs. Their id there is in a list of
// the 2500 most heard that comes with the app, or was named on the page of a similar artist. Anyone else is found
// through one of their songs, which takes some seconds the first time.
import { invoke } from './api.svelte.js'

const met = JSON.parse(localStorage.getItem('spotify-ids') ?? '{}')
const named = (name) => name.trim().toLowerCase()
export const idOf = async (name) => met[named(name)] ?? (await import('./spotify-ids.json')).default[named(name)] ?? ''

const asked = new Map()
export const seen = new Map() // answers by artist, so a page returned to has them at once
/** Resolves with null for artists who cannot be found there. */
export function onSpotify(name, tracks) {
  const key = named(name)
  if (!asked.has(key)) asked.set(key, ask(key, name, tracks).catch(() => (asked.delete(key), null)))
  return asked.get(key)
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
