<script>
  import { invoke } from '../lib/api.svelte.js'
  import Icon from './Icon.svelte'
  import Art from './Art.svelte'
  import { playList } from '../lib/player.svelte.js'
  import { toast } from '../lib/library.svelte.js'
  import { sized } from '../lib/format.js'
  import { afterglow } from '../lib/afterglow.js'
  import { nav, go } from '../lib/nav.svelte.js'
  let { title, items, wrap = false, tall = false, opened = null } = $props()
  const short = (n) => Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n)

  // A row is drawn as far as it was scrolled, and a window's width beyond. Sixty covers at once were more than an
  // iPhone could hold, and it ended the page.
  let ready = $state(8)
  function reach(row) {
    const more = () => { if (!wrap && ready < items.length && row.clientWidth && row.scrollLeft + row.clientWidth * 2 > row.scrollWidth - 80) ready += 8 }
    $effect(() => { ready; more() })
    const size = new ResizeObserver(more)
    size.observe(row)
    row.addEventListener('scroll', more, { passive: true })
    return () => size.disconnect()
  }

  // Touch and trackpad use native scrolling. Capture the mouse only after a drag.
  function dragRow(row) {
    let drag
    let blockClick = false
    function down(e) {
      blockClick = false
      if (e.pointerType !== 'mouse' || e.button !== 0 || wrap || row.scrollWidth <= row.clientWidth) return
      drag = { id: e.pointerId, x: e.clientX, left: row.scrollLeft }
    }
    function move(e) {
      if (drag?.id !== e.pointerId || !(e.buttons & 1)) return
      const dx = e.clientX - drag.x
      if (!blockClick && Math.abs(dx) < 5) return
      if (!blockClick) {
        row.setPointerCapture(e.pointerId)
        row.classList.add('dragging')
        blockClick = true
      }
      row.scrollLeft = drag.left - dx
    }
    function end(e) {
      if (drag?.id !== e.pointerId) return
      drag = null
      row.classList.remove('dragging')
    }
    function click(e) {
      if (blockClick && e.detail) {
        e.preventDefault()
        e.stopImmediatePropagation()
      }
      blockClick = false
    }
    const prevent = e => e.preventDefault()
    const handlers = { pointerdown: down, pointermove: move, pointerup: end, pointercancel: end, lostpointercapture: end, click, dragstart: prevent }
    for (const [type, fn] of Object.entries(handlers)) row.addEventListener(type, fn, true)
    return () => {
      for (const [type, fn] of Object.entries(handlers)) row.removeEventListener(type, fn, true)
    }
  }

  async function play(c) {
    try {
      const data = await (c.url ? invoke('open_link', { url: c.url }) : invoke(c.kind, { id: c.id }))
      playList(data.tracks, 0, c.title)
    } catch (e) {
      toast(`${c.title} could not be opened. ${e}`)
    }
  }
</script>

