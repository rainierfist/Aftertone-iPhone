<script>
  // "Artist, album" in one row, each leading to its page. A small disc stands between them, level with the letters.
  import Swap from './Swap.svelte'
  import { visit } from '../lib/player.svelte.js'
  let { track } = $props()
</script>

<div class="by dim">
  <button class="link" title={track.artist} onclick={() => visit('artist', track)}><Swap text={track.artist} /></button>
  {#if track.album}<i></i><button class="link" title={track.album} onclick={() => visit('album', track)}><Swap text={track.album} /></button>{/if}
</div>

<style>
  .by { display: flex; align-items: center; min-width: 0; max-width: 100%; }
  /* Taller than the words, so a finger finds them. When room is short the album gives way first, down to a few letters. */
  button { flex: 0 1 auto; min-width: 0; padding: 0.55em 0; margin: -0.55em 0; }
  button:not(:last-child) { flex: none; max-width: calc(100% - min(7em, 45%)); }
  i { flex: none; width: 0.5em; height: 0.5em; margin: 0 0.55em; border-radius: 50%; background: radial-gradient(closest-side, transparent 27%, var(--accent) 36%); }
</style>
