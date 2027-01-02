<script>
  import { untrack } from 'svelte'
  import { page, recall } from '../lib/api.svelte.js'
  import Icon from '../parts/Icon.svelte'
  import Backdrop from '../parts/Backdrop.svelte'
  import Poster from '../parts/Poster.svelte'
  import Cards from '../parts/Cards.svelte'
  import Releases from '../parts/Releases.svelte'
  import Swap from '../parts/Swap.svelte'
  import Tracks from '../parts/Tracks.svelte'
  import Videos from '../parts/Videos.svelte'
  import { playList, shufflePlay } from '../lib/player.svelte.js'
  import { afterglow, tapLight } from '../lib/afterglow.js'
  import { headline, short, sized } from '../lib/format.js'
  import { trim } from '../lib/pictures.js'
  import Pictures from '../parts/Pictures.svelte'
  import { fold, melt, giveWay } from '../lib/motion.js'
  import { load, opened, featuring, listsOf, beyond } from '../lib/spotify.js'
  import { films, filmsOf } from '../lib/films.js'
  let { view } = $props()
  const seed = $derived(view.seed)
  let picking = $state(false)
  let whole = $state(false)
  let reading = $state(false)

  // A page seen before is there at once. A new one stands with the name and photo that led to it while the rest is asked.
  let data = $state.raw(untrack(() => opened(view)) ?? null)
  let error = $state('')
  if (!data) load(untrack(() => view)).then((r) => (data = r), (e) => (error = String(e)))
  const blank = { tracks: [], albums: [], related: [] }
  const a = $derived(data ?? (seed ? { ...blank, name: seed.title, art: seed.art ?? '' } : null))

  let about = $state.raw(null) // what the page itself does not say
  let videos = $state.raw([])
  let lists = $state.raw([])
  let more = $state.raw({}) // songs and releases beyond those on the page
  $effect(() => {
    if (!data) return
    const { name, url } = data
    let live = true
    const had = recall('about', { name })
    const asked = had !== undefined ? Promise.resolve(had) : page('about', { name })
    had !== undefined ? (about = had) : asked.then((r) => (about = r), () => {})
    const seen = filmsOf(data)
    videos = seen ?? []
    if (!seen) films(data, asked.then((r) => r?.videos ?? [])).then((r) => live && (videos = r), () => {})
    if (!url) return
    const known = listsOf(url)
    lists = known
    if (!known.length) featuring({ url, name }).then((r) => (lists = r), () => {})
    beyond(data, (got) => live && (more = { ...untrack(() => more), ...got }))
    return () => (live = false)
  })

  const plain = (t) => headline(t).replace(/ - .*$/, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  const plays = $derived(new Map(about?.plays?.map(([title, n]) => [plain(title), n])))
  const songs = $derived(more.tracks ?? a?.tracks ?? [])
  const albums = $derived(more.albums ?? a?.albums)
  const story = $derived(data?.story || about?.story)
  const face = $derived(data?.url ? data.art : about?.photo)
  const audience = $derived(data?.listeners ? `${short(data.listeners)} monthly listeners` : about?.audience)
  const note = (t) => (data?.url ? data.plays[t.id] && `${short(data.plays[t.id])} plays` : plays.get(plain(t.title))) ?? (plain(t.album) === plain(t.title) ? 'Single' : t.album)
</script>

{#if error && !a}
  <p class="page note">{error}</p>
{:else if !a}
  <p class="page note" out:giveWay>Loading…</p>
{:else}
  <div class="page">
    {#if a.art || data}<Backdrop spare={a.art?.includes('/artist//') ? '' : a.art} artist={{ name: a.name }} tracks={a.tracks} look={{ key: `artist ${a.name}`, art: a.art }} />{/if}
    <header class="hero">
      <Poster text={a.name} tall={150} />
      <dl class={{ here: data }}>
        {#if !data || data.listeners}
          <div><dt>{data ? short(data.listeners) : '\u00a0'}</dt><dd>Monthly listeners</dd></div>
          <div><dt>{data ? short(data.followers) : ''}</dt><dd>Followers</dd></div>
        {:else if about?.audience}
          <div in:melt={{ ms: 320 }}><dt>{about.audience.split(' ')[0]}</dt><dd>{about.audience.split(' ').slice(1).join(' ').replace(/^m/, 'M')}</dd></div>
        {/if}
      </dl>
      <div class="acts">
        <button class="play" disabled={!songs.length} onclick={(e) => { afterglow(e.currentTarget, e); playList(songs, 0, a.name) }} aria-label="Play {a.name}"><Icon name="play" size={24} /></button>
        <button class="icon" disabled={!songs.length} onclick={() => shufflePlay(songs, a.name)} aria-label="Shuffle"><Icon name="shuffle" size={22} /></button>
        <button class={['pill', { on: picking }]} onclick={(e) => { tapLight(e); picking = !picking }} aria-expanded={picking}>Change picture</button>
      </div>
      {#if picking}<div class="room" transition:fold><Pictures name={a.name} art={a.art?.includes('/artist//') ? '' : a.art} /></div>{/if}
    </header>
    {#if error}<p class="note">{error}</p>{/if}
    {#if data}<div class="rest" in:melt={{ ms: 360 }}>
      {#if songs.length}<section>
        <div class="head"><h2>Popular</h2>{#if songs.length > 5}<button class="pill" onclick={(e) => { tapLight(e); whole = !whole }} aria-expanded={whole}><Swap text={whole ? 'Show less' : 'Show all'} /></button>{/if}</div>
        <Tracks tracks={whole ? songs : songs.slice(0, 5)} context={a.name} album={false} ranked {note} />
      </section>{/if}
      {#if albums.length}<Releases items={albums} artist={a.name} newest={data.latest} />{/if}
      {#if lists.length}<div transition:fold><Cards title="Featuring {a.name}" items={lists} /></div>{/if}
      {#if videos.length}<div transition:fold><Videos title="Music videos" items={videos} /></div>{/if}
      {#if story}<section transition:fold>
        <h2>About</h2>
        <article class="about">
          {#if face}{#key face}<i><img src={sized(face, 800)} alt="" loading="lazy" {@attach trim(face, 800)} /></i>{/key}{/if}
          <div>
            <strong>{a.name}</strong>
            {#if audience}<p class="dim">{audience}</p>{/if}
            <p class={['story', { reading }]}>{story}</p>
            <button class="pill" onclick={(e) => { tapLight(e); reading = !reading }} aria-expanded={reading}><Swap text={reading ? 'Show less' : 'Show more'} /></button>
          </div>
        </article>
      </section>{/if}
      <Cards title="Fans also like" items={a.related} />
      {#if a.appears?.length}<Cards title="Appears on" items={a.appears} />{/if}
    </div>{/if}
  </div>
{/if}

<style>
  .hero { max-width: min(640px, 56%); min-height: 400px; padding-top: 40px; }
  .room { display: grid; }
  dl { display: flex; gap: 38px; }
  dl:not(.here) { opacity: 0; }
  dl { transition: opacity 0.3s; }
  dt { font: 800 34px/1 var(--display); letter-spacing: -0.045em; }
  dd { margin: 0; color: var(--dim); font-size: 13px; }
  @media (max-width: 760px) { .hero { padding-top: 190px; min-height: 0; max-width: none; } dl { gap: 24px; } dt { font-size: 23px; } }
  header :global(h1) { margin-bottom: 16px; }
  .acts { display: flex; align-items: center; gap: 12px; margin: 24px 0 18px; }
  .pill { position: relative; }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
  /* Shade over the photo, or the songs' times would be lost on a bright one. */
  .rest::before { content: ''; position: absolute; z-index: -1; left: 0; right: calc(0px - var(--side)); height: 960px; margin-top: -300px; pointer-events: none; background: linear-gradient(transparent, rgb(0 0 0 / 0.026) 50px, rgb(0 0 0 / 0.094) 100px, rgb(0 0 0 / 0.19) 150px, rgb(0 0 0 / 0.3) 200px, rgb(0 0 0 / 0.41) 250px, rgb(0 0 0 / 0.506) 300px, rgb(0 0 0 / 0.574) 350px, rgb(0 0 0 / 0.6) 400px 70%, rgb(0 0 0 / 0.5) 80%, rgb(0 0 0 / 0.1) 95%, transparent); }
  .rest > section { margin-top: 52px; }
  .rest > section:first-child { margin-top: 20px; }
  .about { position: relative; margin-top: 16px; max-width: 720px; border-radius: 26px; overflow: hidden; background: var(--solid); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.12); }
  .about i { display: block; aspect-ratio: 16 / 11; overflow: hidden; mask: linear-gradient(#000 62%, transparent); }
  .about img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: 50% 22%; }
  .about > div { padding: 0 22px 22px; }
  .about i + div { margin-top: -46px; position: relative; }
  .about strong { font: 800 30px/1 var(--display); letter-spacing: -0.045em; text-transform: uppercase; color: var(--ink); }
  .about p { margin-top: 6px; }
  .about .story { margin: 14px 0 16px; line-height: 1.55; white-space: pre-line; user-select: text; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; line-clamp: 4; overflow: hidden; }
  .about .reading { -webkit-line-clamp: none; line-clamp: none; }
  @media (min-width: 1100px) {
    .about:has(img) { display: grid; grid-template-columns: 5fr 6fr; align-items: center; max-width: none; }
    .about i { position: relative; height: 100%; min-height: 330px; aspect-ratio: auto; mask: linear-gradient(90deg, #000 62%, transparent); }
    .about img { position: absolute; inset: 0; }
    .about i + div { margin: 0; padding: 26px 30px 26px 10px; }
    .about .story { -webkit-line-clamp: 6; line-clamp: 6; }
    .about .reading { -webkit-line-clamp: none; line-clamp: none; }
  }
</style>
