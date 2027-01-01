<script>
  // For the mouse: two arrows beside the heading of a row that goes on beyond the window.
  import Icon from './Icon.svelte'
  import { page } from '../lib/drag.js'
  import { tapLight } from '../lib/afterglow.js'
  let { row, about } = $props()
  let back = $state(false)
  let on = $state(false)
  $effect(() => {
    if (!row) return
    const look = () => { back = row.scrollLeft > 4; on = row.scrollLeft < row.scrollWidth - row.clientWidth - 4 }
    const size = new ResizeObserver(look)
    size.observe(row)
    row.addEventListener('scroll', look, { passive: true })
    const more = new MutationObserver(look)
    more.observe(row, { childList: true })
    look()
    return () => { size.disconnect(); more.disconnect(); row.removeEventListener('scroll', look) }
  })
  const turn = (e, way) => { tapLight(e); page(row, way) }
</script>

<span class={{ shown: back || on }}>
  <button class="icon" disabled={!back} onclick={(e) => turn(e, -1)} aria-label="Back in {about}"><Icon name="back" size={20} /></button>
  <button class="icon" disabled={!on} onclick={(e) => turn(e, 1)} aria-label="On in {about}"><Icon name="forward" size={20} /></button>
</span>

<style>
  span { display: none; gap: 6px; margin-left: auto; }
  @media (hover: hover) { .shown { display: flex; } }
  button { position: relative; width: 38px; height: 38px; background: var(--raise); color: var(--text); }
  button:disabled { opacity: 0.35; }
</style>
