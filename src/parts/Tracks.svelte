<script>
  import Icon from './Icon.svelte'
  import Art from './Art.svelte'
  import Swap from './Swap.svelte'
  import { soon, toView } from '../lib/spotify.js'
  import { player, current, playList, toggle, prepare, warm, enqueue, artistOf, albumOf } from '../lib/player.svelte.js'
  import { isLiked, toggleLike } from '../lib/library.svelte.js'
  import { tapLight } from '../lib/afterglow.js'
  import { nav, go, openMenu } from '../lib/nav.svelte.js'
  import { clock, named } from '../lib/format.js'
  import { melt, shift, calm } from '../lib/motion.js'
  import { untrack } from 'svelte'
  // `ranked` keeps the numbers on a phone, `note` gives what stands in the place of the artist, and `played` hears
  // of a song started here.
  let { tracks, radio = false, context = '', playlist = null, album = true, ranked = false, note = null, played = null } = $props()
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
  const again = untrack(() => nav.pages.find((p) => p.id === nav.shown)?.again)
  const enter = (li, i) => {
    if (i < 14 && !again && !calm.matches) li.animate([{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }], { duration: 500, delay: i * 28, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' })
  }

  // The light runs along the whole row from the button pressed.
  let queued = $state('') // the row whose button shows that its song is lined up
  function line(e, t, key) {
    tapLight(e, e.currentTarget.closest('li'))
    enqueue(t)
    queued = key
    setTimeout(() => queued === key && (queued = ''), 1600)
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

<ol class={{ album: albums, ranked }} {@attach sight}>
  {#each rows as { t, key }, i (key)}
    <li class={{ now: isNow(t) }} animate:shift out:melt={{ ms: 260 }} {@attach (li) => enter(li, untrack(() => i))} onpointerenter={() => prepare(t)} onpointerleave={() => prepare()} oncontextmenu={(e) => openMenu(e, t, { playlist })}>
      <button class="main" onclick={(e) => { tapLight(e, e.currentTarget.parentElement); played?.(t); isNow(t) ? toggle() : radio ? playList([t], 0, context) : playList(tracks, i, context) }} aria-label="{isNow(t) && player.playing ? 'Pause' : 'Play'} {t.title} by {t.artist}">
        <span class="n">
          <i class="dim">{i + 1}</i>
          <b>{#if isNow(t) && player.playing}<u><i></i><i></i><i></i></u>{:else}<Icon name="play" size={16} />{/if}</b>
        </span>
        <Art track={t} />
        <span class="clip title">{t.title}</span>
      </button>
      <span class="artist clip dim">
        {#if t.explicit}<abbr title="Explicit">E</abbr>{/if}
        {#if note}<Swap text={note(t)} />
        {:else if t.artist}<button class="link" onclick={() => go(...artistOf(t))} {@attach soon(() => toView(artistOf(t)))}>{t.artist}</button>{/if}
      </span>
      {#if albums}
        <span class="clip dim">
          {#if albumOf(t)}<button class="link" onclick={() => go(...albumOf(t))} {@attach soon(() => toView(albumOf(t)))}>{t.album}</button>{:else}{t.album}{/if}
        </span>
      {/if}
      <span class="quick">
        <button class={['icon heart', { on: isLiked(t) }]} onclick={(e) => { if (!isLiked(t)) tapLight(e, e.currentTarget.closest('li')); toggleLike(t) }} aria-label="{isLiked(t) ? 'Unlike' : 'Like'} {t.title}"><Icon name={isLiked(t) ? 'hearted' : 'heart'} size={19} /></button>
        <button class="icon" data-menu onclick={(e) => openMenu(e, t, { lists: true })} aria-label="Add {t.title} to a playlist"><Icon name="plus" size={20} /></button>
        <button class={['icon', { on: queued === key }]} onclick={(e) => line(e, t, key)} aria-label="Add {t.title} to the queue"><Icon name={queued === key ? 'check' : 'queue'} size={20} /></button>
      </span>
      <span class="time dim">{t.duration ? clock(t.duration) : ''}</span>
      <button class="icon dots" data-menu onclick={(e) => openMenu(e, t, { playlist })} aria-label="More for {t.title}"><Icon name="more" /></button>
    </li>
  {/each}
</ol>

<style>
  ol { list-style: none; padding: 0; margin: 0 -10px; container-type: inline-size; }
  li { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 3fr) auto 48px 34px; gap: 14px; align-items: center; height: 54px; padding: 0 10px; border-radius: 10px; position: relative; content-visibility: auto; contain-intrinsic-size: auto 54px; }
  .album li { grid-template-columns: minmax(0, 5fr) minmax(0, 3fr) minmax(0, 3fr) auto 48px 34px; }
  li:hover, li:has(:focus-visible) { background: var(--raise); }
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
  .quick { display: flex; }
  .quick .icon:not(.on) { opacity: 0; }
  li:hover .quick .icon, .quick .icon:focus-visible { opacity: 1; }
  @media (hover: none) { .quick .icon.icon { opacity: 1; } }
  abbr { display: inline-grid; place-items: center; width: 15px; height: 15px; margin-right: 7px; flex: none; border-radius: 3px; background: var(--line); font-size: 10px; font-weight: 700; text-decoration: none; }
  /* On a phone, and in a window where the lyrics leave the list little room. */
  @container (max-width: 740px) {
    ol li, .album li { grid-template-columns: minmax(0, 1fr) auto 34px; gap: 0 4px; height: 60px; padding-right: 4px; }
    .main { grid-row: 1 / 3; }
    .n, .time, .artist ~ .clip { display: none; }
    .ranked .n { display: grid; width: 20px; margin-right: -4px; }
    .artist { position: absolute; left: 64px; right: 146px; bottom: 9px; font-size: 13px; pointer-events: none; }
    .ranked .artist { left: 94px; }
    .main { gap: 14px; }
    .quick .icon.icon { opacity: 1; }
    .title { align-self: start; margin-top: 9px; font-size: 16px; line-height: 1.35; }
    li { grid-template-rows: 1fr; }
    /* As tall as the row, so a finger finds them side by side. */
    .icon { width: 34px; height: 56px; border-radius: 14px; }
  }
</style>
