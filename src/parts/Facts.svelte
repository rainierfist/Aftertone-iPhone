<script module>
  const told = new Map() // how many cards a song has shown, so that they are all there when it is opened again
</script>

<script>
  // What there is to know about the song, one card after another while its video runs. Beside the video they stay, the
  // newest on top. With `float` the video has the window to itself: a card comes up over it for a while, and goes.
  import { player, current } from '../lib/player.svelte.js'
  import { factsOf } from '../lib/facts.js'
  import { soon, toView } from '../lib/spotify.js'
  import { sized } from '../lib/format.js'
  import { tapLight } from '../lib/afterglow.js'
  import { calm } from '../lib/motion.js'
  import { go } from '../lib/nav.svelte.js'
  import { flip } from 'svelte/animate'
  import { backOut } from 'svelte/easing'
  import { untrack } from 'svelte'
  let { float = false, active = true } = $props()
  const id = $derived(current()?.id)
  let cards = $state.raw([]), open = $state(''), fresh = $state('')
  let timer
  $effect(() => {
    if (!id || !active) return
    const song = untrack(() => $state.snapshot(current()))
    let live = true
    cards = []
    open = fresh = ''
    const wait = (ms) => new Promise((r) => (timer = setTimeout(r, ms)))
    const calmly = async (ms) => { await wait(ms); while (live && (!player.playing || player.loading)) await wait(400) } // they come with the music
    ;(async () => {
      let n = 0
      const before = told.get(id) ?? 0
      for (const one of await factsOf(song)) {
        const card = await one.catch(() => null)
        if (!live) return
        if (!card) continue
        if (n >= before) { await calmly(n ? 11000 : 900); if (!live) return; fresh = card.id }
        cards = [card, ...cards]
        told.set(id, Math.max(before, ++n))
      }
    })()
    return () => { live = false; clearTimeout(timer) }
  })
  let over = $state('') // the one that lies over the video
  $effect(() => {
    if (!float || !fresh) return
    over = fresh
    const t = setTimeout(() => (over = ''), 9500)
    return () => clearTimeout(t)
  })
  const shown = $derived(float ? cards.filter((c) => c.id === over) : cards)
  const press = (e, c) => { tapLight(e); if (c.to) return go(...c.to); open = open === c.id ? '' : c.id }
  const pop = (_, { side = 1 } = {}) => ({ duration: calm.matches ? 0 : 520, css: (t) => { const k = backOut(t); return `opacity: ${Math.min(1, t * 2)}; transform: translate(${(1 - k) * 46 * side}px, ${(1 - k) * -10}px) scale(${0.94 + 0.06 * k});` } })
  const leave = () => ({ duration: calm.matches ? 0 : 260, css: (t) => `opacity: ${t}; transform: translateX(${(1 - t) * 30}px);` })
</script>

<div class={['facts', { float }]} aria-live="polite">
  {#each shown as c (c.id)}
    {@const more = open === c.id && c.more}
    <button class={['card', { open: more }]} onclick={(e) => press(e, c)} aria-expanded={c.to ? undefined : !!more} in:pop out:leave animate:flip={{ duration: calm.matches ? 0 : 420 }} {@attach c.to ? soon(() => toView(c.to)) : null}>
      {#if c.id === fresh}<i class="rim"></i>{/if}
      {#if c.art}<img class={{ round: c.round }} src={sized(c.art, 160)} alt="" draggable="false" />{/if}
      <span class="head"><small>{c.label}</small><strong>{c.title}</strong>{#if c.note}<em>{c.note}</em>{/if}</span>
      {#if c.text}<span class="text">{more || c.text}</span>{/if}
    </button>
  {/each}
</div>

<style>
  .facts { display: flex; flex-direction: column; gap: 12px; min-height: 0; overflow: hidden auto; scrollbar-width: none; padding: 2px; }
  .card { position: relative; flex: none; display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0 14px; align-items: center; width: 100%; padding: 14px; text-align: left; border-radius: 20px; overflow: hidden; background: rgb(18 18 22 / 0.72); transition: background 0.2s; }
  .card:hover { background: rgb(38 38 44 / 0.8); }
  img { width: 56px; height: 56px; border-radius: 10px; object-fit: cover; }
  .round { border-radius: 50%; object-position: 50% 20%; }
  .head { display: grid; gap: 1px; min-width: 0; grid-column: 2; }
  .head:nth-child(1), .rim + .head { grid-column: 1 / -1; }
  small { font-size: 12.5px; font-weight: 600; color: var(--dim); }
  strong { font-size: 17px; font-weight: 750; line-height: 1.2; overflow-wrap: anywhere; }
  em { font-style: normal; font-size: 13.5px; color: var(--dim); }
  .text { grid-column: 1 / -1; margin-top: 10px; font-size: 14.5px; line-height: 1.5; white-space: pre-line; color: rgb(255 255 255 / 0.84); display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 6; line-clamp: 6; overflow: hidden; }
  .open .text { display: block; }
  .float { position: absolute; z-index: 4; right: 28px; bottom: 128px; width: min(360px, calc(100% - 56px)); max-height: calc(100% - 230px); }
  .float .card { background: rgb(12 12 15 / 0.82); }
</style>
