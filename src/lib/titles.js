// The words of a song as motion graphics. Every line is a small scene of its own, and what the line does in the song
// decides which one: see `plan`. A scene is a function of the time alone, so it is right after every jump in the song.
//   window  few words, held: letters as large as the picture, lit in the song's colours
//   trace   the hook: light writes it, and keeps running around its letters
//   pour    slow lines: they stand there whole, and each word fills for as long as it is held
//   echo    words that repeat: printed row under row, each time in another colour
//   stack   fast lines: rows that slam in from below
//   walk    all others: a poster the camera walks across, each letter landing as it is sung
//   wait    no words for a while, in the player
const FAMILY = '"Inter Tight Variable", "Segoe UI", sans-serif'
const EM = 200 // letters are drawn in this size and scaled
const TIGHT = -0.012, SPACE = 0.23, GAP = 0.03
const WIDE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/
const JOINED = /[\u0590-\u08ff\u0900-\u0fff\u1780-\u17ff]/ // scripts whose letters hold together stay whole
const plain = (t) => t.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const lerp = (a, b, f) => a + (b - a) * f
const out = (x) => 1 - (1 - clamp(x)) ** 4
const into = (x) => clamp(x) ** 3
const LEAVE = 0.52 // how long a scene takes to go, if it may
const both = (x) => ((x = clamp(x)) < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2)
const over = (x) => { x = clamp(x) - 1; return 1 + 2.7 * x ** 3 + 1.7 * x ** 2 } // a little too far, and back

// --- Letters and rows, measured in ems
const pen = document.createElement('canvas').getContext('2d')
const cut = new Map()
document.fonts?.load(`900 40px ${FAMILY}`).then(() => cut.clear())
function letters(text) {
  let found = cut.get(text)
  if (found) return found
  pen.font = `900 ${EM}px ${FAMILY}`
  // Signs of every script are brought to the height of our capitals.
  const joined = JOINED.test(text), signs = joined ? [text] : [...text], [tall, base] = WIDE.test(text) ? [0.9, 0.1] : joined ? [1, 0.22] : [0.727, 0], norm = 0.727 / tall
  // A letter stands where it ends in the word, less its own width: two that move closer, as Y and A do, move there together.
  let done = ''
  const all = signs.map((sign, i) => { done += sign; const w = pen.measureText(sign).width / EM; return { sign, x: (pen.measureText(done).width / EM - w + i * TIGHT) * norm, w: w * norm } })
  // How far it reaches above capitals and below the line, as É and Q do. Rows make room for that.
  const ink = pen.measureText(text), over = (ink.actualBoundingBoxAscent / EM) * norm + base * norm - 0.727, under = (ink.actualBoundingBoxDescent / EM) * norm - base * norm
  found = { all, w: Math.max(0.1, (ink.width / EM + TIGHT * (signs.length - 1)) * norm), base: base * norm, norm, up: 0.727 + (over > 0.03 ? over : 0), down: under > 0.03 ? under : 0 }
  if (cut.size > 900) cut.clear()
  cut.set(text, found)
  return found
}
const gap = (w) => (w.text.endsWith('-') && w.text.length > 1 ? 0 : SPACE)
/** Words laid end to end: where each starts and ends. */
const lay = (words) => { let x = 0; return words.map((w) => { const from = x, to = x + letters(w.text).w; x = to + gap(w); return [from, to] }) }
/** How far the words of a row reach above and below its line. */
const reach = (words) => ({ up: Math.max(...words.map((w) => letters(w.text).up)), down: Math.max(...words.map((w) => letters(w.text).down)) })
/** Words as a block of rows, each as wide as the block (1), so that short rows grow tall. `high` is the height to come
    near to, `most` the largest letters allowed. */
