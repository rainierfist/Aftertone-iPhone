import { invoke } from './api.svelte.js'
import { sized } from './format.js'

// Hand-picked photos for artists whose official ones are a close-up, a collage or blank. The first is the default.
const PICKED = { 'the weeknd': 3, 'frank ocean': 3, 'tyler, the creator': 3, 'kanye west': 3, niki: 3 }

export function picked(name = '') {
  const key = name.toLowerCase()
  if (key === 'drake') return ['/artists/drake.jpg']
  return Array.from({ length: PICKED[key] ?? 0 }, (_, i) => `/artists/${key.replace(/[^a-z]+/g, '-')}-${i}.webp`)
}

// Artists without a photo get a pale grey figure, under a different address each time, so it is told by its
// looks: light grey and almost entirely flat. Real photos on white paper reach 0.6 at most, the figure 0.84.
// One size of a picture can be blank while another is fine, so ask for the size that will be shown.
const blanks = new Map()
export function isBlank(url, px) {
  if (!url || url.includes('/artist//')) return Promise.resolve(true)
  if (!url.includes('dzcdn.net')) return Promise.resolve(false)
  const shown = sized(url, px)
  if (!blanks.has(shown)) blanks.set(shown, look(shown).catch(() => false))
  return blanks.get(shown)
}

async function look(url) {
  const [img, N] = [new Image(), 40]
  img.crossOrigin = 'anonymous'
  img.src = url
  await img.decode()
  const page = new OffscreenCanvas(N, N).getContext('2d')
  page.drawImage(img, 0, 0, N, N)
  const p = page.getImageData(0, 0, N, N).data
  const apart = (a, b) => Math.max(...[0, 1, 2].map((c) => Math.abs(p[a + c] - p[b + c])))
  let [flat, light] = [0, 0]
  for (let y = 0; y < N - 1; y++) {
    for (let x = 0; x < N - 1; x++) {
      const i = (y * N + x) * 4
      if (apart(i, i + 4) < 4 && apart(i, i + N * 4) < 4) flat++
      if (Math.min(p[i], p[i + 1], p[i + 2]) > 212 && Math.max(p[i], p[i + 1], p[i + 2]) < 242) light++
    }
  }
  const all = (N - 1) ** 2
  return flat / all > 0.75 && light / all > 0.6
}

// Photos found elsewhere for artists whose own picture is blank, kept for the next start.
const found = JSON.parse(localStorage.getItem('portraits') ?? '{}')
const asked = new Map()
export function photoOf(name, own) {
  if (found[name]) return Promise.resolve(found[name])
  if (!asked.has(name)) asked.set(name, search(name, own))
  return asked.get(name)
}

// Apple's photos are square and made for circles. Next comes the artist's own picture from Deezer's second
// address, which often still has it when the first one went blank, then YouTube Music's wide banner.
async function search(name, own = '') {
  if (!own) own = await invoke('portrait', { id: null, name }).catch(() => '')
  if (own && !(await isBlank(own, 500))) return keep(name, own)
  const others = await invoke('more_photos', { name }).catch(() => [])
  const twin = own.replace('//cdn-images.', '//e-cdns-images.')
  const url = others.find((u) => u.includes('mzstatic.com')) ?? ((await isBlank(twin, 1000)) ? others[0] : twin) ?? ''
  return url ? keep(name, url) : (asked.delete(name), '') // none is worth another try later
}

function keep(name, url) {
  found[name] = url
  localStorage.setItem('portraits', JSON.stringify(found))
  return url
}

// Nobody has a photo of some artists. In their circle stands the cover of one of their songs.
const covers = new Map()
export function coverOf(name) {
  if (!covers.has(name)) covers.set(name, invoke('cover_by', { name }).catch(() => (covers.delete(name), '')))
  return covers.get(name)
}
