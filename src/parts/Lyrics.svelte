<script>
  import { untrack } from 'svelte'
  import { player, playhead, current, seek } from '../lib/player.svelte.js'
  import { library, save } from '../lib/library.svelte.js'
  import { timeWords } from '../lib/words.js'
  import { iphone } from '../lib/iphone.js'
  let { big = false, active: visible = true } = $props()
  let box = $state()
  let touched = -Infinity // when the listener last scrolled by hand
  let near = $state(false), leaving // a finger was just here
  const finger = () => { near = true; clearTimeout(leaving); leaving = setTimeout(() => (near = false), 3500) }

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
  const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/
  const weigh = (p) => p.trim().length + 1.5
  const split = (l) => l.text.match(/\S+\s*/g) ?? ['♪']
  const total = (parts) => parts.reduce((n, p) => n + weigh(p), 0) * (1 + 0.7 / parts.length)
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
  const timed = $derived(!!lyrics?.lines.some((l) => l.words))
  // While lyrics are on screen, the estimate gives way to times heard in the song itself.
  $effect(() => {
    const [sheet, media] = [lyrics, player.media]
    if (!iphone && visible && sheet?.synced && media && media.duration < 900) return untrack(() => (timed ? undefined : timeWords(sheet, media)))
  })

  // Fills the letters from the audio clock on every frame, so the edge of the light is where the voice is.
  function sing(node) {
    let frame
    const paint = () => {
      const now = playhead() + offset
      for (const line of node.querySelectorAll('.on')) {
        const pieces = sung[line.dataset.i]?.words.flat() ?? []
        line.querySelectorAll('i').forEach((el, k) => {
          const p = pieces[k]
          if (p) el.style.setProperty('--f', Math.min(1, Math.max(0, (now - p.s) / Math.max(0.05, p.e - p.s))).toFixed(3))
        })
      }
    }
    const loop = () => { paint(); frame = requestAnimationFrame(loop) }
    $effect(() => {
      if (!visible || !player.playing) return
      frame = requestAnimationFrame(loop)
      return () => cancelAnimationFrame(frame)
    })
    $effect(() => { player.time, active, offset, sung; paint() })
  }

  let arrived = false // lyrics that come into view stand at the right line at once
  $effect(() => {
    if (!visible) return void (arrived = false)
    const line = box?.querySelector(`[data-i="${Math.max(0, active)}"]`)
    if (!lyrics || !line || performance.now() - touched < 3500) return
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches
    box.scrollTo({ top: active < 0 ? 0 : line.offsetTop - box.clientHeight * 0.36, behavior: smooth && arrived ? 'smooth' : 'auto' })
    arrived = true
  })

  const nudge = (by) => { library.offsets[track.id] = Math.round((offset + by) * 10) / 10; save() }
  const choose = () => { library.lyricSource[track.id] = (pick + 1) % player.lyrics.length; save() }
</script>

