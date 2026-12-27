// Finds the head in a photo, so pages can place it where nothing covers it. Runs on this device.
import { sized } from './format.js'

const KEY = 'heads'
const known = JSON.parse(localStorage.getItem(KEY) ?? '{}') // by photo; null means nobody was found
let finder

function load() {
  return (finder ??= import('@vladmandic/face-api').then(async (api) => {
    await api.tf.setBackend('webgl')
    await api.tf.ready()
    return api
  }))
}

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
  sheet.getContext('2d').drawImage(img, edge, edge)
  const { nets, detectAllFaces, TinyFaceDetectorOptions, SsdMobilenetv1Options } = await load()
  const look = async (net, options) => {
    if (!net.isLoaded) await net.loadFromUri('/faces')
    return detectAllFaces(sheet, options)
  }
  let hair = 0.75 // how far hair and hats reach above the box, in box heights; the second finder draws it tighter
  let faces = await look(nets.tinyFaceDetector, new TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.4 }))
  if (!faces.length) {
    hair = 1.2
    faces = await look(nets.ssdMobilenetv1, new SsdMobilenetv1Options({ minConfidence: 0.25 })) // slower, sharper
  }
  // The biggest face leads; in a group, faces nearly as big share the frame.
  const area = (f) => f.box.width * f.box.height
  const most = Math.max(...faces.map(area))
  const main = faces.filter((f) => area(f) > most * 0.45).map(({ box: b }) => ({ x: b.x - edge, y: b.y - edge, width: b.width, height: b.height }))
  if (main.length) {
    const l = Math.max(0, Math.min(...main.map((b) => b.x - b.width * 0.2))), r = Math.min(W, Math.max(...main.map((b) => b.x + b.width * 1.2)))
    const t = Math.max(0, Math.min(...main.map((b) => b.y - b.height * hair))), b = Math.min(H, Math.max(...main.map((b) => b.y + b.height * 1.05)))
    return { x: (l + r) / 2 / W, y: (t + b) / 2 / H, w: (r - l) / W, h: (b - t) / H }
  }
  return null
}
