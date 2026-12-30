<script>
  import Icon from './Icon.svelte'
  import Case from './Case.svelte'
  import Swap from './Swap.svelte'
  import Badge from './Badge.svelte'
  import { afterglow, tabWave } from '../lib/afterglow.js'
  import { glass } from '../lib/glass.js'
  import { fold } from '../lib/motion.js'
  import { player, current, toggle, next, seek } from '../lib/player.svelte.js'
  import { nav, go, showStage, drawn } from '../lib/nav.svelte.js'
  let bar = $state()
  $effect(() => { if (player.media) afterglow(bar) })
  const track = $derived(current())
  let preview = $state(null)
  const position = $derived(preview ?? player.time)
  function commit(value) {
    seek(Number(value))
    preview = null
  }
  const tabs = [['home', 'Home', 'home'], ['search', 'Search', 'search'], ['library', 'Library', 'list']]
  // The light starts first; the page, which is heavier, follows two frames later.
  function press(e, view) {
    tabWave(e)
    if (nav.view.name !== view) drawn(() => go(view, view === 'search' ? { q: '', source: 'all' } : {}))
  }
  const on = (view) => nav.view.name === view || (view === 'library' && ['liked', 'history', 'files', 'mine', 'sound'].includes(nav.view.name))
</script>

<footer class={['glass', { pending: player.loading }]} bind:this={bar} {@attach glass}>
  {#if track}
    <div class="mini" transition:fold style:--done={player.duration ? position / player.duration : 0}>
      <button class="open" onclick={() => showStage(true)} aria-label="Open player">
        <Case {track} size={44} spin={player.playing && !player.loading} out />
        <span><strong><Swap text={track.title} /></strong><small class="dim"><Swap text={player.loading ? 'Finding song…' : track.artist} /><Badge /></small></span>
      </button>
      <button class="icon" onclick={toggle} aria-label={player.playing ? 'Pause' : 'Play'}><Icon name={player.playing ? 'pause' : 'play'} size={26} /></button>
      <button class="icon" onclick={() => next()} aria-label="Next"><Icon name="next" size={24} /></button>
      <input type="range" min="0" max={player.duration || 1} step="0.1" value={position}
        disabled={!player.media || !player.duration} aria-label="Seek in song"
        oninput={e => preview = e.currentTarget.valueAsNumber}
        onchange={e => commit(e.currentTarget.value)}
        onpointercancel={() => preview = null} onblur={() => preview = null} />
    </div>
  {/if}
  <nav>
    {#each tabs as [view, label, icon]}
      <button class={{ on: on(view) }} onclick={(e) => press(e, view)}><Icon name={icon} size={23} />{label}</button>
    {/each}
  </nav>
</footer>

<style>
  footer { position: absolute; z-index: 20; left: 10px; right: 10px; bottom: max(10px, calc(env(safe-area-inset-bottom) - 8px)); border-radius: 30px; padding: 4px 0; }
  .mini { position: relative; display: flex; align-items: center; margin: 0 14px; padding: 8px 0; }
  .mini input { position: absolute; z-index: 3; left: 0; bottom: -13px; width: 100%; height: 30px; opacity: 0; margin: 0; touch-action: none; cursor: pointer; }
  .mini:has(input:active)::after, .mini:has(input:focus-visible)::after { height: 5px; }
  .mini::before { content: ''; position: absolute; inset: auto 0 0; height: 2px; background: var(--line); }
  .mini::after { content: ''; position: absolute; inset: auto 0 0; height: 2px; border-radius: 2px; background: var(--accent); transform-origin: left; transform: scaleX(var(--done)); }
  .open { display: flex; align-items: center; gap: 11px; flex: 1; min-width: 0; }
  .open span { display: grid; min-width: 0; }
  strong { font-weight: 650; }
  small { display: flex; align-items: center; min-width: 0; font-size: 13px; }
  .mini .icon { width: 44px; height: 44px; color: var(--text); }
  nav { display: grid; grid-template-columns: repeat(3, 1fr); padding: 4px 0 2px; }
  nav button { display: grid; justify-items: center; gap: 2px; min-height: 48px; align-content: center; font-size: 11px; font-weight: 600; color: var(--dim); }
  nav .on { color: var(--text); }
  nav :global(svg) { position: relative; }
  nav button { position: relative; border-radius: 24px; margin: 0 5px; transition: color 180ms; }
</style>
