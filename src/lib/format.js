import { STREAM } from './api.svelte.js'
import { official } from './covers.svelte.js'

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

// Artwork hosts serve many sizes from the same address, the catalogue's up to 1900 px and Spotify's in three.
export const ONLY = '#only' // ends an address that is good in this size alone
export const sized = (url, px) => url?.endsWith(ONLY) ? url :
  (official(url) || '').replace('http://stream.localhost/', STREAM).replace(/\/\d+x\d+(-|bb)/, (_, end) => { const n = end === '-' ? Math.min(px, 1900) : px; return `/${n}x${n}${end}` }).replace(/=w\d+-h\d+/, `=w${px}-h${px}`)
    .replace(/\/ab67616d0000(1e02|b273|82c1)/, `/ab67616d0000${px <= 300 ? '1e02' : px <= 640 ? 'b273' : '82c1'}`)
    .replace(/\/ab67616100005174|\/ab6761610000(e5eb|f178)/, `/ab676161${px <= 320 ? '00005174' : '0000e5eb'}`)

export const isLink = (s) => /^(https?:\/\/|spotify:|(www\.|open\.|music\.|m\.)?[a-z0-9-]+\.(com|be|link|net|org)\/)\S+$/i.test(s.trim())

/** Cards without repeats: two of one address would break the row that shows them. The first stays. */
export const once = (cards) => {
  const seen = new Set()
  return (cards ?? []).filter((c) => { const key = c.url ?? c.kind + c.id; return !seen.has(key) && seen.add(key) })
}

// A list may hold a song twice. Each copy gets a name of its own that stays with it when others come and go.
export const named = (tracks) => {
  const seen = new Map()
  return tracks.map((t) => {
    const n = seen.get(t.id) ?? 0
    seen.set(t.id, n + 1)
    return { t, key: n ? `${t.id} ${n}` : t.id }
  })
}
