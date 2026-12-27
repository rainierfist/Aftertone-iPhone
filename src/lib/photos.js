// The listener's own photos for playlists: picked, cut to size on this device, and kept as files by the app.
import { invoke } from './api.svelte.js'
import { headIn } from './faces.js'

function pick() {
  return new Promise((done) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true })
    document.body.append(input)
    input.onchange = () => { done(input.files[0]); input.remove() }
    input.oncancel = () => { done(null); input.remove() }
    input.click()
  })
}

async function open(file) {
  const url = await new Promise((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done(reader.result)
    reader.onerror = fail
    reader.readAsDataURL(file)
  })
  const img = new Image()
  img.src = url
  await img.decode()
  return img
}

const draw = (img, x, y, w, h, scale) => {
  const sheet = Object.assign(document.createElement('canvas'), { width: Math.round(w * scale), height: Math.round(h * scale) })
  sheet.getContext('2d').drawImage(img, x, y, w, h, 0, 0, sheet.width, sheet.height)
  return sheet
}

const between = (v, max) => Math.min(max, Math.max(0, v))

/** Asks for a photo and keeps it in place of `old`. A cover becomes a square with the head in it.
 *  Returns its address, or null when none was chosen. */
export async function choosePhoto(kind, old = '') {
  const file = await pick()
  if (!file) return null
  const img = await open(file).catch(() => { throw 'That picture could not be read. Try a JPG or PNG.' })
  const W = img.naturalWidth, H = img.naturalHeight
  let sheet
  if (kind === 'cover') {
    const side = Math.min(W, H)
    const small = draw(img, 0, 0, W, H, Math.min(1, 500 / W))
    const head = (await headIn(small).catch(() => null)) ?? { x: 0.5, y: 0.45, h: 0 }
    sheet = draw(img, between(head.x * W - side / 2, W - side), between(head.y * H - side * 0.45, H - side), side, side, Math.min(1, 1000 / side))
  } else sheet = draw(img, 0, 0, W, H, Math.min(1, 2000 / Math.max(W, H)))
  return invoke('picture', { data: sheet.toDataURL('image/jpeg', 0.88).split(',')[1], old })
}

export const dropPhoto = (old) => invoke('picture', { data: '', old }).catch(() => {})
