<script>
  import { invoke } from '../lib/api.svelte.js'
  import Icon from './Icon.svelte'
  import Art from './Art.svelte'
  import { current, player, useVersion } from '../lib/player.svelte.js'
  import { clock } from '../lib/format.js'
  import { calm } from '../lib/motion.js'
  let { close } = $props()
  const track = current()
  const query = `${track.artist} ${track.title}`
  const sources = { ytmusic: 'YouTube Music', youtube: 'YouTube', soundcloud: 'SoundCloud' }
  const page = (t) => (t.id.startsWith('yt:') ? `https://www.youtube.com/watch?v=${t.id.slice(3)}` : t.id.slice(4))
  const searches = Object.entries(sources).map(([id, name]) => ({ name, found: invoke('search_source', { source: id, query }) }))
  let dialog = $state()
  $effect(() => dialog.showModal())
  const leave = () => ({ duration: calm.matches ? 0 : 200, css: (t, u) => `opacity: ${t}; --veil: ${t}; translate: 0 ${u * 10}px` })
</script>

<dialog bind:this={dialog} out:leave oncancel={(e) => { e.preventDefault(); close() }} onclick={(e) => e.target === dialog && close()}>
  <header>
    <div><h2>Choose a version</h2><p class="dim">{track.title} is playing from {player.media?.source ?? 'nowhere yet'}.</p></div>
    <button class="icon" onclick={() => close()} aria-label="Close"><Icon name="close" /></button>
  </header>
  {#if track.pin}<button class="pill" onclick={() => { useVersion(null); close() }}>Go back to the automatic match</button>{/if}
  {#each searches as s}
    <h3>{s.name}</h3>
    {#await s.found}
      <p class="dim">Searching…</p>
    {:then list}
      {#each list.slice(0, 5) as t (t.id)}
        <button class="row" onclick={() => { useVersion(page(t)); close() }}>
          <Art track={t} />
          <span><strong class="clip">{t.title}</strong><small class="clip dim">{t.artist}</small></span>
          <small class="dim">{clock(t.duration)}</small>
        </button>
      {:else}<p class="dim">Nothing found here.</p>{/each}
    {:catch e}<p class="dim">{e}</p>{/await}
  {/each}
</dialog>

<style>
  dialog { margin: auto; width: min(560px, 90vw); max-height: 78vh; padding: 24px; border: 0; border-radius: 16px; background: var(--solid); color: var(--text); overflow-y: auto; }
  dialog::backdrop { background: rgb(0 0 0 / calc(0.6 * var(--veil))); animation: veil 0.28s; }
  @keyframes veil { from { opacity: 0; } }
  header { display: flex; justify-content: space-between; margin-bottom: 12px; }
  header p { margin-top: 6px; }
  .pill { background: var(--hover); }
  h3 { font-size: 14px; font-weight: 650; margin: 20px 0 6px; }
  .row { display: flex; gap: 12px; align-items: center; width: calc(100% + 16px); margin: 0 -8px; padding: 6px 8px; border-radius: 8px; }
  .row:hover { background: var(--hover); }
  .row span { display: grid; flex: 1; min-width: 0; }
  strong { font-weight: 550; }
</style>
