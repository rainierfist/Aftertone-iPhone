<script>
  import Poster from './Poster.svelte'
  import Motion from './Motion.svelte'
  import Style from './Style.svelte'
  import Video from './Video.svelte'
  import { glass } from '../lib/glass.js'
  import Lyrics from './Lyrics.svelte'
  import Voice from './Voice.svelte'
  import Queue from './Queue.svelte'
  import Wave from './Wave.svelte'
  import Icon from './Icon.svelte'
  import By from './By.svelte'
  import Art from './Art.svelte'
  import Backdrop from './Backdrop.svelte'
  import { player, current, toggle, next, previous, toggleShuffle, cycleRepeat } from '../lib/player.svelte.js'
  import { library, isLiked, toggleLike } from '../lib/library.svelte.js'
  import { sheet } from '../lib/sheet.svelte.js'
  import { nav, openMenu, showStage } from '../lib/nav.svelte.js'
  import { desktop } from '../lib/api.svelte.js'
  import { claim, songLook } from '../lib/color.js'
  import { clock } from '../lib/format.js'
  import { calm, melt } from '../lib/motion.js'
  import { cubicOut } from 'svelte/easing'
  let { open = true, shown = open } = $props() // `shown` starts the motion; on a phone it follows `open` by two frames
  const track = $derived(current() ?? library.history[0]) // the last song stands in while the player is prepared out of sight
  // The song's colours are worn while the player is open. A phone changes colour in one step, so it does that halfway,
  // when one side is gone and the other is not there yet.
  let worn = $state(false)
  $effect(() => {
    if (!nav.phone || calm.matches) return void (worn = open)
    const on = shown
    const t = setTimeout(() => (worn = on), 100)
    return () => clearTimeout(t)
  })
  $effect(() => worn && track && claim(songLook(track)))
  const deck = import('./Deck.svelte') // carries the 3D engine, so it loads only when needed
  const panel = $derived(nav.panel) // deck | video, and on a phone also lyrics | queue
  let view = $state(), viewW = $state(0), viewH = $state(0)
  const room = $derived(view && viewW && viewH ? { x: view.offsetLeft, y: view.offsetTop, w: viewW, h: viewH } : null) // where the words have room
  const words = sheet(() => open && nav.phone && panel === 'lyrics' && !library.list)
  const moving = $derived(panel === 'lyrics' && !library.list && !!words.lyrics?.synced)
  const flip = (to) => (nav.panel = panel === to ? 'deck' : to)

  // The small cover beside the title makes its own room.
  const widen = (node) => ({ duration: calm.matches ? 0 : 300, easing: cubicOut, css: (t) => `width: ${t * 48}px; margin-right: ${(t - 1) * 12}px; opacity: ${t}; overflow: clip` })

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
        if (nav.panel === 'video') nav.panel = 'deck' // a video must not run on out of sight
      }, () => {})
    })
    return () => motion?.cancel()
  }
</script>

