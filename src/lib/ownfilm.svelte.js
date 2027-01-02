// The song's own video, made ready while the song plays, so that it already moves when someone wants to see it.
import { invoke, aac, desktop } from './api.svelte.js'
import { player, current, lineUp } from './player.svelte.js'
import { filmFor, filmOf, framesOf, unfilm } from './films.js'
import { iphone, native } from './iphone.js'
import { nav } from './nav.svelte.js'
import { library } from './library.svelte.js'

/** How large a video may be. */
export const FILMS = { best: 'Best', '1080p': '1080p', '720p': '720p', '480p': '480p' }
const size = (level) => parseInt(level) || 2160
/** Opens a video in the iPhone's own player. */
export const watch = (videoId) => native('watch', { videoId, wifi: size(library.film.wifi), cellular: size(library.film.cellular) })

// Where a song falls in a video stays the same, so it is measured once: by the recording that plays and the video.
const fits = JSON.parse(localStorage.getItem('fits') ?? '{}')
async function fit(video) {
  const media = player.media, name = `${media?.videoId ?? media?.key} ${video.videoId}`
  if (media?.videoId === video.videoId) return { shift: 0, speed: 1 }
  if (!media || !video.sound || name in fits) return fits[name] ?? null
  const found = await lineUp(video.sound).catch(() => undefined)
  if (found === undefined || player.media !== media) return null
  const all = Object.keys(fits)
  if (all.length > 400) delete fits[all[0]]
  fits[name] = found
  localStorage.setItem('fits', JSON.stringify(fits))
  return found
}

async function open(song) {
  if (iphone) return null // it opens videos in its own player
  const asked = !!filmOf(song.id), official = await filmFor(song), lively = official && (await framesOf(official)).length
  const got = await invoke('video', { track: song, aac, film: lively || asked ? official || null : null, size: size(library.film.pc) }).catch((e) => { unfilm(song); throw e })
  const [frames, match] = await Promise.all([framesOf(got.videoId), fit(got)])
  if (!asked && !frames.length) return null // a cover standing still is no film
  return { ...got, cut: frames[0]?.cut, match }
}
// Only the latest is held open.
let latest = null
/** The song's video with its `cut`, the bars it has, and, where it is the cut that plays, its `match`. Nothing when there is none. */
export function ownFilm(song) {
  const name = `${song.id} ${player.media?.key} ${library.film.pc}`
  if (latest?.name !== name) {
    const mine = latest = { name, film: open(song) }
    mine.film.catch(() => latest === mine && (latest = null))
  }
  return latest.film
}

// YouTube turns away guests who ask for too much, so only so many an hour are opened without being asked for.
const asked = []
function spare() {
  while (asked[0] < performance.now() - 3600e3) asked.shift()
  return asked.length < 40 && asked.push(performance.now())
}
const foreseen = new Set()
/** Looks up a film that will probably be wanted. */
export function foresee(film) {
  if (!desktop || !film || foreseen.has(film) || !spare()) return
  foreseen.add(film)
  invoke('film', { film }).catch(() => foreseen.delete(film))
}

let waiting
/** For as long as the song goes on: its video, and then that of the next one. */
export function rehearse() {
  clearTimeout(waiting)
  const song = !nav.asleep && $state.snapshot(current()), heard = player.media
  if (!song || (iphone && !heard)) return
  waiting = setTimeout(async () => {
    // While the sound of a song is still on its way, its video is looked up as well.
    const film = await filmFor(song)
    if (film) framesOf(film)
    if (!desktop) return
    foresee(film)
    if (!heard || (!foreseen.has(film) && !spare())) return
    await ownFilm(song).catch(() => {})
    const next = player.queue[player.index + 1]
    if (next && current()?.id === song.id) foresee(await filmFor($state.snapshot(next)))
  }, 700)
  return () => clearTimeout(waiting)
}
