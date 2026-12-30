<script>
  // Said after the artist while a song plays from a copy that keeps every bit of the recording, and only then. The
  // open player says it with the sticker on the jewel case (Deck.svelte). With `onclick` it is a button.
  import { player } from '../lib/player.svelte.js'
  import { made } from '../lib/sound.svelte.js'
  import { calm } from '../lib/motion.js'
  import { cubicOut } from 'svelte/easing'
  let { onclick } = $props()
  const widen = (node) => { const w = node.offsetWidth; return { duration: calm.matches ? 0 : 380, easing: cubicOut, css: (t) => `width: ${t * w}px; opacity: ${t}; overflow: clip` } }
</script>

{#if player.media?.lossless}
  <svelte:element this={onclick ? 'button' : 'span'} class="badge" {onclick} title={made(player.media)} transition:widen><svg viewBox="0 0 12 14" aria-hidden="true"><path d="M1.5 5v4M6 1v12M10.5 3.5v7" /></svg><b>Lossless</b></svelte:element>
{/if}

<style>
  .badge { display: inline-flex; align-items: center; flex: none; white-space: nowrap; }
  svg { flex: none; height: 0.84em; margin: 0 0.6em; fill: none; stroke: var(--accent); stroke-width: 2; stroke-linecap: round; }
  b { font-weight: 650; background: linear-gradient(100deg, var(--g1), var(--g2) 38%, #fff 58%, var(--g3)); background-clip: text; color: transparent; }
</style>