function block(words, high, most = 1) {
  const n = words.length, w = words.map((x) => letters(x.text).w), cost = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += w[i] + (i < b - 1 ? gap(words[i]) : 0); return s }
  let best
  for (let r = 1; r <= Math.min(n, 6); r++) {
    // The split whose rows are most alike in length.
    const goal = cost(0, n) / r, memo = new Map()
    const split = (a, left) => {
      if (left === 1) return [(cost(a, n) - goal) ** 2, [[a, n]]]
      const k = a * 9 + left
      if (!memo.has(k)) { let m = [Infinity]; for (let b = a + 1; b <= n - left + 1; b++) { const [c, rest] = split(b, left - 1), sum = (cost(a, b) - goal) ** 2 + c; if (sum < m[0]) m = [sum, [[a, b], ...rest]] } memo.set(k, m) }
      return memo.get(k)
    }
    const rows = split(0, r)[1].map(([a, b]) => ({ a, b, size: Math.min(most, 1 / cost(a, b)), wide: cost(a, b), ...reach(words.slice(a, b)) }))
    const tall = rows.reduce((s, row) => s + row.size * (row.up + row.down) + GAP, -GAP), sizes = rows.map((x) => x.size), off = Math.abs(Math.log(tall / high)) + Math.log(Math.max(...sizes) / Math.min(...sizes)) * (Math.max(...sizes) > Math.min(...sizes) * 2.2 ? 2 : 0.7) // no small word may shout
    if (!best || off < best.off) best = { off, rows, h: tall }
  }
  let y = 0
  const at = []
  best.rows.forEach((row, r) => {
    y += row.size * row.up
    let x = (1 - row.wide * row.size) / 2
    for (let i = row.a; i < row.b; i++) { const l = letters(words[i].text); at.push({ x, y, size: row.size, w: l.w * row.size, h: row.size * 0.727, row: r }); x += (l.w + gap(words[i])) * row.size }
    y += row.size * row.down + GAP
  })
  return { at, h: best.h, rows: best.rows }
}
/** Draws a word with its left foot at x, y. `each(i)` tells what becomes of a letter: nothing, or { x, y, r, sx, sy, a }. */
function put(c, text, x, y, size, each) {
  const l = letters(text), k = (size * l.norm) / EM
  for (let i = 0; i < l.all.length; i++) {
    const s = each ? each(i, l.all.length) : REST
    if (!s || s.a <= 0.01) continue
    const { sign, x: lx, w } = l.all[i]
    c.save()
    c.translate(x + (lx + w / 2 + (s.x ?? 0)) * size, y - l.base * size + (s.y ?? 0) * size)
    if (s.r) c.rotate(s.r)
    c.scale(k * (s.sx ?? 1), k * (s.sy ?? 1))
    if (s.a < 1) c.globalAlpha *= s.a
    c.fillText(sign, (-w / 2 / l.norm) * EM, 0)
    c.restore()
  }
}
const REST = { a: 1 }
/** Light along the edge of letter `i` of a word: as much of it as `q` tells, and once it is all there a brighter piece that runs round. */
function edge(c, text, i, x, y, size, colour, q, run) {
  const l = letters(text), { sign, x: lx } = l.all[i], k = (size * l.norm) / EM, long = EM * 4.4
  c.save()
  c.translate(x + lx * size, y - l.base * size)
  // The colours go across all of the words, so they are laid on before the letter has its size.
  c.scale(k, k)
  c.strokeStyle = colour(-(x + lx * size) / k, -(y - l.base * size) / k, 1 / k)
  c.lineWidth = EM * 0.036
  if (q < 1) c.setLineDash([long * q, long])
  c.strokeText(sign, 0, 0)
  if (q >= 1) { c.setLineDash([long * 0.1, long * 0.9]); c.lineDashOffset = -run * long; c.strokeStyle = '#fff'; c.strokeText(sign, 0, 0) }
  c.restore()
}

