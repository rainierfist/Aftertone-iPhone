<script>
  import Icon from './Icon.svelte'
  import Art from './Art.svelte'
  import { player, current, playList, toggle, prepare, warm } from '../lib/player.svelte.js'
  import { isLiked, toggleLike } from '../lib/library.svelte.js'
  import { nav, go, openMenu } from '../lib/nav.svelte.js'
  import { clock, named } from '../lib/format.js'
  import { melt, shift, calm } from '../lib/motion.js'
  import { untrack } from 'svelte'
  let { tracks, radio = false, context = '', playlist = null, album = true } = $props()
  const albums = $derived(album && tracks.some((t) => t.album))
  const isNow = (t) => current()?.id === t.id

  // The first screens are there at once, and a long list fills up behind them. One returned to is as long as it was.
  let ready = $state(untrack(() => 40 + Math.ceil((nav.view.scrollY ?? 0) / 40)))
  $effect(() => {
    if (ready >= tracks.length) return
    const t = setTimeout(() => (ready += 60), ready < 100 ? 500 : 30)
    return () => clearTimeout(t)
  })
  const rows = $derived(named(tracks.slice(0, ready)))
  // The first rows of a new list rise in one after another. Rows that only move up later do not start over.
  const enter = (li, i) => {
    if (i < 14 && !calm.matches) li.animate([{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }], { duration: 500, delay: i * 28, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' })
  }

  // Once the page rests, the first songs in sight are opened ahead of a click.
  function sight(ol) {
    const list = tracks
    let timer
    const look = (e) => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        const top = ol.getBoundingClientRect().top
        const first = Math.max(0, Math.ceil((72 - top) / 54))
        if (top < innerHeight - 140) warm(list.slice(first, first + 3))
      }, e ? 500 : 150)
    }
    look()
    addEventListener('scroll', look, { capture: true, passive: true })
    return () => { clearTimeout(timer); removeEventListener('scroll', look, { capture: true }) }
  }
</script>

<ol class={{ album: albums }} {@attach sight}>
  {#each rows as { t, key }, i (key)}
    <li class={{ now: isNow(t) }} animate:shift out:melt={{ ms: 160 }} {@attach (li) => enter(li, untrack(() => i))} onpointerenter={() => prepare(t)} onpointerleave={() => prepare()} oncontextmenu={(e) => openMenu(e, t, { playlist })}>
      <button class="main" onclick={() => (isNow(t) ? toggle() : radio ? playList([t], 0, context) : playList(tracks, i, context))} aria-label="{isNow(t) && player.playing ? 'Pause' : 'Play'} {t.title} by {t.artist}">
        <span class="n">
          <i class="dim">{i + 1}</i>
          <b>{#if isNow(t) && player.playing}<u><i></i><i></i><i></i></u>{:else}<Icon name="play" size={16} />{/if}</b>
        </span>
        <Art track={t} />
        <span class="clip title">{t.title}</span>
      </button>
      <span class="artist clip dim">
        {#if t.explicit}<abbr title="Explicit">E</abbr>{/if}
        {#if t.artistId}<button class="link" onclick={() => go('artist', { id: t.artistId })}>{t.artist}</button>{:else}{t.artist}{/if}
      </span>
      {#if albums}
        <span class="clip dim">
          {#if t.albumId}<button class="link" onclick={() => go('album', { id: t.albumId })}>{t.album}</button>{:else}{t.album}{/if}
        </span>
      {/if}
      <button class={['icon heart', { on: isLiked(t) }]} onclick={() => toggleLike(t)} aria-label={isLiked(t) ? 'Remove from liked songs' : 'Like'}>
        <Icon name={isLiked(t) ? 'hearted' : 'heart'} />
      </button>
      <span class="time dim">{t.duration ? clock(t.duration) : ''}</span>
      <button class="icon" onclick={(e) => openMenu(e, t, { playlist })} aria-label="More for {t.title}"><Icon name="more" /></button>
    </li>
  {/each}
</ol>

<style>
  ol { list-style: none; padding: 0; margin: 0 -10px; }
  li { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 3fr) 34px 48px 34px; gap: 14px; align-items: center; height: 54px; padding: 0 10px; border-radius: 8px; content-visibility: auto; contain-intrinsic-size: auto 54px; }
  .album li { grid-template-columns: minmax(0, 5fr) minmax(0, 3fr) minmax(0, 3fr) 34px 48px 34px; }
  li:hover, li:focus-within { background: var(--raise); }
  .main { display: flex; align-items: center; gap: 14px; min-width: 0; height: 100%; }
  .title { font-weight: 550; }
  .clip > .link { max-width: 100%; overflow: hidden; text-overflow: ellipsis; vertical-align: bottom; }
  .artist { display: flex; align-items: center; }
  .now .title { color: var(--accent); }
  .n { width: 24px; flex: none; display: grid; place-items: center; font-variant-numeric: tabular-nums; }
  u { display: flex; align-items: end; gap: 2px; height: 14px; }
  u i { width: 3px; height: 100%; border-radius: 2px; background: var(--accent); transform-origin: bottom; animation: level 0.9s ease-in-out infinite alternate; }
  u i:nth-child(2) { animation-duration: 0.62s; }
  u i:nth-child(3) { animation-duration: 0.77s; }
  @keyframes level { from { transform: scaleY(0.25); } }
  .n > * { grid-area: 1 / 1; font-style: normal; }
  .n b, li:hover .n > i, .now .n > i { opacity: 0; }
  li:hover .n b, .now .n b { opacity: 1; }
  .now .n b { color: var(--accent); }
  .time { text-align: right; font-variant-numeric: tabular-nums; }
  .heart:not(.on) { opacity: 0; }
  li:hover .heart, .heart:focus-visible { opacity: 1; }
  abbr { display: inline-grid; place-items: center; width: 15px; height: 15px; margin-right: 7px; flex: none; border-radius: 3px; background: var(--line); font-size: 10px; font-weight: 700; text-decoration: none; }
  @media (max-width: 760px) {
    ol li, .album li { grid-template-columns: minmax(0, 1fr) 44px; gap: 0 4px; height: 60px; }
    .main { grid-row: 1 / 3; }
    .n, .heart, .time, .artist ~ .clip { display: none; }
    .artist { position: absolute; left: 64px; right: 60px; bottom: 9px; font-size: 13px; pointer-events: none; }
    .title { align-self: start; margin-top: 9px; font-size: 16px; line-height: 1.35; }
    li { position: relative; grid-template-rows: 1fr; }
    li > .icon:last-child { width: 44px; height: 44px; }
  }
</style>
