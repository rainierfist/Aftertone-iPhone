<script>
  import { iphone } from '../lib/iphone.js'
  import Poster from './Poster.svelte'
  import Video from './Video.svelte'
  import { glass } from '../lib/glass.js'
  import Lyrics from './Lyrics.svelte'
  import Queue from './Queue.svelte'
  import Wave from './Wave.svelte'
  import Icon from './Icon.svelte'
  import Art from './Art.svelte'
  import Backdrop from './Backdrop.svelte'
  import { player, current, toggle, next, previous, toggleShuffle, cycleRepeat } from '../lib/player.svelte.js'
  import { library, isLiked, toggleLike } from '../lib/library.svelte.js'
  import { nav, go, openMenu, showStage } from '../lib/nav.svelte.js'
  import { desktop } from '../lib/api.svelte.js'
  import { claim, songLook } from '../lib/color.js'
  import { clock } from '../lib/format.js'
  import { calm } from '../lib/motion.js'
  let { open = true, shown = open } = $props() // `shown` starts the motion; on a phone it follows `open` by two frames
  const track = $derived(current() ?? library.history[0]) // the last song stands in while the player is prepared out of sight
  const album = $derived(track?.album && ![track.title, track.artist].includes(track.album) ? track.album : '')
  $effect(() => open && track && claim(songLook(track)))
  const deck = import('./Deck.svelte') // carries the 3D engine, so it loads only when needed
  let panel = $state('deck') // deck | video, and on a phone also lyrics | queue
  const flip = (to) => (panel = panel === to ? 'deck' : to)

  function slide(node) {
    let motion
    let visible = false
    $effect(() => {
      const showing = shown
      const kept = nav.phone ? 'visible' : 'hidden' // a phone keeps the closed player drawn, only fully clear, so opening it is pure motion
      const away = 'translate3d(0,44px,0)'
      const previous = visible ? getComputedStyle(node) : null
      const start = previous
        ? { opacity: previous.opacity, transform: previous.transform }
        : { opacity: 0, transform: away }
      motion?.cancel()
      node.style.visibility = showing || visible ? 'visible' : kept
      const end = { opacity: showing ? 1 : 0, transform: showing ? 'none' : away }
      node.style.opacity = String(end.opacity)
      node.style.transform = end.transform
      if (calm.matches || (!showing && !visible)) {
        visible = showing
        node.style.visibility = showing ? 'visible' : kept
        return
      }
      visible = true
      const current = motion = node.animate([start, end], {
        duration: showing ? 420 : 130,
        delay: previous || !showing ? 0 : nav.phone ? 90 : 50, // a phone's bars leave first
        fill: 'backwards',
        easing: showing ? 'cubic-bezier(.17,.8,.24,1)' : 'ease-out',
      })
      current.finished.then(() => {
        if (motion !== current) return
        visible = showing
        if (showing) return
        node.style.visibility = kept
        if (panel === 'video') panel = 'deck' // a video must not run on out of sight
      }, () => {})
    })
    return () => motion?.cancel()
  }
</script>