// --- Words that act out what they say, after they have landed: `d` seconds since, letter `i` of `n`.
const ACTS = [
  [/^(up|rise|rising|high|higher|fly|flying|sky|naik|terbang|tinggi|langit)$/, (d, i) => ({ y: -0.16 * out(d / 0.9 - i * 0.09) })],
  [/^(down|fall|falling|fell|drop|drown|low|jatuh|turun|tenggelam|runtuh)$/, (d, i, n) => { const q = into((d - 0.1 - ((i * 7) % n) * 0.05) / 0.5); return { y: 0.2 * q, r: 0.22 * q * (i % 2 ? 1 : -1) } }],
  [/^(round|spin|spinning|around|circle|putar|berputar|keliling)$/, (d, i) => ({ r: 6.283 * both((d - i * 0.05) / 0.8) })],
  [/^(run|running|runaway|fast|drive|driving|ride|lari|berlari|ngebut)$/, (d, i) => ({ x: 0.1 * out(d / 0.3) * Math.exp(-d * 1.5), y: -0.05 * Math.max(0, Math.sin(d * 14 - i * 0.9)) * Math.exp(-d * 1.2) })],
  [/^(gone|fade|faded|lost|away|forget|leave|leaving|hilang|lupa|pergi|sirna|lenyap)$/, (d, i, n) => { const q = clamp((d - 0.35 - (i / n) * 0.5) / 0.9); return { x: 0.3 * q * q, y: -0.12 * q, a: 1 - q * 0.82 } }],
  [/^(love|heart|hearts|lovin|cinta|hati|sayang|jantung|rindu)$/, (d, i, n, beat) => ({ sx: 1 + beat * 0.14, sy: 1 + beat * 0.14 })],
  [/^(cold|ice|freeze|frozen|fear|scared|dingin|beku|takut)$/, (d, i) => ({ x: 0.012 * Math.sin(d * 61 + i * 2.1), y: 0.012 * Math.sin(d * 53 + i * 3.7) })],
  [/^(wave|waves|water|ocean|sea|dance|dancing|dream|dreams|laut|ombak|menari|mimpi|air)$/, (d, i) => ({ y: 0.06 * Math.sin(d * 3.4 - i * 0.8) * clamp(d * 2) })],
]
const act = (text) => ACTS.find(([words]) => words.test(plain(text)))?.[1]