<div class={['lyrics', { big, near }]} role="presentation" ontouchstart={finger}>
  <div class="scroll" role="presentation" bind:this={box} {@attach sing} onwheel={() => (touched = performance.now())} ontouchmove={() => (touched = performance.now())}>
    {#if !track}
      <p class="msg dim">Play a song and its lyrics appear here.</p>
    {:else if !player.lyrics}
      <p class="msg dim">Looking for lyrics…</p>
    {:else if !lyrics}
      <p class="msg dim">Lyrics are unavailable for this recording right now.</p>
    {:else if lyrics.instrumental}
      <p class="msg dim">Instrumental</p>
    {:else}
      {#each lyrics.lines as l, i}
        {#if lyrics.synced}
          <button data-i={i} class={{ on: i === active || (i < active && sung[i].end > player.time + offset), past: i < active && sung[i].end <= player.time + offset }} onclick={() => { touched = -Infinity; seek(l.t - offset) }}>{#each sung[i].words as w}<span>{#each w as p}<i>{p.text.trim()}</i>{/each}</span>{' '}{/each}</button>
        {:else}
          <p>{l.text || '\u00a0'}</p>
        {/if}
      {/each}
    {/if}
  </div>
  {#if lyrics && !lyrics.instrumental}
    <footer class="dim">
      <button class="link" disabled={player.lyrics.length < 2} onclick={choose} title="Wrong words? Try the next match">{player.lyrics.length > 1 ? `Version ${pick + 1} of ${player.lyrics.length}` : 'One version'}{lyrics.synced && !timed ? ', words estimated' : ''}</button>
      {#if lyrics.synced}
        <span>
          <button onclick={() => nudge(-0.1)} aria-label="Lyrics later">−</button>
          {offset ? `${offset > 0 ? '+' : ''}${offset}s` : 'In sync'}
          <button onclick={() => nudge(0.1)} aria-label="Lyrics earlier">+</button>
        </span>
      {:else}<span>Not timed</span>{/if}
    </footer>
  {/if}
</div>

<style>
  .lyrics { display: flex; flex-direction: column; height: 100%; min-height: 0; }
  .scroll { position: relative; flex: 1; overflow: hidden auto; touch-action: pan-y; padding: 8px 20px 45%; scrollbar-width: none; mask: linear-gradient(transparent, #000 24px, #000 82%, transparent); }
  .scroll button, .scroll p { display: block; width: 100%; padding: 6px 0; font: 800 21px/1.04 var(--display); letter-spacing: -0.035em; word-spacing: 0.04em; text-transform: uppercase; color: var(--dim); opacity: 0.62; transition: opacity 0.35s, color 0.35s, transform 0.5s cubic-bezier(0.2, 0.9, 0.25, 1.1); transform-origin: left; text-wrap: balance; }
  .scroll p { overflow-wrap: anywhere; color: var(--text); opacity: 0.9; user-select: text; padding: 3px 0; }
  .scroll .msg { font: inherit; letter-spacing: 0; text-transform: none; color: var(--dim); opacity: 1; padding: 20px 0; }
  .scroll button:hover { opacity: 1; }
  .scroll .past { opacity: 0.38; }
  /* A word stays whole unless it is wider than the page: "(Look-look-look-look-look-look)". */
  .scroll span, .scroll i { display: inline-block; max-width: 100%; overflow-wrap: anywhere; }
  .scroll i { font-style: normal; padding: 0.24em 0.06em 0.14em 0; margin: -0.24em -0.06em -0.14em 0; max-width: calc(100% + 0.06em); }
  .scroll .on { opacity: 1; }
  .scroll .on i { --at: calc(var(--f, 0) * 130% - 15%); color: transparent; background: linear-gradient(90deg, var(--ink) calc(var(--at) - 15%), oklch(from var(--dim) l c h / 0.6) calc(var(--at) + 15%)); background-clip: text; translate: 0 calc(var(--f, 0) * -0.045em); }
  .big .scroll button { font-size: clamp(32px, 3.9vw, 66px); line-height: 0.96; padding: 10px 0; }
  .big .scroll button { transform: scale(0.94); }
  .big .scroll .on { transform: none; }
  .big .scroll p { font-size: 26px; }
  .big .scroll .msg { font-size: 18px; }
  /* Source and timing stay out of sight until the pointer, a finger or the keyboard comes near. */
  footer { display: flex; justify-content: space-between; gap: 12px; padding: 10px 20px; font-size: 12px; opacity: 0; transition: opacity 0.25s; }
  .lyrics:hover footer, .near footer, footer:focus-within { opacity: 1; }
  footer span { display: flex; align-items: center; gap: 6px; font-variant-numeric: tabular-nums; white-space: nowrap; }
  footer span button { width: 24px; height: 24px; border-radius: 50%; text-align: center; }
  footer span button:hover { background: var(--hover); color: var(--text); }
</style>
