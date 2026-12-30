// Finds the head in a photo, so pages can place it where nothing covers it. Runs on this device.
import { sized } from './format.js'
import { iphone, native } from './iphone.js'
import { desktop } from './api.svelte.js'

const KEY = 'heads'
const known = JSON.parse(localStorage.getItem(KEY) ?? '{}') // by photo; null means nobody was found
// Looking for faces takes from a moment to seconds, so it never happens on the page's own thread: the iPhone app does
// it, elsewhere a worker. Resolves with every face's box and how far hair reaches above one, in box heights.
let finder, count = 0
const waiting = new Map()
function look(sheet) {
  if (iphone) return native('faces', { data: sheet.toDataURL('image/jpeg', 0.9).split(',')[1] })
  if (!finder) {
    finder = new Worker(new URL('./faces.worker.js', import.meta.url), { type: 'module' })
    const answer = ({ id, error, ...found }) => { waiting.get(id)[error ? 1 : 0](error ?? found); waiting.delete(id) }
    finder.onmessage = (e) => answer(e.data)
    finder.onerror = () => { for (const id of waiting.keys()) answer({ id, error: 'No face finder' }) }
  }
  return new Promise((...settle) => {
    waiting.set(++count, settle)
    finder.postMessage({ id: count, photo: sheet.getContext('2d').getImageData(0, 0, sheet.width, sheet.height) })
  })
}

// The first look takes seconds, later ones a moment, so an empty sheet goes ahead while nobody waits.
if (desktop) setTimeout(() => look(Object.assign(document.createElement('canvas'), { width: 500, height: 500 })).catch(() => {}), 5000)

/** The head as fractions of the photo: { x, y } its middle, { w, h } its size, hair and hat included. */
export async function findHead(url) {
  if (url in known) return known[url]
  let head = null
  try {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = sized(url, 500)
    await img.decode()
    head = await headIn(img)
  } catch { return null } // offline or unreadable: try again next time
  known[url] = head
  localStorage.setItem(KEY, JSON.stringify(known))
  return head
}

/** The same for a picture already loaded, or a canvas. */
export async function headIn(img) {
  // Faces that touch the edge are missed, so the photo gets a margin.
  const W = img.naturalWidth ?? img.width, H = img.naturalHeight ?? img.height, edge = Math.round(W * 0.15)
  const sheet = Object.assign(document.createElement('canvas'), { width: W + edge * 2, height: H + edge * 2 })
  sheet.getContext('2d', { willReadFrequently: true }).drawImage(img, edge, edge)
  const { hair, faces } = await look(sheet)
  // The biggest face leads; in a group, faces nearly as big share the frame.
  const area = (f) => f.width * f.height
  const most = Math.max(...faces.map(area))
  const main = faces.filter((f) => area(f) > most * 0.45).map((b) => ({ x: b.x - edge, y: b.y - edge, width: b.width, height: b.height }))
  if (main.length) {
    const l = Math.max(0, Math.min(...main.map((b) => b.x - b.width * 0.2))), r = Math.min(W, Math.max(...main.map((b) => b.x + b.width * 1.2)))
    const t = Math.max(0, Math.min(...main.map((b) => b.y - b.height * hair))), b = Math.min(H, Math.max(...main.map((b) => b.y + b.height * 1.05)))
    return { x: (l + r) / 2 / W, y: (t + b) / 2 / H, w: (r - l) / W, h: (b - t) / H }
  }
  return null
}
