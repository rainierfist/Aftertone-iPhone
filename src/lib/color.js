import { sized } from './format.js'
import { turning } from './motion.js'

// Every heading has its own ink, found in the artwork it belongs to, and the whole room follows the
// heading on screen. Neighbouring pages never share a colour.

function toOklch(r, g, b) {
  const [R, G, B] = [r, g, b].map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  const l = Math.cbrt(0.4122 * R + 0.5363 * G + 0.0515 * B)
  const m = Math.cbrt(0.2119 * R + 0.6807 * G + 0.1074 * B)
  const s = Math.cbrt(0.0883 * R + 0.2817 * G + 0.63 * B)
  const a = 1.978 * l - 2.4286 * m + 0.4506 * s
  const bb = 0.0259 * l + 0.7828 * m - 0.8087 * s
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, Math.hypot(a, bb), ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360]
}

async function read(url) {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.src = url
  await img.decode()
  const c = Object.assign(document.createElement('canvas'), { width: 40, height: 40 })
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(img, 0, 0, 40, 40)
  const px = g.getImageData(0, 0, 40, 40).data
  const bins = Array.from({ length: 24 }, () => ({ w: 0, x: 0, y: 0, c: 0 }))
  for (let i = 0; i < px.length; i += 4) {
    const [l, ch, h] = toOklch(px[i], px[i + 1], px[i + 2])
    if (l < 0.15 || l > 0.97 || ch < 0.03) continue
    const b = bins[Math.floor(h / 15) % 24]
    b.w += ch
    b.c += ch * ch
    b.x += Math.cos((h * Math.PI) / 180) * ch
    b.y += Math.sin((h * Math.PI) / 180) * ch
  }
  // Vivid colours first. Faces and wood would turn everything orange, so soft warm tones count for little.
  const all = bins.reduce((n, b) => n + b.w, 0)
  return bins.filter((b) => b.w > 3 && b.w > all * 0.05)
    .map((b) => {
      const h = ((Math.atan2(b.y, b.x) * 180) / Math.PI + 360) % 360
      const c = b.c / b.w
      return { h, score: b.w * c * (h > 28 && h < 88 && c < 0.15 ? 0.15 : 1) }
    })
    .sort((x, y) => y.score - x.score)
    .map((b) => b.h)
}

const INKS = [27, 128, 262, 352, 205, 300, 95, 160] // red, lime, cobalt, pink, cyan, violet, yellow, green
const apart = (a, b) => Math.abs(((a - b + 540) % 360) - 180)
const chosen = new Map() // by heading, so a page keeps its colour unless the one before it looks the same
const recent = [] // the last two colours
let shown = '' // the heading on screen

async function choose({ key, art, hue }) {
  if (hue !== undefined) return hue
  const old = chosen.get(key)
  if (old !== undefined) return old
  const found = art ? await read(sized(art, 250)).catch(() => []) : [] // some hosts do not allow reading pixels
  const start = [...key].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7)
  const spare = INKS.map((_, i) => INKS[(start + i) % INKS.length])
  const fresh = (h) => recent.every((r) => apart(r, h) > 42)
  const h = [...found, ...spare].find(fresh) ?? found[0] ?? spare[0]
  if (art) chosen.set(key, h)
  return h
}

export const tint = { h: 27, c: 0.1 }
const claims = [] // looks of the pages on screen, the topmost last
let base = null, queued = false, run = 0

async function apply() {
  queued = false
  const look = claims.at(-1) ?? base
  const id = ++run
  if (!look) return
  const h = await choose(look)
  // Colouring everything anew takes longer than a frame. A page about to move in is coloured before it does; a colour
  // found while it moves waits until it stands.
  if (id === run && turning.done) await turning.done
  if (id !== run) return
  shown = look.key ?? ''
  if (h === tint.h && recent.length) return
  recent.push(h)
  if (recent.length > 2) recent.shift()
  tint.h = h
  const root = document.documentElement.style
  const frame = turning.ready ? [...document.querySelectorAll('.frame')].map((part) => [part, getComputedStyle(part)]).map(([part, s]) => [part, s.getPropertyValue('--h'), s.getPropertyValue('--c')]) : []
  if (turning.ready) root.transition = 'none'
  // Unwrap around the currently visible hue, including interrupted transitions.
  const visible = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--h')) || 0
  root.setProperty('--h', (h + 360 * Math.round((visible-h)/360)).toFixed(1))
  root.setProperty('--c', tint.c)
  // The bars around the page are few, so they fade from one colour to the next all the same.
  const [h1, c1] = [root.getPropertyValue('--h'), root.getPropertyValue('--c')]
  for (const [part, h0, c0] of frame) part.animate({ '--h': [h0, h1], '--c': [c0, c1] }, { duration: 700, easing: 'ease' })
  root.setProperty('--bright', (0.75 + 0.09 * Math.exp(-(((h - 118) / 48) ** 2))).toFixed(3)) // yellow and lime need more light
  if (turning.ready) { getComputedStyle(document.documentElement).getPropertyValue('--h'); root.transition = '' }
  dispatchEvent(new Event('worn'))
}
const soon = () => { if (!queued) { queued = true; queueMicrotask(apply) } }

export const songLook = (t) => ({ key: `song ${t.title} ${t.artist}`, art: t.art })
/** The colour when no page asks for one: that of the current song. */
export function wear(track) { base = songLook(track); soon() }
/** Colours the app by `look` { key, art } or { hue } until the returned function is called. */
export function claim(look) {
  claims.push(look)
  soon()
  return () => { claims.splice(claims.indexOf(look), 1); soon() }
}

// Three bright paints from the current tint, as [r, g, b] from 0 to 1.
let mixed = '', list = []
const dot = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
export function paints() {
  const now = `${tint.c} ${tint.h}`
  if (now !== mixed) {
    mixed = now
    list = [[0.7, -70, 0.14], [0.76, 0, 0.15], [0.68, 75, 0.16]].map(([l, turn, least]) => {
      dot.fillStyle = `oklch(${l} ${Math.max(tint.c, least)} ${tint.h + turn})`
      dot.fillRect(0, 0, 1, 1)
      return [...dot.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255)
    })
  }
  return list
}
