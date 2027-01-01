<script>
  // Lets the listener choose the picture behind an artist: one of the services' photos, or any image address.
  import { invoke } from '../lib/api.svelte.js'
  import { library, save, toast } from '../lib/library.svelte.js'
  import { sized } from '../lib/format.js'
  import { picked, trim } from '../lib/pictures.js'
  let { name, art = '' } = $props()
  let link = $state('')
  const key = $derived(name.toLowerCase())
  const others = $derived(invoke('more_photos', { name }).catch(() => []))

  function choose(url) {
    if (url) library.photos[key] = url
    else delete library.photos[key]
    save()
  }
  async function paste(e) {
    e.preventDefault()
    const img = new Image()
    img.src = link.trim()
    try { await img.decode() } catch { return toast('That address is not a picture. Open the image by itself, then copy its address.') }
    choose(img.src)
    link = ''
  }
</script>

<div class="pictures">
  {#if key === 'drake'}<small>Drake Summer Sixteen Tour © The Come Up Show · Wikimedia Commons · CC BY 2.0 · creativecommons.org/licenses/by/2.0/</small>{/if}
  <div>
    <button class={['pill', { on: !library.photos[key] }]} onclick={() => choose('')}>Automatic</button>
    {#await others then list}
      {#each [...picked(name), art, ...list].filter(Boolean) as url}
        <button class={['shot', { on: library.photos[key] === url }]} onclick={() => choose(url)} aria-label="Use this picture"><img src={sized(url, 250)} alt="" {@attach trim(url, 250)} /></button>
      {/each}
    {/await}
  </div>
  <form onsubmit={paste}>
    <input type="url" bind:value={link} placeholder="Or paste an image address" aria-label="Image address" />
    <button class="pill" disabled={!link.trim()}>Use</button>
  </form>
</div>

<style>
  .pictures { display: grid; gap: 12px; width: fit-content; max-width: 100%; margin-bottom: 18px; padding: 14px; border-radius: 20px; background: oklch(from var(--solid) calc(l + 0.03) c h / 0.92); }
  .pictures > div { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  .shot { width: 76px; height: 76px; border-radius: 14px; overflow: hidden; }
  .shot img { width: 100%; height: 100%; object-fit: cover; }
  .shot.on { outline: 3px solid var(--accent); outline-offset: 2px; }
  form { display: flex; gap: 10px; }
  input { flex: 1; min-width: 0; padding: 9px 16px; border: 0; border-radius: 99px; background: var(--raise); color: var(--text); user-select: text; }
  input::placeholder { color: var(--dim); }
</style>
