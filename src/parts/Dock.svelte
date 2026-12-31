<script>
  import Icon from './Icon.svelte'
  import Case from './Case.svelte'
  import Swap from './Swap.svelte'
  import { afterglow } from '../lib/afterglow.js'
  import { glass } from '../lib/glass.js'
  import Wave from './Wave.svelte'
  import { player, current, toggle, next, previous, toggleShuffle, cycleRepeat, setVolume, visit } from '../lib/player.svelte.js'
  import { library, isLiked, toggleLike } from '../lib/library.svelte.js'
  import { nav, flip, showStage, openMenu } from '../lib/nav.svelte.js'
  import { clock } from '../lib/format.js'
  import { tunable } from '../lib/sound.svelte.js'
  import Badge from './Badge.svelte'
  let bar = $state()
  let art = $state()
  // The song has been found: light runs from its cover across the whole bar.
  $effect(() => { if (player.media) afterglow(bar, art) })
  let before = 0.8
  const track = $derived(current())
  const side = (name) => { if (nav.stage) { showStage(false); nav.side = name } else nav.side = nav.side === name ? null : name }
  const mute = () => { if (library.volume) { before = library.volume; setVolume(0) } else setVolume(before) }
</script>

<footer class={['glass frame', { pending: player.loading }]} bind:this={bar} {@attach glass}>
  <div class="song">
    {#if track}
      <button bind:this={art} onclick={() => showStage(!nav.stage)} aria-label={nav.stage ? 'Close full view' : 'Open full view'}><Case {track} size={58} spin={player.playing && !player.loading} out /></button>
      <div>
        <strong><Swap text={track.title} /></strong>
        <span class="who dim"><button class="clip link" onclick={() => visit('artist', track)}><Swap text={track.artist} /></button><Badge onclick={() => flip('sound')} /></span>
      </div>
      <button class={['icon', { on: isLiked(track) }]} onclick={(e) => { if (!isLiked(track)) afterglow(bar, e.currentTarget); toggleLike(track) }} aria-label={isLiked(track) ? 'Remove from liked songs' : 'Like'}><Icon name={isLiked(track) ? 'hearted' : 'heart'} /></button>
      <button class="icon" data-menu onclick={(e) => openMenu(e, track)} aria-label="More"><Icon name="more" /></button>
    {:else}<p class="dim">Pick a song to load the player</p>{/if}
  </div>
  <div class="controls">
    <button class="icon" disabled={!track} onclick={previous} aria-label="Previous"><Icon name="prev" size={22} /></button>
    <button class="play" disabled={!track} onclick={toggle} aria-label={player.playing ? 'Pause' : 'Play'}><Icon name={player.playing ? 'pause' : 'play'} size={24} /></button>
    <button class="icon" disabled={!track} onclick={() => next()} aria-label="Next"><Icon name="next" size={22} /></button>
  </div>
  <div class="line">
    <Wave />
    <div class="under dim">
      <span>{clock(player.time)}</span>
      {#if track && !player.media}<span>{player.loading ? 'Finding song…' : 'Not playable'}</span>{/if}
      <span>{clock(player.duration)}</span>
    </div>
  </div>
  <div class="tools">
    <button class={['icon', { on: player.shuffle }]} onclick={toggleShuffle} aria-label="Shuffle" aria-pressed={player.shuffle}><Icon name="shuffle" /></button>
    <button class={['icon repeat', { on: player.repeat !== 'off', one: player.repeat === 'one' }]} onclick={cycleRepeat} aria-label="Repeat: {player.repeat}"><Icon name="repeat" /></button>
    <button class={['icon', { on: nav.side === 'lyrics' && !nav.stage }]} onclick={() => side('lyrics')} aria-label="Lyrics"><Icon name="lyrics" /></button>
    <button class={['icon', { on: nav.side === 'queue' && !nav.stage }]} onclick={() => side('queue')} aria-label="Queue"><Icon name="queue" /></button>
    {#if tunable}<button class={['icon', { on: library.eq.on }]} onclick={() => flip('sound')} aria-label="Equalizer and quality" aria-expanded={nav.view.name === 'sound' && !nav.stage}><Icon name="sound" /></button>{/if}
    <button class="icon" onclick={mute} aria-label={library.volume ? 'Mute' : 'Unmute'}><Icon name={library.volume ? 'volume' : 'muted'} /></button>
    <input type="range" min="0" max="1" step="0.01" value={library.volume} oninput={(e) => setVolume(+e.target.value)} style:--v="{library.volume * 100}%" aria-label="Volume" />
  </div>
</footer>

<style>
  footer { position: absolute; z-index: 20; left: 16px; right: 16px; bottom: 16px; height: 90px; padding: 0 22px 0 16px; border-radius: 30px; display: grid; grid-template-columns: minmax(200px, 340px) auto minmax(120px, 1fr) auto; align-items: center; gap: 22px; }
  .song { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .song div { display: grid; justify-items: start; min-width: 0; flex: 1; }
  .song div > * { max-width: 100%; }
  .song p { padding-left: 10px; }
  .song .icon + .icon { margin-left: -12px; }
  .who { display: flex; align-items: center; }
  .who :global(.badge b) { font-size: 0.94em; }
  @media (max-width: 1240px) { .who :global(.badge) { display: none; } } /* a small window has room for the name alone */
  .song strong { font-size: 15px; font-weight: 700; }
  .controls { display: flex; align-items: center; gap: 8px; }
  .controls .icon { color: var(--text); width: 40px; height: 40px; }
  .line { min-width: 0; }
  .under { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; font-variant-numeric: tabular-nums; }
  .repeat { position: relative; }
  .one::after { content: '1'; position: absolute; right: 2px; top: 1px; font-size: 10px; font-weight: 800; }
  .tools { display: flex; align-items: center; gap: 2px; }
  input { appearance: none; width: 84px; height: 4px; border-radius: 9px; background: linear-gradient(90deg, var(--text) var(--v), var(--line) var(--v)); cursor: pointer; margin-left: 4px; }
  input::-webkit-slider-thumb { appearance: none; width: 14px; height: 14px; border-radius: 50%; background: var(--text); }
  @media (max-width: 1100px) {
    footer { grid-template-columns: minmax(250px, 340px) auto minmax(90px, 1fr) auto; gap: 16px; }
    .song [data-menu] { display: none; } /* it is on every row, and in the full player */
    input { width: 60px; }
  }
</style>
