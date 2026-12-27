// Real word times for lyrics that only come with a time for each line. The song is cut into pieces of a few
// lines and heard on the PC, starting at the line being sung, and each piece improves the lyrics on screen.
import { invoke, STREAM } from './api.svelte.js'
import { player } from './player.svelte.js'

const RATE = 16000
const [PIECE, LONGEST] = [16, 14] // seconds in a piece, and of a line that a long break follows
const letters = (word) => word.toLowerCase().normalize('NFD').replace(/’/g, "'").replace(/[^a-z']/g, '')

function named(text) {
  let [a, b] = [0xdeadbeef, 0x41c6ce57]
  for (const c of text) {
    a = Math.imul(a ^ c.codePointAt(0), 2654435761)
    b = Math.imul(b ^ c.codePointAt(0), 1597334677)
  }
  return (a >>> 0).toString(16) + (b >>> 0).toString(16)
}

/** Fills in `words` on the lines of `lyrics`. Returns a function that stops it. */
export function timeWords(lyrics, media) {
  let live = true
  const run = async () => {
    const lines = lyrics.lines.map((l, i) => ({
      i, t: l.t, words: l.text.match(/\S+\s*/g) ?? [],
      to: Math.min((lyrics.lines[i + 1]?.t ?? Infinity) + 0.15, l.t + LONGEST),
    })).filter((l) => l.t !== null && l.words.some((w) => letters(w)))
    // Other scripts have no letters the model knows.
    if (lines.length < lyrics.lines.filter((l) => l.text).length / 2) return
    const name = named(`${media.videoId ?? media.key}|${lyrics.lines.map((l) => `${l.t}${l.text}`).join('|')}`)
    const saved = await invoke('words_saved', { name })
    if (!live) return
    if (saved) return Object.entries(saved).forEach(([i, words]) => (lyrics.lines[i].words = words))
    if (!(await invoke('words_ready')) || !live) return
    await new Promise((r) => setTimeout(r, 700)) // the player finishes opening first
    if (!live) return

    const file = await (await fetch(STREAM + media.key)).arrayBuffer()
    if (!live) return
    const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(file)
    const sides = Array.from({ length: Math.min(2, sound.numberOfChannels) }, (_, c) => sound.getChannelData(c))
    const pieces = []
    for (const l of lines) {
      const last = pieces.at(-1)
      if (last && l.to - last[0].t < PIECE) last.push(l)
      else pieces.push([l])
    }
    const times = {}
    while (pieces.length && live) {
      const next = pieces.findIndex((p) => p.at(-1).to > player.time)
      const [piece] = pieces.splice(Math.max(0, next), 1)
      const start = Math.max(0, piece[0].t - 1)
      const heard = await invoke('words_hear', {
        sound: pack(sides, start, piece.at(-1).to + 0.5),
        lines: piece.map((l) => ({ from: l.t - 0.25 - start, to: l.to - start, words: l.words.map(letters) })),
      })
      if (!live) return
      piece.forEach((l, k) => {
        if (heard[k]) lyrics.lines[l.i].words = times[l.i] = lay(l, heard[k].map((w) => w && w.map((s) => s + start)))
      })
    }
    if (live) await invoke('words_keep', { name, times })
  }
  run().catch((e) => console.warn('Word times:', e)) // the estimate stays
  return () => (live = false)
}

// A word is lit until the next one begins, or until shortly after it ends when a pause follows.
function lay(line, heard) {
  const out = []
  let at = line.t
  line.words.forEach((text, k) => {
    const next = heard.slice(k + 1).find(Boolean)?.[0] ?? Infinity
    const [start, end] = heard[k] ?? [at, Math.min(at + 0.3, next)]
    at = next - end < 0.6 ? next : end + 0.3
    out.push([start, at, text])
  })
  return out
}

// One part of the song in mono, as 16-bit samples in base64.
function pack(sides, from, to) {
  const [a, b] = [Math.floor(from * RATE), Math.min(sides[0].length, Math.floor(to * RATE))]
  const pcm = new Int16Array(Math.max(0, b - a))
  for (let i = 0; i < pcm.length; i++) {
    let sum = 0
    for (const s of sides) sum += s[a + i]
    pcm[i] = Math.max(-1, Math.min(1, sum / sides.length)) * 32767
  }
  const bytes = new Uint8Array(pcm.buffer)
  let text = ''
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(text)
}