{#if track}
  <section class={{ phone: nav.phone, closed: !shown }} inert={!open && !nav.phone} aria-hidden={!open && nav.phone} {@attach slide}>
    {#if nav.phone}
      <header>
        <button class="icon" onclick={() => showStage(false)} aria-label="Close player"><Icon name="down" size={26} /></button>
        <span class="clip dim">{player.context}</span>
        <button class="icon" onclick={(e) => openMenu(e, track)} aria-label="More"><Icon name="more" size={24} /></button>
      </header>
      <div class="view">
        {#if panel === 'lyrics'}<Lyrics big active={open} />{:else if panel === 'queue'}<Queue />{:else if panel === 'video'}<Video />{:else}{#await deck then { default: Deck }}<Deck idle={track} active={open} />{/await}{/if}
      </div>
      <div class="title">
        {#if panel === 'lyrics' || panel === 'queue'}<Art {track} size={48} />{/if}
        <div>
          <strong class="clip">{track.title}</strong>
          {#if track.artistId}<button class="clip dim" onclick={() => go('artist', { id: track.artistId })}>{track.artist}</button>{:else}<span class="clip dim">{track.artist}</span>{/if}
          {#if album && panel === 'deck'}<span class="album dim"><Icon name="disc" size={14} /><span class="clip">{album}</span></span>{/if}
        </div>
        <button class={['icon like', { on: isLiked(track) }]} onclick={() => toggleLike(track)} aria-label={isLiked(track) ? 'Remove from liked songs' : 'Like'}><Icon name={isLiked(track) ? 'hearted' : 'heart'} size={26} /></button>
      </div>
      <Wave />
      <div class="times dim"><span>{clock(player.time)}</span><span class="clip">{!player.media && player.loading ? 'Finding song…' : ''}</span><span>{clock(player.duration)}</span></div>
      <div class="controls">
        <button class={['icon', { on: player.shuffle }]} onclick={toggleShuffle} aria-label="Shuffle" aria-pressed={player.shuffle}><Icon name="shuffle" size={22} /></button>
        <button class="icon" onclick={previous} aria-label="Previous"><Icon name="prev" size={32} /></button>
        <button class="play" onclick={toggle} aria-label={player.playing ? 'Pause' : 'Play'}><Icon name={player.playing ? 'pause' : 'play'} size={34} /></button>
        <button class="icon" onclick={() => next()} aria-label="Next"><Icon name="next" size={32} /></button>
        <button class={['icon repeat', { on: player.repeat !== 'off', one: player.repeat === 'one' }]} onclick={cycleRepeat} aria-label="Repeat: {player.repeat}"><Icon name="repeat" size={22} /></button>
      </div>
      <div class="panels">
        <button class={['pill', { on: panel === 'lyrics' }]} onclick={() => flip('lyrics')}>Lyrics</button>
        {#if !iphone}<button class={['pill', { on: panel === 'video' }]} onclick={() => flip('video')}>Video</button>{/if}
        <button class={['pill', { on: panel === 'queue' }]} onclick={() => flip('queue')}>Up next</button>
      </div>
    {:else}
      {#if desktop}<div class="grip" data-tauri-drag-region></div>{/if}
      {#if panel === 'video'}<Video />
      {:else}
        <Backdrop tracks={[track]} low />
        <div class="cover">
          <div class="object">{#await deck then { default: Deck }}<Deck idle={track} active={open} />{/await}</div>
          <Poster text={track.title} tall={92} />
          <p class="dim">{track.artist}</p>
          {#if album}<p class="album dim"><Icon name="disc" size={17} /><span class="clip">{album}</span></p>{/if}
        </div>
        <Lyrics big active={open} />
      {/if}
      <div class="modes" {@attach glass}>
        <button class={{ on: panel === 'deck' }} aria-pressed={panel === 'deck'} onclick={() => (panel = 'deck')}>Player</button>
        <button class={{ on: panel === 'video' }} aria-pressed={panel === 'video'} onclick={() => (panel = 'video')}>Video</button>
        <button class="shut" onclick={() => showStage(false)} aria-label="Close full view"><Icon name="down" size={20} /></button>
      </div>
    {/if}
  </section>
{/if}

<style>
  section { position: absolute; inset: 0; z-index: 10; padding: 84px 44px 124px; display: grid; grid-template-columns: minmax(0, 11fr) minmax(0, 9fr); gap: 3vw; overflow: hidden; visibility: hidden; }
  .closed { pointer-events: none; }
  section > :global(.back) { height: 100%; }
  .cover { display: flex; flex-direction: column; min-height: 0; min-width: 0; justify-content: center; }
  .object { flex: 1; min-height: 0; margin: 0 -24px 4px -44px; }
  .cover p { margin-top: 10px; font-size: 17px; font-weight: 550; }
  /* The album has a row and a sign of its own, so it never reads as one more artist. */
  .album { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .album :global(svg) { flex: none; }
  .cover .album { margin-top: 5px; font-size: 15px; font-weight: 500; }
  .grip { position: absolute; z-index: 20; inset: 0 0 auto; height: 66px; }
  .modes { position: absolute; top: 14px; right: 168px; display: flex; gap: 2px; height: 46px; padding: 5px; border-radius: 23px; z-index: 21; }
  .modes button { padding: 0 16px; border-radius: 18px; font-weight: 650; }
  .modes button:hover { background: var(--hover); }
  .modes .on { background: var(--text) !important; color: var(--bg); }
  .modes .shut { padding: 0 9px; }

  .phone { will-change: transform, opacity; z-index: 30; padding: calc(env(safe-area-inset-top) + 8px) 22px calc(env(safe-area-inset-bottom) + 14px); grid-template: auto minmax(0, 1fr) auto auto auto auto auto / minmax(0, 1fr); gap: 0; }
  .phone header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 -10px; }
  .phone header .icon { width: 44px; height: 44px; color: var(--text); }
  .view { min-height: 0; margin: 0 -14px 10px; }
  .title { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
  .title div { display: grid; flex: 1; min-width: 0; justify-items: start; }
  .title div > * { max-width: 100%; }
  .title strong { font: 800 25px/1 var(--display); letter-spacing: -0.045em; text-transform: uppercase; color: var(--ink); padding-bottom: 3px; }
  .title .icon { width: 44px; height: 44px; }
  .title .album { gap: 6px; margin-top: 2px; font-size: 13px; }
  .times { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; font-variant-numeric: tabular-nums; margin-top: 4px; }
  .controls { display: flex; align-items: center; justify-content: space-between; margin: 10px -6px 14px; }
  .controls .icon { width: 48px; height: 48px; color: var(--text); }
  .controls .icon.on { color: var(--accent); }
  .controls .play { width: 72px; height: 72px; }
  .repeat { position: relative; }
  .one::after { content: '1'; position: absolute; right: 7px; top: 7px; font-size: 11px; font-weight: 800; }
  .panels { display: flex; justify-content: center; gap: 10px; }
  .panels .pill { min-height: 44px; padding: 0 18px; }
</style>