/** In letters this large a line does without commas, stops, quotes and brackets: where a row ends, one takes a breath. */
const bare = (text, first, last) => { if (first) text = text.replace(/^[(\[{"“”„«‘*~]+/, ''); return last ? text.replace(/[,;:.…)\]}"“”»*~、。，]+$/, '') : text }
/** A doubled word may break at its dash. */
const halves = (w) => {
  const at = w.text.indexOf('-') + 1
  if (at < 3 || w.text.length - at < 2 || w.when.length !== [...w.text].length) return [w]
  return [{ ...w, text: w.text.slice(0, at), e: w.when[at], when: w.when.slice(0, at), act: act(w.text.slice(0, at)) }, { ...w, text: w.text.slice(at), s: w.when[at], when: w.when.slice(at), act: act(w.text.slice(at)) }]
}

// --- Which scene for which line
/** `lines` are { text, words: [[{ s, e, text }]], end }. Returns a scene for each, or null for an empty one. */
export function plan(lines) {
  const times = new Map()
  for (const l of lines) { const k = plain(l.text); if (k) times.set(k, (times.get(k) ?? 0) + 1) }
  // The hook is the line that comes back most often, as long as there is enough of it.
  const hook = [...times].filter(([k, n]) => n > 1 && k.length > 7 && k.length < 60).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0]?.[0]
  const all = [], before = (n) => all.filter(Boolean).slice(-n).map((s) => s.kind)
  lines.forEach((l, i) => {
    if (!plain(l.text)) return all.push(null)
    const words = l.words.map((parts) => {
      parts = parts.map((p, k) => ({ ...p, text: bare(p.text.trim(), !k, k === parts.length - 1) }))
      const text = parts.map((p) => p.text).join('').toUpperCase(), signs = JOINED.test(text) ? 1 : [...text].length, when = []
      for (const p of parts) { const n = Math.max(1, [...p.text].length); for (let k = 0; k < n; k++) when.push(p.s + ((p.e - p.s) * k) / n * 0.8) }
      return { text, s: parts[0].s, e: parts.at(-1).e, when: when.length === signs ? when : Array.from({ length: signs }, (_, k) => lerp(parts[0].s, parts.at(-1).e, (k / signs) * 0.8)), act: act(text) }
    }).filter((w) => plain(w.text)) // a dash or a note on its own is no word
    if (!words.length) return all.push(null)
    const s = words[0].s, e = l.end, next = lines.slice(i + 1).find((x) => plain(x.text))?.words[0]?.[0].s ?? Infinity
    const n = words.length, pace = n / Math.max(0.4, e - s), size = l.text.length, same = words.map((w) => plain(w.text))
    const unit = [1, 2, 3, 4, 5].find((p) => p * 2 <= n && same.every((w, k) => w === same[k % p]))
    const last = before(1)[0], two = before(2)
    let kind = unit ? 'echo' : plain(l.text) === hook ? 'trace' : n <= 3 && size <= 18 && last !== 'window' ? 'window' : pace > 3.4 && n > 4 ? 'stack' : pace < 2.1 && n > 3 && last !== 'pour' ? 'pour' : 'walk'
    // Never the same three times in a row, or it would be a manner.
    if (two.length === 2 && two.every((k) => k === kind)) kind = kind === 'walk' ? (pace > 2.6 ? 'stack' : 'pour') : 'walk'
    // A line is gone before the next one shows, and where there is hardly time for that it goes all the faster. Two are
    // never to be seen at once.
    const then = all.findLast(Boolean), from = Math.max(s - 0.25, (then?.to ?? -0.1) + 0.1), to = Math.max(words.at(-1).s + 0.04, next - e < 2.2 ? Math.max(next - 0.55, Math.min(e + 0.1, next - 0.16)) : e + 1.3)
    if (then) then.out = clamp(from - then.to, 0.08, LEAVE)
    all.push({ kind, i, words: kind === 'echo' ? words : words.flatMap(halves), s, e, unit: unit ?? 1, from, to })
  })
  return all
}
/** The pauses between `scenes`, each with a ring that closes until the voice comes back. */
export function waits(scenes) {
  const all = []
  let from = 0
  for (const s of scenes) if (s) { if (s.from - from > 4) all.push({ kind: 'wait', i: -1, from: from + (from ? 0.5 : 0), to: s.from - 0.42, s: s.s }); from = s.to }
  return all
}

// --- The scenes. `v` is what is the same for all: the size of the picture, the time, the beat and the colours.
const memo = (scene, v, make) => { const key = `${v.W} ${v.H}`; if (scene.key !== key) { scene.key = key; scene.set = make() } return scene.set }
const sung = (w, v) => v.t >= w.s - 0.05
/** How a letter lands: it grows into its faint shape and a little beyond, and then does what its word says. */
const land = (w, v, hard = 0.24) => (i, n) => {
  const d = v.t - (w.when[i] ?? w.s) + 0.05
  if (d <= 0) return null
  if (v.calm) return REST
  const q = d / hard, big = lerp(0.84, 1, over(q)), doing = w.act?.(Math.max(0, v.t - w.e + 0.1), i, n, v.beat)
  return { a: clamp(q * 2.4), sy: big * (doing?.sy ?? 1), sx: big * (doing?.sx ?? 1), x: doing?.x, y: (1 - out(q)) * 0.05 + (doing?.y ?? 0), r: doing?.r, ...(doing?.a !== undefined && { a: doing.a }) }
}
const faint = (w, v) => (i) => (v.t < (w.when[i] ?? w.s) - 0.02 ? REST : null)
const scenes = {
  walk(c, s, v) {
    const { W, H, t } = v
    const set = memo(s, v, () => {
      const room = { w: 0.88, h: 0.62 }
      const b = block(s.words, (room.h * H) / (room.w * W) * 0.86, 0.6), fit = Math.min(room.w * W, (room.h * H) / b.h)
      const all = { t: 0, x: 0.5, y: b.h / 2, z: fit, r: 0 }
      // Words sung close together are one stop of the camera. It goes from row to row and stays so far back that the
      // whole line is in the picture.
      const stops = []
      s.words.forEach((w, i) => {
        const a = b.at[i], l = stops.at(-1)
        if (!(l && l.row === a.row && w.e - l.t < 0.62)) stops.push({ t: w.s, row: a.row })
      })
      const keys = stops.map((k, n) => ({ ...all, t: k.t, z: fit * (1 + (n % 2) * 0.03), r: (n % 2 ? 1 : -1) * 0.02 }))
      // Then it steps back, and the whole line stands there.
      const back = Math.min(s.words.at(-1).e - 0.15, s.to - 0.7)
      if (back > keys.at(-1).t + 0.25) keys.push({ ...all, t: back })
      return { b, keys }
    })
    const { b, keys } = set
    const i = Math.max(0, keys.findLastIndex((k) => t >= k.t - 0.16)), to = keys[i], from = keys[i - 1] ?? { ...to, z: to.z * 0.8, r: -to.r * 2 }
    const f = both((t - to.t + 0.16) / clamp(((keys[i + 1]?.t ?? Infinity) - to.t) * 0.95, 0.3, 0.72)), z = v.calm ? keys.at(-1).z : from.z * (to.z / from.z) ** f * (1 + v.beat * 0.012)
    const cam = v.calm ? { x: 0.5, y: b.h / 2, r: 0 } : { x: lerp(from.x, to.x, f), y: lerp(from.y, to.y, f), r: lerp(from.r, to.r, f) }
    // It comes up out of the depth and goes back into it. Nothing of a scene ever leaves the room there is for words.
    const way = s.i % 2 ? 1 : -1, come = 1 - out((t - s.from) / 0.5), go = into((t - s.to) / 0.34), shift = v.calm ? 0 : come - go, deep = 1 - 0.22 * Math.abs(shift)
    c.save()
    c.globalAlpha = v.calm ? 1 - go : 1 - Math.abs(shift)
    c.translate(W / 2, H * 0.5 + way * shift * H * 0.06)
    c.scale(deep, deep)
    c.rotate(cam.r)
    c.scale(z, z)
    c.translate(-cam.x, -cam.y)
    s.words.forEach((w, n) => {
      const a = b.at[n]
      c.fillStyle = v.hint
      put(c, w.text, a.x, a.y, a.size, faint(w, v))
      if (!sung(w, v)) return
      c.fillStyle = t < (s.words[n + 1]?.s ?? s.e + 0.1) || w.act ? v.ink : v.paper
      put(c, w.text, a.x, a.y, a.size, land(w, v))
    })
    c.restore()
  },

  window(c, s, v) {
    const { W, H, t } = v
    const { b, fit } = memo(s, v, () => {
      const w = W * 0.92, b = block(s.words, (H * 0.84) / w, 1.3)
      return { b, fit: Math.min(w, (H * 0.9) / b.h) }
    })
    const go = (t - s.to) / 0.52
    if (go >= 1) return
    held(c, s, v, b, fit, go)
  },

  /** The hook, written by light: it runs around every letter as it comes up, and keeps running there while the voice
      fills the words in. */
  trace(c, s, v) {
    const { W, H, t } = v
    const { b, fit } = memo(s, v, () => { const b = block(s.words, (0.74 * H) / (0.9 * W) * 0.94, 0.72); return { b, fit: Math.min(0.9 * W, (0.74 * H) / b.h) } })
    const go = clamp((t - s.to) / 0.42), deep = v.calm ? 1 : (1 - 0.24 * into(go)) * (1 + v.beat * 0.012)
    if (go >= 1) return
    const light = (x, y, k) => { const g = c.createLinearGradient(x - 0.5 * k, y - (b.h / 2) * k, x + 0.5 * k, y + (b.h / 2) * k); v.glow.forEach((colour, n) => g.addColorStop(n / 2, colour)); return g }
    const at = (n) => [b.at[n].x - 0.5, b.at[n].y - b.h / 2, b.at[n].size], many = s.words.reduce((n, w) => n + w.when.length, 0)
    const q = aside(W, H), place = (c) => { c.save(); c.translate(W / 2, H / 2); c.scale(fit * deep, fit * deep) }
    place(q)
    q.lineJoin = q.lineCap = 'round'
    let k = 0
    s.words.forEach((w, n) => w.when.forEach((when, i) => {
      // The light gets to a letter in time for the voice.
      const from = Math.min(when - 0.34, s.from + 0.1 + (k / many) * 0.6), done = v.calm ? 1 : both((t - from) / 0.55)
      if (done > 0) edge(q, w.text, i, ...at(n), light, done, (t - from) * 0.34 + k * 0.13)
      k++
    }))
    q.globalCompositeOperation = 'destination-out' // it lies around the letters, not on them
    s.words.forEach((w, n) => put(q, w.text, ...at(n)))
    q.restore()
    c.save()
    c.globalAlpha = 1 - go
    c.shadowColor = v.glow[1]; c.shadowBlur = H * 0.03 // it shines
    c.drawImage(q.canvas, 0, 0)
    c.shadowBlur = 0
    place(c)
    s.words.forEach((w, n) => {
      const d = t - w.s + 0.05
      c.fillStyle = v.hint; put(c, w.text, ...at(n), faint(w, v))
      if (d > 0) { c.fillStyle = t < (s.words[n + 1]?.s ?? s.e + 0.1) ? v.ink : v.paper; put(c, w.text, ...at(n), land(w, v, 0.3)) }
    })
    c.restore()
    c.restore()
  },

  /** The line stands there whole, and the voice pours into it: each word fills for as long as it is held. */
  pour(c, s, v) {
    const { W, H, t } = v
    const set = memo(s, v, () => {
      const room = { w: 0.9, h: 0.66 }
      const b = block(s.words, ((room.h * H) / (room.w * W)) * 0.9, 0.6), fit = Math.min(room.w * W, (room.h * H) / b.h)
      return { b, fit, x: (W - fit) / 2, y: (H - b.h * fit) / 2 }
    })
    const { b, fit, x, y } = set, go = clamp((t - s.to) / 0.42), come = out((t - s.from) / 0.45)
    if (go >= 1) return
    c.save()
    c.globalAlpha = come * (1 - into(go))
    const near = v.calm ? 1 : 1 + Math.max(0, t - s.from) * 0.008 + v.beat * 0.008
    c.translate(W / 2, H / 2 + (v.calm ? 0 : (1 - come) * H * 0.05 - into(go) * H * 0.05)); c.scale(near, near); c.translate(-W / 2, -H / 2)
    s.words.forEach((w, n) => {
      const a = b.at[n], size = a.size * fit, left = x + a.x * fit, foot = y + a.y * fit, wide = a.w * fit, tall = a.h * fit, doing = w.act && ((i, m) => ({ a: 1, ...w.act(Math.max(0, t - w.e + 0.1), i, m, v.beat) }))
      const long = Math.max(0.3, w.e - w.s), d = t - w.s + 0.05
      c.fillStyle = v.hint
      if (d < long * 1.2) put(c, w.text, left, foot, size)
      if (d <= 0) return
      // It runs in from the left, stands a little higher there, and is never quite still until the word is full.
      const level = (f) => both((d - f * long * 0.55) / (long * 0.6)), full = level(1) >= 1 || v.calm
      const next = s.words[n + 1]?.s ?? s.e + 0.3, worn = clamp((t - next) / 0.3)
      if (full) {
        c.fillStyle = v.ink; if (worn < 1) put(c, w.text, left, foot, size, doing)
        if (worn > 0) { c.save(); c.globalAlpha *= worn; c.fillStyle = v.paper; put(c, w.text, left, foot, size, doing); c.restore() }
        return
      }
      const steps = Math.max(6, Math.ceil(wide / (size * 0.08))), top = []
      for (let k = 0; k <= steps; k++) { const f = k / steps, q = level(f); top.push([left - size * 0.1 + f * (wide + size * 0.2), foot + size * 0.02 - q * tall * 1.12 + Math.sin(f * wide / size * 5 - t * 7) * tall * 0.07 * Math.sin(q * 3.1416)]) }
      for (const [colour, deep] of [[v.ink, size * 0.5 + tall * 1.3], ['#fff', tall * 0.05]]) { // the last is the light along its surface
        c.save()
        c.beginPath()
        top.forEach(([x, y]) => c.lineTo(x, y))
        for (let k = steps; k >= 0; k--) c.lineTo(top[k][0], top[k][1] + deep)
        c.clip()
        c.fillStyle = colour
        put(c, w.text, left, foot, size)
        c.restore()
      }
    })
    c.restore()
  },

  echo(c, s, v) {
    const { W, H, t } = v
    const set = memo(s, v, () => {
      const rows = []
      for (let i = 0; i < s.words.length; i += s.unit) { const words = s.words.slice(i, i + s.unit); rows.push({ words, xs: lay(words), s: words[0].s, ...reach(words) }) }
      const wide = Math.max(...rows.map((r) => r.xs.at(-1)[1])), tall = Math.max(...rows.map((r) => r.up + r.down)) + GAP * 3, seen = Math.min(rows.length, 5)
      return { rows, wide, tall, size: Math.min((W * 0.88) / wide, (H * 0.8) / (tall * seen)), seen }
    })
    const { rows, wide, tall, size, seen } = set, go = into((t - s.to) / 0.34)
    // With more rows than there is room for, the older ones move up and out.
    const until = (n) => Math.max(0, Math.min(rows.length, n + 2) - seen), now = Math.max(0, rows.findLastIndex((r) => t >= r.s - 0.16))
    const up = v.calm ? until(now) : lerp(until(now - 1), until(now), both((t - rows[now].s + 0.16) / 0.3))
    c.save()
    c.globalAlpha = clamp((t - s.from) / 0.24) * (1 - go)
    c.translate((W - wide * size) / 2, (H - seen * tall * size) / 2 - (v.calm ? 0 : go * H * 0.12))
    rows.forEach((r, n) => {
      const at = n - up, a = clamp(1 + at) * clamp(seen - at)
      if (a <= 0) return
      c.save()
      c.globalAlpha *= a
      const y = (at * tall + GAP * 1.5 + r.up) * size
      r.words.forEach((w, i) => {
        c.fillStyle = v.hint
        put(c, w.text, r.xs[i][0] * size, y, size, faint(w, v))
        if (!sung(w, v)) return
        c.fillStyle = [v.ink, v.paper, v.one, v.two][n % 4]
        put(c, w.text, r.xs[i][0] * size, y, size, land(w, v, 0.16))
      })
      c.restore()
    })
    c.restore()
  },

  stack(c, s, v) {
    const { W, H, t } = v
    const set = memo(s, v, () => {
      const wide = W * 0.88, goal = Math.max(7, Math.min(15, s.words.reduce((n, w) => n + w.text.length + 1, 0) / Math.max(2, Math.round(s.words.length / 2.6)))), rows = [[]]
      for (const w of s.words) { const l = rows.at(-1), n = l.reduce((a, x) => a + x.text.length + 1, 0); n && n + w.text.length / 2 > goal ? rows.push([w]) : l.push(w) }
      let y = 0
      const all = rows.map((words, r) => {
        const ems = lay(words), size = Math.min(wide / ems.at(-1)[1], H * 0.3), pad = size * 0.13, at = ems.map(([x]) => x * size), { up, down } = reach(words)
        const h = size * (up + down) + pad * 2
        y += h
        return { words, at, size, h, y, foot: y - pad - down * size, w: ems.at(-1)[1] * size, s: words[0].s, block: r % 2 === 1, r }
      })
      return { all, wide, left: W * 0.06 }
    })
    const go = into((t - s.to) / 0.3)
    // The pile is pushed up as each row arrives.
    let up = 0
    for (const row of set.all) up += row.h * (v.calm ? (t >= row.s - 0.1 ? 1 : 0) : over((t - row.s + 0.14) / 0.24))
    c.save()
    c.translate(set.left, H * 0.9 - up - go * H * 0.14 + v.beat * 3 * v.k)
    c.globalAlpha = 1 - go
    for (const row of set.all) {
      if (t < row.s - 0.14) break
      const top = row.y - row.h, q = v.calm ? 1 : out((t - row.s + 0.14) / 0.28), off = H * 0.86 - up + row.y
      c.save()
      c.globalAlpha *= clamp(off / (H * 0.2)) // the oldest fade away at the top
      if (row.block) { c.fillStyle = v.ink; c.fillRect(-row.size * 0.1, top, (row.w + row.size * 0.2) * q, row.h) }
      row.words.forEach((w, n) => {
        const a = row.size, x = row.at[n], y = row.foot
        c.fillStyle = row.block ? 'rgb(0 0 0 / 0.3)' : v.hint
        put(c, w.text, x, y, a, faint(w, v))
        if (!sung(w, v)) return
        c.fillStyle = row.block ? v.night : t < w.e + 0.05 ? v.ink : v.paper
        put(c, w.text, x, y, a, land(w, v, 0.14))
      })
      c.restore()
    }
    c.restore()
  },

  /** No voice for a while: a ring closes until it comes back, sound moves in it, and the last three seconds are counted. */
  wait(c, s, v) {
    const { W, H, t } = v, left = s.s - t, R = Math.min(W, H) * 0.1 * (1 + v.beat * 0.05), come = out((t - s.from) / 0.6), go = into((t - s.to) / 0.4)
    if (go >= 1) return
    c.save()
    c.translate(W / 2, H * 0.8) // low, clear of whoever is in the picture
    c.scale(1 + go * 0.9, 1 + go * 0.9)
    c.globalAlpha = come * (1 - go)
    c.lineCap = 'round'
    c.lineWidth = R * 0.045
    c.strokeStyle = 'rgb(255 255 255 / 0.14)'; c.beginPath(); c.arc(0, 0, R, 0, 6.2832); c.stroke()
    const end = 6.2832 * clamp((t - s.from) / (s.s - s.from)), at = c.createConicGradient?.(end - 1.5708, 0, 0)
    // The light runs ahead on the ring and leaves the colour behind it.
    if (at) { at.addColorStop(0, v.ink); at.addColorStop(0.62, v.glow[2]); at.addColorStop(0.86, v.glow[0]); at.addColorStop(1, '#fff') }
    c.strokeStyle = at ?? v.ink; c.beginPath(); c.arc(0, 0, R, -1.5708, end - 1.5708); c.stroke()
    const n = Math.ceil(left)
    if (n <= 3 && n > 0) {
      const size = R * 0.95, l = letters(String(n)), d = 1 - (left - Math.floor(left))
      c.fillStyle = v.ink
      put(c, String(n), (-l.w / 2) * size, size * 0.3635, size, () => { const big = v.calm ? 1 : lerp(0.7, 1, over(d / 0.26)); return { a: clamp(d * 9) * (1 - clamp((d - 0.72) / 0.28)), sx: big, sy: big } })
    } else {
      c.fillStyle = v.paper
      for (let i = -2; i <= 2; i++) { const high = R * (0.16 + 0.1 * Math.sin(t * 3.1 + i * 1.7) + v.beat * (0.62 - Math.abs(i) * 0.14)), w = R * 0.085; c.beginPath(); c.roundRect(i * R * 0.2 - w / 2, -high / 2 - w / 2, w, Math.max(0, high) + w, w / 2); c.fill() }
    }
    c.restore()
  },
}
/** The song's colours, from one side to the other. They keep still, so that the letters are easy to read. */
function lampOf(c, { W, H, ink, paper }) {
  const lamp = c.createLinearGradient(0, H * 0.2, W, H * 0.8)
  lamp.addColorStop(0, paper); lamp.addColorStop(0.55, paper); lamp.addColorStop(1, ink)
  return lamp
}
let inner
/** A sheet as large as the room for words, to put something together on. */
function aside(W, H) {
  inner ??= document.createElement('canvas').getContext('2d')
  const q = inner, w = Math.ceil(W), h = Math.ceil(H)
  if (q.canvas.width !== w || q.canvas.height !== h) [q.canvas.width, q.canvas.height] = [w, h]
  else q.clearRect(0, 0, w, h)
  q.font = `900 ${EM}px ${FAMILY}`
  return q
}
/** The large letters. The cover moves inside them. */
function held(c, s, v, b, fit, go) {
  const { W, H, t, art } = v, x0 = (W - fit) / 2, y0 = (H - b.h * fit) / 2
  const q = aside(W, H)
  c.save()
  c.globalAlpha = clamp((t - s.from) / 0.3) * (1 - clamp(go))
  const grown = 1 + v.beat * 0.014 + clamp((t - s.s) * 0.008, 0, 0.04) + (v.calm ? 0 : -0.3 * into(go))
  c.translate(W / 2, H / 2); c.scale(grown, grown); c.translate(-W / 2, -H / 2)
  s.words.forEach((x, n) => {
    const a = b.at[n], at = [x0 + a.x * fit, y0 + a.y * fit, a.size * fit]
    c.fillStyle = v.hint
    put(c, x.text, ...at, faint(x, v))
    if (sung(x, v)) put(q, x.text, ...at, land(x, v, 0.3))
  })
  q.globalCompositeOperation = 'source-in'
  q.fillStyle = lampOf(q, v)
  q.fillRect(0, 0, W, H)
  q.globalCompositeOperation = 'source-atop'
  if (art) {
    const size = Math.max(W, H) * 1.35, d = t * 0.35
    q.globalAlpha = 0.5
    q.drawImage(art, (W - size) / 2 + Math.sin(d) * size * 0.1, (H - size) / 2 + Math.cos(d * 0.8) * size * 0.1, size, size)
    q.globalAlpha = 1
  }
  q.globalCompositeOperation = 'source-over'
  c.drawImage(q.canvas, 0, 0)
  c.restore()
}
/** Draws what is on at `v.t`. */
export function show(canvas, list, v) {
  const c = canvas.getContext('2d')
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'
  c.clearRect(0, 0, canvas.width, canvas.height)
  c.font = `900 ${EM}px ${FAMILY}`
  c.textAlign = 'left'
  c.textBaseline = 'alphabetic'
  Object.assign(v, { W: canvas.width, H: canvas.height })
  const now = v.t
  for (const s of list) if (s && now > s.from && now < s.to + (s.out ?? LEAVE)) {
    v.t = now > s.to ? s.to + ((now - s.to) * LEAVE) / (s.out ?? LEAVE) : now
    scenes[s.kind](c, s, v)
  }
  v.t = now
}
