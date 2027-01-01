<script>
  import { iphone } from '../lib/iphone.js'
  import Renewal from '../parts/Renewal.svelte'
  import { tunable, isSignature, trial, LEVELS } from '../lib/sound.svelte.js'
  import Icon from '../parts/Icon.svelte'
  import Case from '../parts/Case.svelte'
  import { go } from '../lib/nav.svelte.js'
  import { library, local, createPlaylist } from '../lib/library.svelte.js'
  import Import from '../parts/Import.svelte'
  import Backdrop from '../parts/Backdrop.svelte'
  import { total, maker } from '../lib/format.js'
  import { fold, melt, shift, giveWay } from '../lib/motion.js'
  let bring = $state(false)
  const fixed = $derived([['liked', 'Liked songs', 'heart', library.liked], ['history', 'Recently played', 'clock', library.history], ['files', iphone ? 'Downloads and files' : 'Files on your PC', 'folder', local.tracks]])
</script>

<div class="page">
  <Backdrop look={{ hue: 128 }} figure={0} tag={bring || library.playlists.length ? '' : 'For crate diggers.'} />
  <h1>Library</h1>
  <div class="grid four">
  {#each fixed as [view, label, icon, tracks]}
    <button class="row" onclick={() => go(view)}><i><Icon name={icon} size={24} /></i><span><strong>{label}</strong><small class="dim">{total(tracks)}</small></span></button>
  {/each}
  {#if tunable}<button class="row" onclick={() => go('sound')}><i><Icon name="sound" size={24} /></i><span><strong>Settings</strong><small class="dim">{trial.on ? 'Equalizer: not saved yet' : library.eq.on ? `Equalizer: ${isSignature(library.eq.bands) ? 'Signature' : 'yours'}` : 'Equalizer off'} · {LEVELS[iphone ? library.quality.wifi : library.quality.pc]}</small>{#if iphone}<Renewal brief />{/if}</span></button>{/if}
  </div>
  <header><h2>Playlists</h2><button class="icon" onclick={() => go('mine', { id: createPlaylist('New playlist').id })} aria-label="New playlist"><Icon name="plus" size={24} /></button><button class={['pill', { on: bring }]} onclick={() => (bring = !bring)} aria-expanded={bring}>Import playlists</button></header>
  {#if bring}<div class="room" transition:fold><Import /></div>{/if}
  <div class="grid">
  {#each library.playlists as p (p.id)}
    <button class="row" onclick={() => go('mine', { id: p.id })} animate:shift in:melt out:melt={{ ms: 200, grow: 0.94 }}><Case url={p.cover || p.art} track={p.cover || p.art ? null : p.tracks[0]} size={64} /><span><strong class="clip">{p.title}</strong><small class="dim">{total(p.tracks)}{p.subtitle && maker(p.subtitle) === p.subtitle ? ` · ${p.subtitle}` : ''}</small></span></button>
  {:else}
    <p class="dim" in:melt={{ delay: 160 }} out:giveWay>Import a playlist from Spotify or another music app, or start a new one.</p>
  {/each}
  </div>
</div>

<style>
  h1 { font-size: clamp(56px, 9vw, 128px); margin-bottom: 26px; }
  header { display: flex; gap: 10px; align-items: center; margin: 40px 0 14px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
  .four { max-width: 660px; grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr)); } /* beside the figure, not over its face */
  .row { display: flex; align-items: center; gap: 16px; min-width: 0; padding: 14px; border-radius: 18px; background: oklch(from var(--solid) calc(l + 0.03) c h / 0.86); transition: background 0.2s; }
  .row:hover { background: oklch(from var(--solid) calc(l + 0.1) c h / 0.9); }
  .row i { display: grid; place-items: center; width: 64px; height: 64px; border-radius: 50%; background: var(--accent); color: var(--on-accent); flex: none; }
  .row span { display: grid; min-width: 0; }
  .room { display: grid; }
  strong { font-size: 16px; font-weight: 650; }
</style>