{#if items?.length}
  <section>
    {#if title}<h2>{title}</h2>{/if}
    <div class={{ wrap, tall }} {@attach dragRow} {@attach reach}>
      {#each wrap ? items : items.slice(0, ready) as c (c.url ?? c.kind + c.id)}
        <article class={{ melt: tall }}>
          <button class="open" onclick={(e) => { opened?.(c); go(c.kind, { ...(c.url ? { url: c.url } : { id: c.id }), seed: c }, e.currentTarget.querySelector('span')) }}>
            {#if tall}<i class="pool" style:background-image={`url("${sized(c.art, nav.phone ? 24 : 250)}")`}></i>{/if}
            <Art url={c.art} size="100%" round={c.kind === 'artist'} artist={c.kind === 'artist' ? c.title : ''} record={c.kind === 'album' ? { artist: c.subtitle, album: c.title } : null} lean={!tall} />
            <strong class="clip">{c.title}</strong>
            <span class="clip dim">{c.subtitle}</span>
            {#if c.saves}<small class="clip dim">{short(c.saves)} saves</small>{/if}
          </button>
          <button class="play" onclick={(e) => { afterglow(e.currentTarget.parentElement, e); play(c) }} aria-label="Play {c.title}"><Icon name="play" /></button>
        </article>
      {/each}
    </div>
  </section>
{/if}

<style>
  section { margin-top: 52px; }
  /* The row cuts off what leaves it, so it keeps room above for covers that lift under the pointer. */
  div { display: grid; grid-auto-flow: column; grid-auto-columns: 168px; gap: 20px; margin: -14px calc(var(--r) * -1) -26px calc(var(--l) * -1); padding: 32px var(--r) 32px var(--l); scroll-padding-left: var(--l); overflow-x: auto; scrollbar-width: none; }
  div:not(.wrap) { user-select: none; cursor: grab; }
  div:not(.wrap) .open { cursor: grab; }
  div:global(.dragging), div:global(.dragging) button { cursor: grabbing; }
  div:global(.dragging) .melt:hover { translate: none; }
  .wrap { grid-auto-flow: row; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); margin: 18px 0 0; padding: 0; overflow: visible; }
  article { position: relative; min-width: 0; }
  /* Covers turn as they leave the row, like records flicked through in a crate. */
  @media (prefers-reduced-motion: no-preference) {
    @supports (animation-timeline: view()) {
      div:not(.wrap) article { animation-name: crate; animation-timing-function: linear; animation-fill-mode: both; animation-timeline: view(inline 0px); transform-origin: center; }
      @keyframes crate {
        entry 0% { transform: perspective(900px) rotateY(-38deg) scale(0.86); opacity: 0.35; }
        entry 100%, exit 0% { transform: perspective(700px); opacity: 1; }
        exit 100% { transform: perspective(900px) rotateY(38deg) scale(0.86); opacity: 0.35; }
      }
    }
  }
  @media (hover: none) { .play { display: none; } }
  .open { display: grid; width: 100%; }

  .tall { grid-auto-columns: 214px; }
  .melt { aspect-ratio: 214 / 306; }
  /* Let the shadow fade out inside the row's 32px gutter, including during lift. */
  .melt { width: 100%; border-radius: 26px; overflow: hidden; isolation: isolate; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.16), 0 6px 14px -3px rgb(0 0 0 / 0.24); transition: translate 0.4s cubic-bezier(0.2, 0.9, 0.3, 1.3); }
  .melt:hover { translate: 0 -8px; }
  .melt .open { border-radius: inherit; overflow: hidden; height: 100%; position: relative; align-content: end; padding: 0 16px 16px; }
  /* The cover carries on below itself as blurred, darkened colour, so words always have a quiet ground. */
  .pool { position: absolute; z-index: -2; inset: -30px; background-size: cover; background-position: bottom; transform: scaleY(-1); filter: blur(22px) brightness(0.5) saturate(1.5); }
  /* On a phone a cover of a few dots, drawn large, is as soft without the work of a blur. */
  @media (max-width: 760px) { .melt { background: #000; } .pool { filter: none; opacity: 0.5; } }
  .melt .open > :global(span:first-of-type) { position: absolute; z-index: -1; inset: 0 0 auto; border-radius: 0; background: none; mask: linear-gradient(#000 58%, transparent 96%); transition: scale 0.6s cubic-bezier(0.2, 0.8, 0.2, 1); }
  .melt:hover .open > :global(span:first-of-type) { scale: 1.06; }
  .melt strong { font: 800 21px/0.94 var(--display); letter-spacing: -0.04em; text-transform: uppercase; white-space: normal; text-overflow: clip; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; margin: 0 44px 6px 0; padding: 0.18em 0.07em 0 0; }
  .melt .open > .dim { color: rgb(255 255 255 / 0.82); font-size: 13px; }
  .melt .play { top: auto; bottom: 14px; right: 14px; margin: 0; }
  article:not(.melt) .open strong { margin-top: 10px; font-weight: 600; }
  .play { position: absolute; right: 8px; top: 0; margin-top: calc(100% - 52px); width: 42px; height: 42px; opacity: 0; transform: translateY(6px); transition: opacity 0.15s, transform 0.15s; }
  article:hover .play, .play:focus-visible { opacity: 1; transform: none; }
</style>
