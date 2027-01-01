// The words of the song and when each is sung, for everything that shows them. Made while a component starts, so that
// it ends with it. `visible` tells whether anyone can see the words at the moment.
import { untrack } from 'svelte'
import { player, current, allWords } from './player.svelte.js'
import { library, save } from './library.svelte.js'
import { timeWords } from './words.js'
import { iphone } from './iphone.js'

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/
const weigh = (p) => p.trim().length + 1.5
const split = (l) => l.text.match(/\S+\s*/g) ?? ['♪']
const total = (parts) => parts.reduce((n, p) => n + weigh(p), 0) * (1 + 0.7 / parts.length)

export function sheet(visible) {
  const track = $derived(current())
  const pick = $derived(Math.min(library.lyricSource[track?.id] ?? 0, (player.lyrics?.length || 1) - 1))
  const lyrics = $derived(player.lyrics?.[pick])
  const offset = $derived(library.offsets[track?.id] ?? 0)
  const active = $derived.by(() => {
    if (!lyrics?.synced) return -1
    const now = player.time + offset + 0.2
    return lyrics.lines.findLastIndex((l) => l.t !== null && l.t <= now)
  })

  // Every line as words made of pieces { s, e, text }. Sources that only time whole lines get an
  // estimate: the line's time shared out by the length of its words, at the pace this song is sung.
  // The numbers fit 4,400 words with known times; a line's last word is held longer than the rest.
  const pace = $derived.by(() => {
    const lines = lyrics?.synced ? lyrics.lines : []
    const all = lines.map((l, i) => (l.text ? ((lines[i + 1]?.t ?? NaN) - l.t) / total(split(l)) : NaN)).filter((n) => n > 0).sort((a, b) => a - b)
    return all[all.length >> 1] ?? 0.1
  })
  const sung = $derived(!lyrics?.synced ? [] : lyrics.lines.map((l, i) => {
    let pieces = l.words?.map(([s, e, text]) => ({ s, e, text }))
    if (!pieces) {
      const parts = split(l)
      const all = total(parts)
      const long = Math.min((lyrics.lines[i + 1]?.t ?? Infinity) - l.t, all * pace * 0.95)
      const held = (0.7 * all) / (parts.length + 0.7)
      let at = l.t
      pieces = parts.map((text, k) => ({ s: at, e: (at += (long * (weigh(text) + (k === parts.length - 1 ? held : 0))) / all), text }))
    }
    const words = [[]]
    for (const p of pieces) {
      words.at(-1).push(p)
      if (/\s$/.test(p.text) || CJK.test(p.text)) words.push([])
    }
    return { words: words.filter((w) => w.length), end: Math.max(...pieces.map((p) => p.e)) }
  }))
  // The line on screen, or -1 in the pauses.
  const nextAt = $derived(lyrics?.lines[active + 1]?.t ?? Infinity)
  const showing = $derived(active >= 0 && lyrics.lines[active].text && (player.time + offset < sung[active].end + 1.4 || nextAt - sung[active].end < 2.2) ? active : -1)
  const timed = $derived(!!lyrics?.lines.some((l) => l.words))
  // While lyrics are on screen, the estimate gives way to times heard in the song itself.
  $effect(() => {
    const [words, media] = [lyrics, player.media]
    if (!iphone && visible() && words?.synced && media && media.duration < 900) return untrack(() => (timed ? undefined : timeWords(words, media)))
  })
  return {
    get track() { return track }, get pick() { return pick }, get lyrics() { return lyrics }, get offset() { return offset },
    get active() { return active }, get sung() { return sung }, get timed() { return timed },
    get showing() { return showing },
    nudge: (by) => { library.offsets[track.id] = Math.round((offset + by) * 10) / 10; save() },
    choose: async () => { if (!(track.id in library.lyricSource)) await allWords(); library.lyricSource[track.id] = (pick + 1) % player.lyrics.length; save() },
  }
}
