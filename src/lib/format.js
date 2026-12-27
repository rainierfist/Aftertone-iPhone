import { STREAM } from './api.svelte.js'

export const clock = (s) => {
  s = Math.max(0, Math.round(s || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return (h ? `${h}:${String(m).padStart(2, '0')}` : m) + ':' + String(s % 60).padStart(2, '0')
}

// Guests and edition notes are left off big titles.
export const headline = (t) => t.replace(/\s*[([](feat|ft|with|prod|official|remaster|deluxe|from )[^)\]]*[)\]]/gi, '').replace(/\s+(feat|ft)\. .*$/i, '').trim() || t

export const total = (tracks) => {
  const min = Math.round(tracks.reduce((n, t) => n + t.duration, 0) / 60)
  const songs = `${tracks.length} ${tracks.length === 1 ? 'song' : 'songs'}`
  return min ? `${songs}, ${min >= 60 ? `${Math.floor(min / 60)} hr ` : ''}${min % 60} min` : songs
}

// Artwork hosts serve many sizes from the same address.
export const sized = (url, px) =>
  (url || '').replace('http://stream.localhost/', STREAM).replace(/\/1000x1000(-|bb)/, `/${px}x${px}$1`).replace(/=w\d+-h\d+/, `=w${px}-h${px}`)

export const isLink = (s) => /^(https?:\/\/|spotify:|(www\.|open\.|music\.|m\.)?[a-z0-9-]+\.(com|be|link|net|org)\/)\S+$/i.test(s.trim())

// A list may hold a song twice. Each copy gets a name of its own that stays with it when others come and go.
export const named = (tracks) => {
  const seen = new Map()
  return tracks.map((t) => {
    const n = seen.get(t.id) ?? 0
    seen.set(t.id, n + 1)
    return { t, key: n ? `${t.id} ${n}` : t.id }
  })
}
