<script>
  // The words beside the 3D player, as a list or in motion. In motion their light fills the whole view, while the
  // words themselves never leave their place.
  import { library } from '../lib/library.svelte.js'
  import { nav } from '../lib/nav.svelte.js'
  import { sheet } from '../lib/sheet.svelte.js'
  import { melt } from '../lib/motion.js'
  import Lyrics from './Lyrics.svelte'
  import Motion from './Motion.svelte'
  import Style from './Style.svelte'
  let { active = true } = $props()
  const words = sheet(() => active && !library.list)
  const moving = $derived(!library.list && !!words.lyrics?.synced)
  let place = $state(), w = $state(0), h = $state(0)
  const zone = $derived(place && w && h ? { x: place.offsetLeft, y: place.offsetTop, w, h } : null)
</script>

<div class="voice">
  <div class="place" bind:this={place} bind:clientWidth={w} bind:clientHeight={h}>
    {#if !moving}<div class="list" in:melt={{ ms: 320, delay: 80 }} out:melt={{ ms: 160 }}><Lyrics big {active} /></div>{/if}
  </div>
  {#if moving && zone && !nav.asleep}<div class="all" in:melt={{ ms: 420 }} out:melt={{ ms: 200 }}><Motion {words} visible={active} {zone} /></div>{/if}
  <div class="pick">{#if words.lyrics?.synced}<Style />{/if}</div>
</div>

<style>
  .voice { min-width: 0; min-height: 0; display: grid; grid-template: minmax(0, 1fr) 46px / minmax(0, 1fr); gap: 10px; }
  .place { min-width: 0; min-height: 0; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); }
  .all { position: absolute; z-index: -1; inset: 0; pointer-events: none; } /* of the whole view, over its picture */
  .list { grid-area: 1 / 1; min-width: 0; min-height: 0; }
  .pick { justify-self: center; }
</style>
