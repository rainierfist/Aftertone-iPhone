<script>
  // "Artist, album" in one row, each leading to its page. A small sound wave stands between them, level with the letters.
  import Swap from './Swap.svelte'
  import { visit, artistOf, albumOf } from '../lib/player.svelte.js'
  import { soon, toView } from '../lib/spotify.js'
  let { track } = $props()
</script>

<div class="by dim">
  <button class="link" title={track.artist} onclick={() => visit('artist', track)} {@attach soon(() => toView(artistOf(track)))}><Swap text={track.artist} /></button>
  {#if track.album}<svg viewBox="0 0 12 14" aria-hidden="true"><path d="M1.5 5v4M6 1v12M10.5 3.5v7" /></svg><button class="link" title={track.album} onclick={() => visit('album', track)} {@attach soon(() => toView(albumOf(track)))}><Swap text={track.album} /></button>{/if}
</div>

<style>
  .by { display: flex; align-items: center; min-width: 0; max-width: 100%; }
  /* Taller than the words, so a finger finds them. When room is short the album gives way first, down to a few letters. */
  button { flex: 0 1 auto; min-width: 0; padding: 0.55em 0; margin: -0.55em 0; }
  button:not(:last-child) { flex: none; max-width: calc(100% - min(7em, 45%)); }
  svg { flex: none; height: 0.84em; margin: 0 0.6em; fill: none; stroke: var(--accent); stroke-width: 2; stroke-linecap: round; }
</style>