{#if track}
  <section class={{ phone: nav.phone, closed: !shown }} inert={!open && !nav.phone} aria-hidden={!open && nav.phone} {@attach slide}>
    {#if nav.phone}
      <!-- On a phone the picture starts at the upper edge of the screen and dissolves behind the controls. -->
      {#if room && moving}<div class="sky" style:height="{room.y + room.h + 96}px" in:melt|global={{ ms: 380, delay: 60 }} out:melt|global={{ ms: 200 }}><Backdrop tracks={[track]} low />{#if !nav.asleep}<Motion {words} visible={open} zone={{ ...room, h: room.h - 56 }} />{/if}</div>{/if}
      <header>
        <button class="icon" onclick={() => showStage(false)} aria-label="Close player"><Icon name="down" size={26} /></button>
        <span class="clip dim">{player.context}</span>
        <button class="icon" data-menu onclick={(e) => openMenu(e, track)} aria-label="More"><Icon name="more" size={24} /></button>
      </header>
      <div class="view" bind:this={view} bind:clientWidth={viewW} bind:clientHeight={viewH}>
        <!-- The disc player stays ready beneath the other views, so each of them only fades over it. -->
        <div class={['pane', { away: panel !== 'deck' }]}>{#await deck then { default: Deck }}{#if !nav.asleep}<Deck idle={track} active={open && panel === 'deck'} />{/if}{/await}</div>
        {#key panel}
          {#if panel !== 'deck'}<div class="pane" in:melt|global={{ ms: 280, delay: 60 }} out:melt|global={{ ms: 160 }}>
            {#if panel === 'lyrics'}{#key moving}<div class="sung" in:melt={{ ms: 260 }} out:melt={{ ms: 160 }}>{#if !moving}<Lyrics big active={open} />{/if}</div>{/key}
              <div class="pick">{#if words.lyrics?.synced}<Style />{/if}</div>
            {:else if panel === 'queue'}<Queue />
            {:else if !nav.asleep}<Video active={open} />{/if}
          </div>{/if}
        {/key}
      </div>
      <div class="title">
        {#if panel !== 'deck'}<div class="small" transition:widen><Art {track} size={48} /></div>{/if}
        <div class="name">
          <strong class="clip">{track.title}</strong>
          <By {track} />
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
        <button class={['pill', { on: panel === 'video' }]} onclick={() => flip('video')}>Video</button>
        <button class={['pill', { on: panel === 'queue' }]} onclick={() => flip('queue')}>Up next</button>
      </div>
    {:else}
      {#if desktop}<div class="grip" data-tauri-drag-region></div>{/if}
      <div class={['base', { off: panel === 'video' }]} inert={panel === 'video'}>
        <Backdrop tracks={[track]} low />
        <div class="cover">
          <div class="object">{#await deck then { default: Deck }}{#if !nav.asleep}<Deck idle={track} active={open && panel === 'deck'} />{/if}{/await}</div>
          <Poster text={track.title} tall={92} />
          <div class="names"><By {track} /></div>
        </div>
        <Voice active={open && panel === 'deck'} />
      </div>
      {#if panel === 'video' && !nav.asleep}<div class="film" transition:melt={{ ms: 320 }}><Video active={open} /></div>{/if}
      <div class={['modes', { dark: nav.dark }]} {@attach glass}>
        <button class={{ on: panel === 'deck' }} aria-pressed={panel === 'deck'} onclick={() => (nav.panel = 'deck')}>Player</button>
        <button class={{ on: panel === 'video' }} aria-pressed={panel === 'video'} onclick={() => (nav.panel = 'video')}>Video</button>
        <button class="shut" onclick={() => showStage(false)} aria-label="Close full view"><Icon name="down" size={20} /></button>
      </div>
    {/if}
  </section>
{/if}

<style>
  section { position: absolute; inset: 0; z-index: 10; padding: 84px 44px 124px; display: grid; grid-template-columns: minmax(0, 11fr) minmax(0, 9fr); gap: 3vw; overflow: hidden; visibility: hidden; }
  .closed { pointer-events: none; }
  .base { display: contents; }
  /* The video comes in place of the player. The picture behind them stays. */
  .base > :global(:not(.back)) { transition: opacity 0.32s, visibility 0.32s; }
  .off > :global(:not(.back)) { opacity: 0; visibility: hidden; }
  .film { position: absolute; inset: 0; }
  section > .base > :global(.back) { height: 100%; }
  .cover { display: flex; flex-direction: column; min-height: 0; min-width: 0; justify-content: center; }
  .object { flex: 1; min-height: 0; margin: 0 -24px 4px -44px; }
  .names { margin-top: 10px; font-size: 17px; font-weight: 550; }
  .grip { position: absolute; z-index: 20; inset: 0 0 auto; height: 66px; }
  .modes { position: absolute; top: 14px; right: 168px; display: flex; gap: 2px; height: 46px; padding: 5px; border-radius: 23px; z-index: 21; }
  .modes { transition: opacity 0.5s; }
  .modes.dark { opacity: 0; transition-duration: 1.2s; }
  .modes button { transition: background 0.2s, color 0.2s; padding: 0 16px; border-radius: 18px; font-weight: 650; }
  .modes button:hover { background: var(--hover); }
  .modes .on { background: var(--text) !important; color: var(--bg); }
  .modes .shut { padding: 0 9px; }

  .phone { will-change: transform, opacity; z-index: 30; padding: calc(env(safe-area-inset-top) + 8px) 22px calc(env(safe-area-inset-bottom) + 14px); grid-template: auto minmax(0, 1fr) auto auto auto auto auto / minmax(0, 1fr); gap: 0; }
  .phone header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 -10px; }
  .phone header .icon { width: 44px; height: 44px; color: var(--text); }
  .sky { position: absolute; z-index: -1; inset: 0 0 auto; mask: linear-gradient(#000 calc(100% - 150px), transparent); }
  .view { min-height: 0; margin: 0 -14px 10px; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); }
  .sung { grid-area: 1 / 1; min-height: 0; min-width: 0; }
  .pane { grid-area: 1 / 1; min-width: 0; min-height: 0; transition: opacity 0.28s ease-out 0.06s, visibility 0.28s 0.06s; }
  .pane:has(> .sung) { display: grid; grid-template: minmax(0, 1fr) 46px / minmax(0, 1fr); gap: 10px; }
  .pick { justify-self: center; }
  .away { opacity: 0; visibility: hidden; transition: opacity 0.16s ease-out, visibility 0.16s; }
  .title { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
  .name { display: grid; flex: 1; min-width: 0; justify-items: start; }
  .name > * { max-width: 100%; }
  .small { flex: none; }
  .title strong { font: 800 25px/1 var(--display); letter-spacing: -0.045em; text-transform: uppercase; color: var(--ink); padding: 0.14em 0.07em 3px 0; margin-top: -0.14em; }
  .title .icon { width: 44px; height: 44px; }
  .times { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; font-variant-numeric: tabular-nums; margin-top: 4px; }
  .controls { display: flex; align-items: center; justify-content: space-between; margin: 10px -6px 14px; }
  .controls .icon { width: 48px; height: 48px; color: var(--text); }
  .controls .icon.on { color: var(--accent); }
  .controls .play { width: 72px; height: 72px; }
  .repeat { position: relative; }
  .one::after { content: '1'; position: absolute; right: 7px; top: 7px; font-size: 11px; font-weight: 800; }
  .panels { display: flex; justify-content: center; gap: 10px; }
  .panels .pill { transition: background 0.2s, color 0.2s; min-height: 44px; padding: 0 18px; }
</style>
