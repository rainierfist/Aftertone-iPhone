<script>
  import { untrack } from 'svelte'
  import { cubicOut } from 'svelte/easing'
  import { getCurrentWindow } from '@tauri-apps/api/window'
  import Aura from './parts/Aura.svelte'
  import Top from './parts/Top.svelte'
  import Sidebar from './parts/Sidebar.svelte'
  import Dock from './parts/Dock.svelte'
  import Lyrics from './parts/Lyrics.svelte'
  import Queue from './parts/Queue.svelte'
  import Stage from './parts/Stage.svelte'
  import Menu from './parts/Menu.svelte'
  import Versions from './parts/Versions.svelte'
  import PhoneBar from './parts/PhoneBar.svelte'
  import Library from './views/Library.svelte'
  import Phone from './views/Phone.svelte'
  import Home from './views/Home.svelte'
  import Search from './views/Search.svelte'
  import Collection from './views/Collection.svelte'
  import Artist from './views/Artist.svelte'
  import Sound from './views/Sound.svelte'
  import { nav, showStage, hold, drawn } from './lib/nav.svelte.js'
  import { calm, melt, fold } from './lib/motion.js'
  import { glass } from './lib/glass.js'
  import { phonePress } from './lib/afterglow.js'
  import { desktop, invoke } from './lib/api.svelte.js'
  import { library, load, toast, toasts } from './lib/library.svelte.js'
  import { player, audio, toggle, next, previous, seek, tick, setVolume, current, resume, place, tidyUp } from './lib/player.svelte.js'
  import { rehearse } from './lib/ownfilm.svelte.js'
  import { iphone, native } from './lib/iphone.js'
  import { keepInStep } from './lib/sync.svelte.js'
  import { loudness, tune } from './lib/sound.svelte.js'
  // The page's scrollbar lies over the picture. The browser's own would keep a strip of the window for itself.
  let list, thumb, haze, held = null
  const beyond = () => list.scrollHeight - list.clientHeight
  function measure() {
    const far = beyond(), rail = thumb.parentElement.clientHeight
    const size = far > 0 ? Math.max(36, rail * list.clientHeight / list.scrollHeight) : 0
    thumb.style.height = size + 'px'
    thumb.style.translate = `0 ${far > 0 ? (rail - size) * list.scrollTop / far : 0}px`
  }
  function grab(e) {
    if (e.button || beyond() <= 0) return
    const box = thumb.getBoundingClientRect()
    held = e.clientY >= box.top && e.clientY <= box.bottom ? e.clientY - box.top : box.height / 2
    e.currentTarget.setPointerCapture(e.pointerId)
    drag(e)
  }
  function drag(e) {
    if (held === null) return
    const rail = e.currentTarget.getBoundingClientRect()
    list.scrollTop = (e.clientY - rail.top - held) / (rail.height - thumb.offsetHeight) * beyond()
  }
  function scrollActivity(node) {
    let timer
    list = node
    function show() {
      if (!nav.phone) {
        measure()
        haze.style.opacity = Math.min(1, node.scrollTop / 60)
      }
      node.classList.add('scrolling')
      clearTimeout(timer)
      timer = setTimeout(() => node.classList.remove('scrolling'), 850)
    }
    node.addEventListener('scroll', show, {passive:true})
    return () => { clearTimeout(timer); node.removeEventListener('scroll', show) }
  }
  let ready = $state(false)
  let prepared = $state(false) // the full player exists out of sight, so opening it only has to move it
  let peek = $state(false) // the menu was pulled in over the full player
  // What the eye sees of `nav.stage`: on a phone it follows once the first frames are drawn (see `hold`).
  let full = $state(false)
  $effect(() => {
    const on = nav.stage
    if (!nav.phone || calm.matches) return void (full = on)
    if (untrack(() => full) === on) return
    untrack(() => hold(620))
    return drawn(() => (full = on))
  })
  const drawer = () => ({ duration: calm.matches ? 0 : 320, easing: cubicOut, css: (t, u) => `opacity: ${t}; translate: ${u * 48}px 0` })
  let from = 0
  const pull = (e) => { if (e.buttons && e.clientX - from > 24) peek = true }
  // On a phone the menu stays until the page it led to is there, and then slides out over the edge.
  $effect(() => {
    if (nav.stage) return
    if (!nav.phone || calm.matches) return void (peek = false)
    const t = setTimeout(() => {
      peek = false
      document.activeElement?.closest('.edge') && document.activeElement.blur()
    }, 420)
    return () => clearTimeout(t)
  })
  let bare = $state(false) // the library has no search bar on a phone; it moves out of the way with the page
  $effect(() => {
    const on = nav.phone && nav.view.name === 'library'
    return drawn(() => (bare = on))
  })
  $effect(() => {
    if (prepared) return
    if (nav.stage) prepared = true
    if (!ready || !(library.history.length || (player.playing && !player.loading))) return
    const t = setTimeout(() => (prepared = true), 1200) // once the page has come to rest
    return () => clearTimeout(t)
  })

  const loaded = load().catch((e) => toast(`Your library could not be read: ${e}`))
  Promise.all([loaded, iphone && resume().catch(() => {})]).then(() => {
    audio.volume = loudness(library.volume)
    if (iphone) { tune(); keepInStep() }
    ready = true
    setTimeout(tidyUp, 15000)
    if (desktop && library.phone) invoke('phone_start').catch((e) => toast(`Your iPhone can't connect right now. ${e}`))
  })

  // iOS may end the page at any moment, so the app always knows where it was (see `resume`).
  if (iphone) $effect(() => {
    if (!ready) return
    const now = place()
    const t = setTimeout(() => native('place', { place: now }).catch(() => {}), 200)
    return () => clearTimeout(t)
  })

  // While a song plays, its video is made ready.
  $effect(() => { current()?.id; player.media; nav.asleep; return untrack(rehearse) })
  // A while after the player has closed, the engine lets go of what it was drawn with.
  let resting
  $effect(() => {
    if (!desktop || !nav.stage) return
    clearTimeout(resting)
    return () => (resting = setTimeout(() => invoke('tidy').catch(() => {}), 8000))
  })

  // The audio element reports time four times a second; lyrics need finer steps.
  $effect(() => {
    if (!player.playing) return
    const t = setInterval(tick, 80)
    return () => clearInterval(t)
  })

  function keys(e) {
    if (e.ctrlKey && e.key === 'k') { e.preventDefault(); showStage(false); return document.getElementById('search').select() }
    if (e.target.matches('input:not([type=range]):not([type=checkbox])')) return
    const act = {
      ' ': () => !e.target.closest('button') && (e.preventDefault(), toggle()),
      ArrowRight: () => (e.ctrlKey ? next() : seek(player.time + 5)),
      ArrowLeft: () => (e.ctrlKey ? previous() : seek(player.time - 5)),
      m: () => setVolume(library.volume ? 0 : 0.8),
      l: () => current() && showStage(!nav.stage),
      f: async () => { if (!desktop) return; const w = getCurrentWindow(); w.setFullscreen(!(await w.isFullscreen())) },
      Escape: () => !nav.menu && nav.stage && showStage(false),
    }[e.key]
    if (act && !(e.target.type === 'range' && e.key.startsWith('Arrow'))) act()
  }
