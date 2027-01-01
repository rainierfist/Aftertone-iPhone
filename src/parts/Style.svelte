<script>
  // How the lyrics are shown: as a plain list, or in motion.
  import { library, save } from '../lib/library.svelte.js'
  import { tapLight } from '../lib/afterglow.js'
  import Choice from './Choice.svelte'
  const pick = (e, key) => { tapLight(e); library.list = key === 'normal'; save() }
</script>

<div class="style"><Choice options={{ normal: 'Normal', motion: 'Motion' }} value={library.list ? 'normal' : 'motion'} {pick} label="Lyrics" /></div>

<style>
  .style { width: 196px; }
  .style :global(.choice) { background: rgb(0 0 0 / 0.38); }
  .style :global(button) { min-height: 36px; font-size: 14px; overflow: hidden; }
</style>
