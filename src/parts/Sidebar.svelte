<script>
  import Icon from './Icon.svelte'
  import { tabWave } from '../lib/afterglow.js'
  import Art from './Art.svelte'
  import { glass } from '../lib/glass.js'
  import { nav, open, drawn } from '../lib/nav.svelte.js'
  import { fold } from '../lib/motion.js'
  import { library } from '../lib/library.svelte.js'
  import { tunable } from '../lib/sound.svelte.js'
  const items = $derived([['home', 'Home', 'home'], ...(nav.phone ? [['search', 'Search', 'search']] : []), ['library', 'Library', 'list'], ['liked', 'Liked', 'heart'], ...(tunable ? [['sound', 'Settings', 'sound']] : []), ...(nav.phone ? [] : [['phone', 'iPhone', 'phone']])])
  // The light starts first; the page, which is heavier, follows two frames later.
  function press(e, view, params) {
    tabWave(e)
    drawn(() => open(view, params))
  }
</script>

<nav class="frame" {@attach glass}>
  {#each items as [view, label, icon]}
    <button class={{ on: nav.view.name === view }} onclick={(e) => press(e, view, view === 'search' ? { q: '', source: 'all' } : {})}><Icon name={icon} size={22} />{label}</button>
  {/each}
  {#if library.playlists.length}<hr transition:fold />{/if}
  {#each library.playlists.slice(0, 4) as p (p.id)}
    <button class={['list', { on: nav.view.name === 'mine' && nav.view.id === p.id }]} onclick={(e) => press(e, 'mine', { id: p.id })} aria-label={p.title} title={p.title} transition:fold><Art url={p.cover || p.art} track={p.cover || p.art ? null : p.tracks[0]} size={42} /></button>
  {/each}
</nav>

<style>
  nav { position: absolute; z-index: 18; left: 16px; top: calc(50% - 25px); translate: 0 -50%; width: 80px; padding: 8px; border-radius: 28px; display: grid; gap: 4px; justify-items: center; }
  button { display: grid; justify-items: center; align-content: center; gap: 5px; width: 64px; height: 60px; border-radius: 20px; font-size: 12px; font-weight: 600; color: var(--dim); transition: background 0.2s, color 0.2s; }
  button:hover { color: var(--text); background: var(--raise); }
  .on { position: relative; color: var(--text); background: none !important; }
  button { position: relative; }
  hr { width: 32px; border: 0; border-top: 1px solid var(--line); margin: 4px 0; }
  .list { width: 52px; height: 52px; border-radius: 14px; }
  .list.on { background: none !important; box-shadow: 0 0 0 2px var(--accent); }
  .list :global(span) { border-radius: 10px; }
  @media (max-height: 720px) { .list, hr { display: none; } }
</style>