</script>

<svelte:window onkeydown={keys} onclick={phonePress} onpointerdown={(e) => peek && !e.target.closest('.edge') && (peek = false)} />

<Aura />
<div class={['app', { full, bare, dark: nav.dark, side: nav.side && !nav.phone, phone: nav.phone }]}>
  <div class="pageTop" inert={nav.phone && (nav.stage || nav.view.name === 'library')}><Top /></div>
  {#if desktop}<div class="grip" data-tauri-drag-region></div>{/if}
  <!-- Over the full player the menu waits behind the left edge: a mouse finds it there, a finger pulls it in. -->
  <div class={['edge', { tucked: nav.phone || nav.stage, idle: nav.phone && !nav.stage, open: peek }]} role="presentation" onpointerdown={(e) => (from = e.clientX)} onpointermove={pull}><Sidebar /></div>
  <!-- `inert` makes Safari draw the whole page again, just as the player should move. On a phone the player covers it anyway. -->
  <main {@attach scrollActivity} inert={nav.stage && !nav.phone} aria-hidden={nav.stage && nav.phone}>
    {#if ready}
      {#each nav.pages as p (p.id)}
        {@const view = p.left?.view ?? nav.view}
        <div class={['pageView', { left: p.left, again: p.again }]} data-page={p.id} data-mobile-page={p.id ? (p.left ? null : view.name) : 'home'} style={p.left && `top: ${p.left.top}px; ${p.left.inks}`}
          hidden={p.id !== nav.shown && !p.left} aria-hidden={!!p.left}>
          {#if !p.id}<Home active={nav.view.name === 'home'} />
          {:else if view.name === 'search'}<Search q={view.q} source={view.source} />
          {:else if view.name === 'artist'}<Artist {view} />
          {:else if view.name === 'library'}<Library />
          {:else if view.name === 'phone'}<Phone />
          {:else if view.name === 'sound'}<Sound />
          {:else}<Collection {view} />{/if}
        </div>
      {/each}
    {/if}
  </main>
  <div class="haze" bind:this={haze}></div>
  <div class="haze low"></div>
  <div class="rail" role="presentation" onpointerenter={measure} onpointerdown={grab} onpointermove={drag} onlostpointercapture={() => (held = null)}><i bind:this={thumb}></i></div>
  {#if nav.side && !nav.phone}
    <aside class="frame" {@attach glass} inert={nav.stage} transition:drawer>
      <div class="tabs">
        <button class={{ on: nav.side === 'lyrics' }} onclick={() => (nav.side = 'lyrics')}>Lyrics</button>
        <button class={{ on: nav.side === 'queue' }} onclick={() => (nav.side = 'queue')}>Up next</button>
      </div>
      <div class="body">{#key nav.side}<div in:melt={{ delay: 90 }} out:melt={{ ms: 120 }}>{#if nav.side === 'lyrics'}<Lyrics active={!nav.stage} />{:else}<Queue />{/if}</div>{/key}</div>
    </aside>
  {/if}
  {#if nav.stage || prepared}<Stage open={nav.stage} shown={full} />{/if}
  {#if nav.phone}
    <div class="phoneDock" inert={nav.stage}><PhoneBar /></div>
  {:else}<Dock />{/if}
</div>
{#key nav.menu}{#if nav.menu}<Menu />{/if}{/key}
{#if nav.versions}<Versions close={() => (nav.versions = false)} />{/if}
<div class="toasts" role="status">{#each toasts as t (t.id)}<p out:fold={{ ms: 240 }}>{t.text}</p>{/each}</div>

<style>
  /* `clip`: the bars and the player wait beyond the edges, and nothing may scroll the page after them. */
  .app { --l: 128px; --r: 44px; position: relative; height: 100%; overflow: clip; }
  main { position: absolute; inset: 0; padding-right: var(--side); overflow: hidden auto; scrollbar-width: none; }
  /* What scrolls beneath the search bar blurs into the dark there. Cutting it off would give every picture an edge. */
  .haze {
    position: absolute; inset: 0 0 auto; height: 150px; opacity: 0; pointer-events: none; transition: opacity 180ms;
    backdrop-filter: blur(20px); background: rgb(0 0 0 / 0.62);
    mask: linear-gradient(#000 24%, rgb(0 0 0 / 0.844) 42%, rgb(0 0 0 / 0.5) 60%, rgb(0 0 0 / 0.156) 79%, transparent);
  }
  /* The same under the player, so that nothing peeps out below it. */
  .low { inset: auto 0 0; height: 130px; opacity: 1; scale: 1 -1; background: rgb(0 0 0 / 0.72); }
  .pageView { position: relative; }
  .pageView[hidden] { display: none; }
  .left { position: absolute; left: 0; right: var(--side); pointer-events: none; }
  .phone .pageView { will-change: opacity, translate; } /* or Safari paints the page twice, before and after its motion */
  .rail { position: absolute; top: 78px; right: 0; bottom: 122px; width: 12px; touch-action: none; }
  .rail i { display: block; width: 4px; margin-left: 4px; border-radius: 4px; background: var(--line); opacity: 0; transition: opacity 0.2s; }
  main:global(.scrolling) + .rail i { opacity: 1; }
  .rail:hover i, .rail:active i { opacity: 1; background: var(--dim); }
  .side .rail { right: 392px; }
  :is(.phone, .full) :is(.rail, .haze) { display: none; }
  .phone:not(.full) .low { display: block; backdrop-filter: none; background: rgb(0 0 0 / 0.94); } /* a phone has no blur to spare */
  /* What leaves goes first and what arrives waits a moment, so the page and the player never show through each other. */
  main, aside { transition: opacity 300ms cubic-bezier(.2,.7,.3,1) 60ms, visibility 300ms 60ms; }
  /* The page makes room for the panel beside it as that slides in. */
  .app:not(.phone) main { transition: opacity 300ms cubic-bezier(.2,.7,.3,1) 60ms, visibility 300ms 60ms, --side 320ms cubic-bezier(.33,1,.68,1), --r 320ms cubic-bezier(.33,1,.68,1); }
  .app.side main { --side: 398px; --r: 18px; } /* the page keeps clear of the panel, its picture runs on beneath */
  .app.full:not(.phone) :is(main, aside) { opacity: 0; visibility: hidden; transition-duration: 110ms; transition-delay: 0s; }
  .pageTop { display: contents; }
  .phone main { transition-delay: 110ms; } /* nothing hides the page behind a phone's player, so it waits until that is gone */
  .phone.full main { opacity: 0; transition-duration: 110ms; transition-delay: 0s; }
  /* A phone's two bars leave over the window's edges. Fading them would switch their frosted glass off and on in Safari. */
  .phoneDock, .phone .pageTop > :global(header) { will-change: translate; transition: translate 380ms cubic-bezier(.2,.8,.25,1) 40ms; }
  .full .phoneDock, .phone.full .pageTop > :global(header) { translate: 0 calc(190px + env(safe-area-inset-bottom)); pointer-events: none; transition: translate 160ms cubic-bezier(.4,0,.9,.7); }
  .phone:is(.full, .bare) .pageTop > :global(header) { translate: 0 calc(-80px - env(safe-area-inset-top)); }
  .phoneDock { position: absolute; inset: auto 0 0; z-index: 20; pointer-events: none; }
  .phoneDock:not([inert]) > :global(footer) { pointer-events: auto; }
  @media (prefers-reduced-motion: reduce) {
    main, .app:not(.phone) main, aside, .phone .pageTop > :global(header), .phoneDock { transition: none; }
  }
  /* While a video has the window to itself, the lights go down when nobody moves. */
  .app > :global(footer) { transition: opacity 0.5s; }
  .pageTop > :global(header) { transition: opacity 0.5s; }
  .dark > :global(footer), .dark .tucked, .dark .pageTop > :global(header) { opacity: 0; transition: opacity 1.2s; }
  .dark { cursor: none; }
  .dark :global(*) { cursor: none !important; }
  .grip { position: absolute; z-index: 11; inset: 0 0 auto; height: 66px; }
  .full .grip { display: none; }
  .edge { display: contents; }
  .edge > :global(nav) { transition: transform 0.46s cubic-bezier(0.5, 0, 0.2, 1), visibility 0.46s; }
  .open > :global(nav), .tucked:hover > :global(nav) { transition: transform 0.38s cubic-bezier(0.2, 0.9, 0.25, 1), visibility 0.38s; }
  .tucked { display: block; position: absolute; z-index: 18; inset: 0 auto 0 0; width: 20px; touch-action: none; }
  .tucked::before { content: ''; position: absolute; left: 5px; top: calc(50% - 25px); translate: 0 -50%; width: 4px; height: 56px; border-radius: 4px; background: var(--text); opacity: 0.28; transition: opacity 0.2s; }
  .tucked > :global(nav) { transform: translateX(-120px); visibility: hidden; }
  .idle { pointer-events: none; }
  .idle::before { opacity: 0; }
  .open, .tucked:focus-within { width: 112px; }
  .open::before, .tucked:focus-within::before { opacity: 0; }
  .open > :global(nav), .tucked:focus-within > :global(nav) { transform: none; visibility: visible; }
  @media (hover: hover) {
    .tucked:hover { width: 112px; }
    .tucked:hover::before { opacity: 0; }
    .tucked:hover > :global(nav) { transform: none; visibility: visible; }
  }
  aside { position: absolute; z-index: 15; top: 78px; right: 16px; bottom: 122px; width: 356px; display: flex; flex-direction: column; border-radius: 28px; }
  .tabs { display: flex; gap: 18px; padding: 20px 24px 8px; }
  .tabs button { min-height: 32px; font-weight: 700; color: var(--dim); }
  .tabs .on { color: var(--text); }
  .body { flex: 1; min-height: 0; padding-bottom: 8px; display: grid; }
  .body > div { grid-area: 1 / 1; min-width: 0; min-height: 0; }
  .phone { --l: 16px; --r: 16px; }
  .phone .tucked { z-index: 31; }
  .phone main { --bar: calc(env(safe-area-inset-top) + 74px); mask: linear-gradient(transparent, rgb(0 0 0 / 0.156) calc(var(--bar) * 0.25), rgb(0 0 0 / 0.5) calc(var(--bar) * 0.5), rgb(0 0 0 / 0.844) calc(var(--bar) * 0.75), #000 var(--bar)); }
  .toasts { position: fixed; z-index: 60; left: 50%; bottom: 150px; transform: translateX(-50%); display: grid; gap: 8px; justify-items: center; pointer-events: none; }
  .toasts p { padding: 10px 18px; border-radius: 14px; background: var(--text); color: var(--bg); font-weight: 600; width: max-content; max-width: min(60ch, calc(100vw - 32px)); }
</style>
