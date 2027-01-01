<script>
  // New albums as a row of cases you flick through: the one in the middle turns to face you.
  import { load, viewOf } from '../lib/spotify.js'
  import Icon from './Icon.svelte'
  import Art from './Art.svelte'
  import { playList } from '../lib/player.svelte.js'
  import { toast } from '../lib/library.svelte.js'
  import { go } from '../lib/nav.svelte.js'
  import { once } from '../lib/format.js'
  let { title, items: given } = $props()
  const items = $derived(once(given))
  let row = $state()
  let centre = $state(0)
  const now = $derived(items[centre])

  const step = () => row.children[1].offsetLeft - row.children[0].offsetLeft
  const show = (i) => row.scrollTo({ left: Math.max(0, Math.min(items.length - 1, i)) * step(), behavior: 'smooth' })
  // A hidden page has no widths to go by.
  const track = () => row.clientWidth && (centre = Math.max(0, Math.min(items.length - 1, Math.round(row.scrollLeft / step()))))

  // Drag with the mouse; touch already scrolls by itself.
  let drag = null
  function down(e) {
    if (e.pointerType !== 'mouse' || e.button) return
    drag = { x: e.clientX, left: row.scrollLeft, far: 0 }
  }
  function move(e) {
    if (!drag) return
    drag.far = Math.max(drag.far, Math.abs(e.clientX - drag.x))
    if (drag.far < 5) return
    row.style.scrollSnapType = 'none'
    row.scrollLeft = drag.left - (e.clientX - drag.x) * 1.3
  }
  let dragged = false
  function up() {
    if (!drag) return
    dragged = drag.far > 5
    drag = null
    if (!dragged) return
    show(Math.round(row.scrollLeft / step()))
    setTimeout(() => { row.style.scrollSnapType = ''; dragged = false }, 420)
  }
  async function play(c) {
    try {
      playList((await load(viewOf(c))).tracks, 0, c.title)
    } catch (e) {
      toast(`${c.title} could not be opened. ${e}`)
    }
  }
  function open(e, i) {
    if (dragged) return
    if (i !== centre) return show(i)
    go(items[i].kind, viewOf(items[i]), e.currentTarget.querySelector('span'))
  }
  $effect(() => { if (row && items.length > 4) row.scrollLeft = 2 * step() })
</script>

<svelte:window onpointermove={move} onpointerup={up} />

<section class="shelf">
  <h2>{title}</h2>
  <div class="row" bind:this={row} onscroll={track} onpointerdown={down} role="list">
    {#each items as c, i (c.url ?? c.id)}
      <div class={['slot', { mid: i === centre }]} role="listitem">
        <button onclick={(e) => open(e, i)} aria-label="{c.title} by {c.subtitle}" tabindex={i === centre ? 0 : -1}
          onkeydown={(e) => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (by) { e.stopPropagation(); show(centre + by) } }}>
          <Art url={c.art} size="100%" record={c.kind === 'album' ? { artist: c.subtitle, album: c.title } : null} />
        </button>
      </div>
    {/each}
  </div>
  <div class="label">
    <button class="icon" disabled={!centre} onclick={() => show(centre - 1)} aria-label="Previous album"><Icon name="back" size={22} /></button>
    {#key centre}<p><strong class="clip">{now.title}</strong><span class="clip dim">{now.subtitle}</span></p>{/key}
    <button class="play" onclick={() => play(now)} aria-label="Play {now.title}"><Icon name="play" size={20} /></button>
    <button class="icon" disabled={centre === items.length - 1} onclick={() => show(centre + 1)} aria-label="Next album"><Icon name="forward" size={22} /></button>
  </div>
</section>

<style>
  section { --case: clamp(190px, 21vw, 290px); margin: 44px calc(var(--r) * -1) 0 calc(var(--l) * -1); position: relative; }
  h2 { padding: 0 var(--l); }
  .row { display: flex; overflow-x: auto; scrollbar-width: none; scroll-snap-type: x mandatory; padding: 26px calc(50% - var(--case) / 2) calc(var(--case) * 0.3); cursor: grab; }
  .row:active { cursor: grabbing; }
  .slot { flex: none; width: calc(var(--case) * 0.62); scroll-snap-align: center; display: grid; justify-content: center; position: relative; }
  .slot:first-child { margin-left: calc(var(--case) * 0.19); }
  .slot:last-child { margin-right: calc(var(--case) * 0.19); }
  .slot button { width: var(--case); border-radius: 6px; -webkit-box-reflect: below 4px linear-gradient(transparent 72%, rgb(0 0 0 / 0.28)); }
  .slot button :global(span) { box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.14); }
  .mid { z-index: 9; }
  @supports (animation-timeline: view()) {
    .slot { animation-name: flick; animation-timing-function: linear; animation-fill-mode: both; animation-timeline: view(inline); }
    @keyframes flick {
      0% { transform: perspective(900px) translateX(-24%) rotateY(-62deg) scale(0.72); z-index: 0; filter: brightness(0.35); }
      38% { transform: perspective(900px) translateX(14%) rotateY(-56deg) scale(0.8); z-index: 5; filter: brightness(0.6); }
      50% { transform: perspective(900px); z-index: 9; filter: none; }
      62% { transform: perspective(900px) translateX(-14%) rotateY(56deg) scale(0.8); z-index: 5; filter: brightness(0.6); }
      100% { transform: perspective(900px) translateX(24%) rotateY(62deg) scale(0.72); z-index: 0; filter: brightness(0.35); }
    }
  }
  .label { display: flex; align-items: center; justify-content: center; gap: 14px; margin-top: calc(var(--case) * -0.12); position: relative; z-index: 10; }
  .label p { display: grid; width: min(280px, 46vw); animation: rise 0.35s cubic-bezier(0.16, 1, 0.3, 1); }
  .label strong { font-size: 18px; font-weight: 700; }
  .play { width: 44px; height: 44px; }
  .icon { width: 44px; height: 44px; }
</style>
