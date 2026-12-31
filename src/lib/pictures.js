import { invoke } from './api.svelte.js'
import { sized, ONLY } from './format.js'
import { turning } from './motion.js'
import { markOf, settled, keepCover } from './covers.svelte.js'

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

async function load(url) {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.src = url
  await img.decode()
  return img
}

async function look(url) {
  const [img, N] = [await load(url), 40]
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

// A frame: the whole edge in one colour, and about as wide on every side until the picture begins.
function framed(img) {
  const N = 100
  const page = new OffscreenCanvas(N, N).getContext('2d')
  page.drawImage(img, 0, 0, N, N)
  const p = page.getImageData(0, 0, N, N).data
  const off = (x, y) => { const i = (y * N + x) * 4, edge = (N + 1) * 4; return Math.max(...[0, 1, 2].map((c) => Math.abs(p[i + c] - p[edge + c]))) }
  const sides = [(d, k) => off(k, d), (d, k) => off(d, k), (d, k) => off(k, N - 1 - d), (d, k) => off(N - 1 - d, k)]
  const share = (side, d, much) => { let n = 0; for (let k = 0; k < N; k++) n += side(d, k) > much; return n / N }
  if (sides.some((side) => share(side, 1, 24) > 0.03)) return false
  const wide = sides.map((side) => { let d = 1; while (d < 20 && share(side, d, 40) < 0.3) d++; return d })
  return Math.min(...wide) > 1 && Math.max(...wide) < 20 && Math.max(...wide) - Math.min(...wide) < 6
}

/** Puts the official cover in the place of `url`, on show in `img`, when that one has a frame which the album does not. */
const looked = new Set()
export async function unframe(img, url, { artist, album, title = '' }) {
  const mark = markOf(url)
  if (!mark || !artist || !album || settled(mark) || looked.has(mark)) return
  looked.add(mark)
  try {
    if (!framed(await load(img.src))) return
    const others = await invoke('full_covers', { artist, album, title })
    for (const other of others) if (!framed(await load(sized(other, 250)))) return keepCover(mark, other)
    if (others.length) keepCover(mark, '')
  } catch { looked.delete(mark) }
}

// Services blow small photos up. How many pixels across one really shows is told by what is lost when a piece from
// its middle is drawn smaller and back again.
const real = JSON.parse(localStorage.getItem('detail') ?? '{}')
export async function detail(url, img = null) {
  if (url in real) return real[url]
  img ??= await load(url)
  const { naturalWidth: w, naturalHeight: h } = img
  const N = Math.min(480, w, h)
  const pen = (n) => { const p = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true }); p.imageSmoothingQuality = 'high'; return p }
  const whole = pen(N)
  whole.drawImage(img, (w - N) / 2, (h - N) * 0.35, N, N, 0, 0, N, N)
  const was = whole.getImageData(0, 0, N, N).data
  const loss = (f) => {
    const n = Math.round(N * f), small = pen(n), back = pen(N)
    small.drawImage(whole.canvas, 0, 0, n, n)
    back.drawImage(small.canvas, 0, 0, N, N)
    const now = back.getImageData(0, 0, N, N).data
    let sum = 0
    for (let i = 1; i < now.length; i += 4) sum += Math.abs(now[i] - was[i])
    return sum
  }
  const all = loss(0.125)
  const f = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].find((f) => loss(f) < all * KEEPS) ?? 1
  real[url] = Math.round(w * f)
  localStorage.setItem('detail', JSON.stringify(real))
  return real[url]
}
const KEEPS = 0.16

// A photo shown larger than what is in it gets its edges back, by as much as it lacks. `fine` gives the
// address to show at `across` pixels.
const SHARPEN = `precision highp float;
uniform sampler2D photo; uniform vec2 step; uniform float much; varying vec2 at;
void main() {
  vec3 c = texture2D(photo, at).rgb, sum = c * 0.16, low = c, high = c;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7854;
    vec2 d = vec2(cos(a), sin(a)) * step;
    vec3 near = texture2D(photo, at + d).rgb, far = texture2D(photo, at + d * 2.0).rgb;
    sum += near * 0.075 + far * 0.03;
    low = min(low, near); high = max(high, near);
  }
  vec3 edge = c - sum;
  edge *= smoothstep(0.0, 0.025, length(edge)); // what is only noise stays as it is
  gl_FragColor = vec4(clamp(c + edge * much, low - 0.07, high + 0.07), 1.0);
}`
let gl
function sharpen(img, reach, much) {
  if (!gl) {
    gl = new OffscreenCanvas(1, 1).getContext('webgl', { preserveDrawingBuffer: true, antialias: false })
    const program = gl.createProgram()
    for (const [type, text] of [[gl.VERTEX_SHADER, 'attribute vec2 p; varying vec2 at; void main() { at = p * vec2(0.5, -0.5) + 0.5; gl_Position = vec4(p, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, SHARPEN]]) {
      const s = gl.createShader(type)
      gl.shaderSource(s, text)
      gl.compileShader(s)
      gl.attachShader(program, s)
    }
    gl.linkProgram(program)
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
    gl.program = program
  }
  const { naturalWidth: w, naturalHeight: h } = img
  Object.assign(gl.canvas, { width: w, height: h })
  gl.viewport(0, 0, w, h)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img)
  gl.uniform2f(gl.getUniformLocation(gl.program, 'step'), reach / w, reach / h)
  gl.uniform1f(gl.getUniformLocation(gl.program, 'much'), much)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  return gl.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.93 })
}
export async function fine(url, px, across) {
  const src = sized(url, px)
  try {
    const img = await load(src)
    while (turning.ready || turning.done) await (turning.done ?? new Promise((r) => setTimeout(r, 50)))
    const has = await detail(src, img)
    if (has >= across * 0.85) return src
    const crisp = URL.createObjectURL(await sharpen(img, Math.min(2.2, 0.9 * img.naturalWidth / has), Math.min(2.4, 1.15 * across / has)))
    await load(crisp) // it takes the place of the other without a gap
    return crisp
  } catch { return src } // a photo whose pixels may not be read
}

// Photos found elsewhere for artists whose own picture is blank, kept for the next start.
const found = JSON.parse(localStorage.getItem('portraits-2') ?? '{}')
const asked = new Map()
export function photoOf(name, own) {
  if (found[name]) return Promise.resolve(found[name])
  if (!asked.has(name)) asked.set(name, search(name, own))
  return asked.get(name)
}

// Deezer often still has the photo in another size when the one asked for is blank; it is then only used in that one.
// Next come Apple's photos, square and made for circles, then YouTube Music's wide banner.
async function search(name, own = '') {
  if (!own) own = await invoke('portrait', { id: null, name }).catch(() => '')
  if (own && !(await isBlank(own, 500))) return keep(name, own)
  if (own && !(await isBlank(own, 1000))) return keep(name, sized(own, 1000) + ONLY)
  const others = await invoke('more_photos', { name }).catch(() => [])
  const url = others.find((u) => u.includes('mzstatic.com')) ?? others[0] ?? ''
  return url ? keep(name, url) : (asked.delete(name), '') // none is worth another try later
}

function keep(name, url) {
  found[name] = url
  localStorage.setItem('portraits-2', JSON.stringify(found))
  return url
}

// Nobody has a photo of some artists. In their circle stands the cover of one of their songs.
const covers = new Map()
export function coverOf(name) {
  if (!covers.has(name)) covers.set(name, invoke('cover_by', { name }).catch(() => (covers.delete(name), '')))
  return covers.get(name)
}
