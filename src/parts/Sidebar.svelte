<script>
  import Icon from './Icon.svelte'
  import Art from './Art.svelte'
  import { glass } from '../lib/glass.js'
  import { nav, go, home } from '../lib/nav.svelte.js'
  import { library } from '../lib/library.svelte.js'
  const items = $derived([['home', 'Home', 'home'], ...(nav.phone ? [['search', 'Search', 'search']] : []), ['library', 'Library', 'list'], ['liked', 'Liked', 'heart'], ...(nav.phone ? [] : [['phone', 'iPhone', 'phone']])])
  const open = (view) => (view === 'home' ? home() : go(view, view === 'search' ? { q: '', source: 'all' } : {}))
</script>

<nav {@attach glass}>
  {#each items as [view, label, icon]}
    <button class={{ on: nav.view.name === view }} onclick={() => open(view)}><Icon name={icon} size={22} />{label}</button>
  {/each}
  {#if library.playlists.length}<hr />{/if}
  {#each library.playlists.slice(0, 4) as p (p.id)}
    <button class={['list', { on: nav.view.name === 'mine' && nav.view.id === p.id }]} onclick={() => go('mine', { id: p.id })} aria-label={p.title} title={p.title}><Art url={p.art} track={p.art ? null : p.tracks[0]} size={42} /></button>
  {/each}
</nav>

<style>
  nav { position: absolute; z-index: 18; left: 16px; top: calc(50% - 25px); translate: 0 -50%; width: 80px; padding: 8px; border-radius: 28px; display: grid; gap: 4px; justify-items: center; }
  button { display: grid; justify-items: center; align-content: center; gap: 5px; width: 64px; height: 60px; border-radius: 20px; font-size: 12px; font-weight: 600; color: var(--dim); transition: background 0.2s, color 0.2s; }
  button:hover { color: var(--text); background: var(--raise); }
  .on { position: relative; color: var(--text); background: none !important; }
  .on::before { content: ''; position: absolute; z-index: -1; inset: 6px 8px 14px; border-radius: 50%; background: conic-gradient(var(--g1), var(--g2), var(--g3), var(--g1)); filter: blur(13px); opacity: 0.9; animation: pop 0.5s; }
  .list.on::before { display: none; }
  hr { width: 32px; border: 0; border-top: 1px solid var(--line); margin: 4px 0; }
  .list { width: 52px; height: 52px; border-radius: 14px; }
  .list.on { background: none !important; box-shadow: 0 0 0 2px var(--accent); }
  .list :global(span) { border-radius: 10px; }
  @media (max-height: 720px) { .list, hr { display: none; } }
</style>
