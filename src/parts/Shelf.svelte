<script>
  // New albums as a row of cases you flick through: the one in the middle turns to face you.
  import { load, soon, viewOf } from '../lib/spotify.js'
  import Icon from './Icon.svelte'
  import Art from './Art.svelte'
  import { playList } from '../lib/player.svelte.js'
  import { toast } from '../lib/library.svelte.js'
  import { go } from '../lib/nav.svelte.js'
  import { once, maker } from '../lib/format.js'
  import { flowRow, frontOf, placeOf, pullTo, stepBy } from '../lib/drag.js'
  let { title, items: given } = $props()
  const items = $derived(once(given))
  let row = $state()
  let centre = $state(0)
  const now = $derived(items[centre])

  // Where a case stands decides how it is turned. Only what is inside its place turns: a place that moves itself would
  // be taken for somewhere else when the row comes to rest, and the front cover stood a little off, and askew.
  // Close to the middle a cover is straight, and it gets there smoothly from both sides.
  const smooth = (t) => t * t * (3 - 2 * t)
  function turn() {
    if (!row?.clientWidth) return // a hidden page has no widths to go by
    const places = [...row.children], middle = row.scrollLeft + row.clientWidth / 2
    const step = places.length > 1 ? places[1].offsetLeft - places[0].offsetLeft : 1
    for (const place of places) {
      const off = (place.offsetLeft + place.offsetWidth / 2 - middle) / step, side = Math.sign(off), far = Math.abs(off)
      const t = smooth(Math.min(1, Math.max(0, far - 0.04) / 0.96)), on = Math.min(1, Math.max(0, far - 1) / 3)
      place.style.zIndex = Math.max(0, 9 - Math.round(far * 2))
      place.firstElementChild.style.cssText = t ? `transform: perspective(900px) translateX(${side * (14 * t - 38 * on)}%) rotateY(${-side * (56 * t + 6 * on)}deg) scale(${1 - 0.2 * t - 0.08 * on}); filter: brightness(${1 - 0.4 * t - 0.25 * on})` : ''
    }
    centre = frontOf(row)
  }
  const flow = flowRow({ snap: true })
  async function play(c) {
    try {
      playList((await load(viewOf(c))).tracks, 0, c.title)
    } catch (e) {
      toast(`${c.title} could not be opened. ${e}`)
    }
  }
  function open(e, i) {
    if (i !== centre) return pullTo(row, i)
    go(items[i].kind, viewOf(items[i]), e.currentTarget.querySelector('span'))
  }
  $effect(() => { if (row && items.length > 4) row.scrollLeft = placeOf(row, 2); turn() })
</script>

<svelte:window onresize={turn} />

<section class="shelf">
  <h2>{title}</h2>
  <div class="row" bind:this={row} onscroll={turn} role="list" {@attach flow}>
    {#each items as c, i (c.url ?? c.id)}
      <div class="slot" role="listitem" {@attach soon(() => i === centre && viewOf(c))}>
        <div><div class="sway"><button onclick={(e) => open(e, i)} aria-label="{c.title} by {c.subtitle}" tabindex={i === centre ? 0 : -1}
          onkeydown={(e) => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (by) { e.stopPropagation(); stepBy(row, by) } }}>
          <Art url={c.art} size="100%" record={c.kind === 'album' ? { artist: c.subtitle, album: c.title } : null} />
        </button></div></div>
      </div>
    {/each}
  </div>
  <div class="label">
    <button class="icon" disabled={!centre} onclick={() => stepBy(row, -1)} aria-label="Previous album"><Icon name="back" size={22} /></button>
    {#key centre}<p><strong class="clip">{now.title}</strong><span class="clip dim">{maker(now.subtitle)}</span></p>{/key}
    <button class="play" onclick={() => play(now)} aria-label="Play {now.title}"><Icon name="play" size={20} /></button>
    <button class="icon" disabled={centre === items.length - 1} onclick={() => stepBy(row, 1)} aria-label="Next album"><Icon name="forward" size={22} /></button>
  </div>
</section>

<style>
  section { --case: clamp(190px, 21vw, 290px); margin: 44px calc(var(--r) * -1) 0 calc(var(--l) * -1); position: relative; }
  h2 { padding: 0 var(--l); }
  .row { display: flex; overflow-x: auto; scrollbar-width: none; scroll-snap-type: x mandatory; padding: 26px calc(50% - var(--case) / 2) calc(var(--case) * 0.3); cursor: grab; }
  .row:global(.dragging), .row:global(.dragging) button { cursor: grabbing; }
  .slot { flex: none; width: calc(var(--case) * 0.62); scroll-snap-align: center; display: grid; justify-content: center; position: relative; }
  .slot:first-child { margin-left: calc(var(--case) * 0.19); }
  .slot:last-child { margin-right: calc(var(--case) * 0.19); }
  .slot button { display: block; width: 100%; border-radius: 6px; cursor: inherit; -webkit-box-reflect: below 4px linear-gradient(transparent 72%, rgb(0 0 0 / 0.28)); }
  .slot button :global(span) { box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.14); }
  .sway { width: var(--case); --corner: 6px; }
  .label { display: flex; align-items: center; justify-content: center; gap: 14px; margin-top: calc(var(--case) * -0.12); position: relative; z-index: 10; }
  .label p { display: grid; width: min(280px, 46vw); animation: rise 0.35s cubic-bezier(0.16, 1, 0.3, 1); }
  .label strong { font-size: 18px; font-weight: 700; }
  .play { width: 44px; height: 44px; }
  .icon { width: 44px; height: 44px; }
</style>
