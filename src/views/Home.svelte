<script module>
  // The last home screen shows at once, also after a restart, while a new one loads.
  let cached = JSON.parse(localStorage.getItem('home-v5') ?? 'null')
  let made = localStorage.getItem('homeFor') ?? '' // whose taste it was made for, and in which hours
  const deck = import('../parts/Deck.svelte')
</script>

<script>
  import { iphone } from '../lib/iphone.js'
  import { invoke } from '../lib/api.svelte.js'
  import Icon from '../parts/Icon.svelte'
  import Poster from '../parts/Poster.svelte'
  import Swap from '../parts/Swap.svelte'
  import Shelf from '../parts/Shelf.svelte'
  import Cards from '../parts/Cards.svelte'
  import Tracks from '../parts/Tracks.svelte'
  import Backdrop from '../parts/Backdrop.svelte'
  import { idOf } from '../lib/spotify.js'
  import { library, favourites } from '../lib/library.svelte.js'
  import { player, current, playList, toggle } from '../lib/player.svelte.js'
  import { afterglow } from '../lib/afterglow.js'
  import { songLook } from '../lib/color.js'
  import { nav, showStage } from '../lib/nav.svelte.js'
  import { giveWay } from '../lib/motion.js'
  let { active = true } = $props()
  let data = $state(cached)
  let error = $state('')
  // While Home is looked at these keep their order: a song just pressed must not move away under the finger.
  let kept = []
  const recent = $derived.by(() => {
    const now = library.history.slice(0, 7)
    return (kept = !active || nav.stage || !kept.length ? now : kept)
  })
  const playing = $derived(current())
  const lead = $derived(playing ?? recent[0] ?? data?.indonesia[0] ?? data?.world[0])
  // Before anything plays, the room takes its colour from the song on offer.
  $effect(() => { if (active && !playing && lead?.art) nav.offer = lead })
  const begin = () => (playing ? toggle() : playList(recent.length ? library.history : data.indonesia.length ? data.indonesia : data.world, 0, recent.length ? 'Recently played' : 'Top songs'))

  const stamp = () => String(Math.floor(Date.now() / (3 * 3600e3)))
  async function load() {
    error = ''
    const seeds = await Promise.all(favourites().map(async (a) => ({ ...a, known: (await idOf(a.name)) || null })))
    try {
      data = cached = await invoke('home', { seeds })
      localStorage.setItem('homeFor', (made = stamp()))
      localStorage.setItem('home-v5', JSON.stringify(data))
    } catch (e) { error = e }
  }
  // Use the last successful home response on repeat launches within the same interval.
  if (!cached || made !== stamp()) load()
</script>

<div class="page" class:mobileHome={iphone}>
  {#if lead}
    <Backdrop tracks={[lead]} look={active && !nav.stage ? songLook(lead) : null} spot={nav.phone ? { x: 0.84, y: 0.36 } : { x: 0.72, y: 0.27 }} />
    <section class="hero">
      <div class="words">
        <p class="dim">{playing ? (player.playing ? 'Now playing' : 'Paused') : recent.length ? 'Pick up where you left off' : iphone && !data?.indonesia.length ? 'Top songs' : 'Number one in Indonesia'}</p>
        <Poster text={lead.title} tall={nav.phone ? 84 : 132} high={nav.phone ? 150 : Infinity} />
        <p class="who"><Swap text={lead.artist} /></p>
        <div class="acts">
          <button class="go" onclick={(e) => { afterglow(e.currentTarget, e); begin() }}><Icon name={player.playing ? 'pause' : 'play'} size={22} />{player.playing ? 'Pause' : 'Play'}</button>
          {#if playing}<button class="pill" onclick={() => showStage(true)}>{iphone ? 'Now playing' : 'Lyrics and video'}</button>{/if}
        </div>
      </div>
      <div class="deck">{#await deck then { default: Deck }}{#if !nav.asleep}<Deck idle={lead} onplay={begin} active={active && !nav.stage} />{/if}{/await}</div>
    </section>
  {/if}
  {#if data}
    {#if data.releases.length > 1}<Shelf title="Fresh in the shop" items={data.releases} />{/if}
    {#if data.picked.length}<section class="top"><h2>Picked for you</h2><Tracks tracks={data.picked.slice(0, 10)} context="Picked for you" /></section>{/if}
    {#if recent.length > 1}<section class="top"><h2>Back in rotation</h2><Tracks tracks={recent.slice(0, 5)} context="Recently played" /></section>{/if}
    <Cards title="You might like" items={data.like} />
    {#if data.indonesia.length}<section class="top"><h2>Hits in Indonesia</h2><Tracks tracks={data.indonesia.slice(0, 10)} context="Hits in Indonesia" /></section>{/if}
    <Cards title="Big in Indonesia" items={data.artists} />
    <Cards title="Popular albums" items={data.albums} tall />
    <Cards title="Charts" items={data.playlists} tall />
    {#if data.world.length}<section class="top"><h2>Hits worldwide</h2><Tracks tracks={data.world} context="Hits worldwide" /></section>{/if}
  {:else if error}
    <div class="note">The charts could not be loaded. {error}<br /><button class="pill" onclick={load}>Try again</button></div>
  {:else}
    <p class="note" out:giveWay>Loading the charts…</p>
  {/if}
</div>

<style>
  .hero { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); align-items: center; height: clamp(400px, calc(100vh - 250px), 680px); margin-right: calc(var(--r) * -1); }
  .words { position: relative; z-index: 1; min-width: 0; }
  .words :global(h1) { margin: 14px 0 18px; }
  .who { font-size: 20px; font-weight: 600; }
  .acts { display: flex; align-items: center; gap: 12px; margin-top: 26px; flex-wrap: wrap; }
  .go { position: relative; display: inline-flex; align-items: center; gap: 10px; height: 54px; padding: 0 28px 0 22px; border-radius: 27px; background: var(--accent); color: var(--on-accent); font-weight: 750; font-size: 17px; transition: transform 0.25s cubic-bezier(0.2, 0.9, 0.3, 1.6); }
  .go:hover { transform: scale(1.04); }
  .go:active { transform: scale(0.95); }
  .acts .pill { height: 44px; padding: 0 18px; }
  .deck { height: calc(100% - 70px); margin-top: 70px; min-width: 0; } /* leaves the head in the photo in view */
  .top { margin-top: 52px; }
  .top h2 { margin-bottom: 12px; }
  /* Rows below the window sit out colour changes and the return to Home; with all of Home taking part both stalled.
     The margin leaves room for what reaches past a row's box, up to the window's edges. */
  .page > :global(section:not(.hero)) { content-visibility: auto; contain-intrinsic-size: auto 420px; overflow-clip-margin: 150px; }
  @media (max-width: 1080px) { .hero { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
  @media (max-width: 760px) {
    /* Safari has no such margin, so there the rows themselves reach the screen's edges. */
    .page > :global(section:not(.hero, .shelf)) { margin-left: -16px; margin-right: -16px; padding-left: 16px; padding-right: 16px; }
    .hero { display: flex; flex-direction: column-reverse; align-items: stretch; height: auto; margin: 0; }
    .deck { height: min(104vw, 52vh); margin: 0 -16px; }
    .mobileHome .deck { margin-top: 144px; }
    /* As tall as with the longest title, so the page below stays where it is when the song changes. */
    .words { display: flex; flex-direction: column; justify-content: flex-end; min-height: 292px; }
    .who { overflow: hidden; white-space: nowrap; }
    .words :global(h1) { margin: 8px 0 12px; }
    .acts { margin-top: 18px; }
  }
</style>
