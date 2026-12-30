<script module>
  const known = new Map() // answers to earlier searches, by source and words
</script>

<script>
  import { iphone } from '../lib/iphone.js'
  import { untrack } from 'svelte'
  import { invoke, desktop, page, recall } from '../lib/api.svelte.js'
  import Art from '../parts/Art.svelte'
  import Icon from '../parts/Icon.svelte'
  import Recent from '../parts/Recent.svelte'
  import Suggest from '../parts/Suggest.svelte'
  import Tracks from '../parts/Tracks.svelte'
  import Cards from '../parts/Cards.svelte'
  import Backdrop from '../parts/Backdrop.svelte'
  import { afterglow, tapLight } from '../lib/afterglow.js'
  import { giveWay, fold } from '../lib/motion.js'
  import { nav, go } from '../lib/nav.svelte.js'
  import { playList } from '../lib/player.svelte.js'
  import { local, library, searched, toast, recents, keepRecent } from '../lib/library.svelte.js'
  let { q, source } = $props()
  // The first four sort the answer everything gives; the others ask one place.
  const PARTS = { all: 'All', songs: 'Songs', artists: 'Artists', albums: 'Albums' }
  const sources = { ...PARTS, playlists: 'Playlists', videos: 'Videos', deezer: 'Deezer', ytmusic: 'YouTube Music', youtube: 'YouTube', ...(iphone ? { files: 'Downloads' } : { soundcloud: 'SoundCloud', files: 'Your files' }) }
  const from = $derived(source in PARTS ? 'all' : source)
  const keyOf = (place, query) => `${place}|${query.toLowerCase().split(/\s+/).join(' ')}`
  let result = $state(untrack(() => known.get(keyOf(from, q)) ?? null)) // a search seen before is there at once
  let error = $state('')
  let run = 0
  let last = untrack(() => from)

  // The artist asked for stands above everything else.
  const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, '')
  const star = $derived.by(() => {
    const top = result?.artists?.[0]
    const [asked, name] = [plain(q), plain(top?.title ?? '')]
    return name && asked && (asked.includes(name) || name.startsWith(asked)) ? top : null
  })
  const others = $derived((result?.artists ?? []).filter((a) => a !== star))
  const about = $derived(star && { id: star.id, name: star.title, art: star.art })
  let lists = $state.raw(untrack(() => (about && recall('featuring', about)) ?? [])) // playlists with that artist
  $effect(() => {
    const who = about
    const had = who && recall('featuring', who)
    lists = had ?? []
    if (!who || had) return
    let live = true
    page('featuring', who).then((found) => live && (lists = found), () => {})
    return () => (live = false)
  })

  // A search that stays open says something about taste; half-typed words do not.
  $effect(() => {
    if (!star || !q.toLowerCase().includes(star.title.toLowerCase())) return
    const { id, title: name } = star
    const timer = setTimeout(() => searched({ id, name }), 3000)
    return () => clearTimeout(timer)
  })
  const song = (track) => keepRecent({ kind: 'song', track })

  /** Every song met so far, once each: your own first, then earlier searches. */
  function seen() {
    const all = [...library.liked, ...library.history, ...library.playlists.flatMap((p) => p.tracks), ...[...known.values()].flatMap((r) => r.tracks)]
    return [...new Map(all.map((t) => [`${t.title}|${t.artist}`.toLowerCase(), t])).values()]
  }

  $effect(() => {
    const id = ++run
    const query = q
    const place = from
    error = ''
    if (!query) return void (result = null)
    const words = query.toLowerCase().split(/\s+/)
    const fits = (t) => words.every((w) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(w))
    const key = keyOf(place, query)
    if (place !== 'files' && known.has(key)) return void (result = known.get(key))
    // What is already known shows at once; otherwise the last answer stays until the new one arrives.
    const near = place === 'all' ? untrack(() => seen().filter(fits)) : []
    if (near.length) result = { tracks: near.slice(0, 5) }
    else if (place !== last) result = null
    last = place
    const ask = place === 'playlists' ? invoke('playlists', {query}).then(playlists=>({tracks:[],playlists})) : place === 'files'
      ? Promise.resolve({ tracks: local.tracks.filter(fits) })
      : place === 'all' ? invoke('search', { query }) : invoke('search_source', { source: place, query }).then((tracks) => ({ tracks }))
    ask.then((r) => { if (place !== 'files') known.set(key, r); if (id === run) result = r }, (e) => id === run && (error = e))
  })
  const nothing = $derived(source === 'playlists' ? !result?.playlists?.length : source === 'artists' ? !result?.artists?.length : source === 'albums' ? !result?.albums?.length
    : !result?.tracks.length && (source !== 'all' || (!result?.albums?.length && !result?.artists?.length)))

  async function play(e) {
    afterglow(e.currentTarget.parentElement, e)
    keepRecent(star)
    try { playList((await page('artist', { id: star.id })).tracks, 0, star.title) } catch (e) { toast(`${star.title} could not be played. ${e}`) }
  }
</script>

<div class="page">
  {#if !q}<Backdrop look={{ hue: 300 }} figure={1} tag="Louder than you." low={recents().length > 0} />{:else if result}<Backdrop photo={result.artists?.[0]?.art || ''} artist={result.artists?.[0] ? { id: result.artists[0].id, name: result.artists[0].title } : null} tracks={result.tracks.slice(0, 1)} look={{ key: `search ${q}`, art: result.tracks[0]?.art }} low />{/if}
  {#if q || !recents().length}<div class="tabs" out:fold>
    {#each Object.entries(sources) as [id, name]}
      <button class={['pill', { on: source === id }]} onclick={(e) => { tapLight(e); nav.view = { ...nav.view, q: document.getElementById('search')?.value.trim() || q, source: id } }}>{name}</button>
    {/each}
  </div>{/if}
  {#if q && nav.typing && source === 'all'}<div transition:fold={{ ms: 240 }}><Suggest {q} /></div>{/if}
  {#if q && source === 'playlists'}
    <button class="pill" onclick={() => {
      if (desktop || iphone) invoke('spotify_search',{query:q}).catch(e=>toast(String(e)))
      else window.open('https://open.spotify.com/search/'+encodeURIComponent(q)+'/playlists','_blank','noopener')
    }}>Search Spotify ↗</button>
    <p class="note" out:giveWay>{iphone ? 'Deezer playlists · YouTube Music fallback' : 'Deezer playlists · Paste a public Spotify playlist link in Search to open it here.'}</p>
  {/if}
  {#if !q}
    {#if recents().length}<div out:giveWay><Recent /></div>
    {:else}<p class="note" out:giveWay>{#if iphone}Search by song or artist, or paste a Spotify, Deezer or Apple Music link. Choose Downloads to search offline.{:else}Search every source at once, or paste a song, album or playlist link from Spotify, Apple Music, Deezer, YouTube or SoundCloud.{/if}</p>{/if}
  {:else if error}
    <p class="note" out:giveWay>That search did not go through. {error}</p>
  {:else if !result}
    <p class="note" out:giveWay>Searching…</p>
  {:else if nothing}
    <p class="note" out:giveWay>Nothing matches “{q}” here. Try another choice above.</p>
  {:else if ['playlists', 'artists', 'albums'].includes(source)}
    <div out:giveWay><Cards items={result[source]} opened={keepRecent} wrap /></div>
  {:else}
    <div class="found" out:giveWay>
    {#if source === 'all' && star}
      <div class="star" transition:fold>
        <button class="who" onclick={(e) => { tapLight(e, e.currentTarget.parentElement); keepRecent(star); go('artist', { id: star.id, seed: star }) }}>
          <Art url={star.art} artist={star.title} size="var(--face)" round />
          <span><strong class="clip">{star.title}</strong><small class="dim">Artist</small></span>
        </button>
        <button class="play" onclick={play} aria-label="Play {star.title}"><Icon name="play" size={22} /></button>
      </div>
    {/if}
    <Tracks tracks={source === 'all' ? result.tracks.slice(0, 5) : result.tracks} radio context="Search: {q}" played={song} />
    {#if source === 'all'}
      {#if lists.length}<div transition:fold><Cards title="Featuring {star?.title ?? ''}" items={lists} opened={keepRecent} /></div>{/if}
      <Cards title="Albums" items={result.albums} opened={keepRecent} />
      <Cards title="Artists" items={others} opened={keepRecent} />
      {#if result.tracks.length > 5}
        <h2>More songs</h2>
        <Tracks tracks={result.tracks.slice(5)} radio context="Search: {q}" played={song} />
      {/if}
    {/if}
    </div>
  {/if}
</div>

<style>
  .tabs { display: flex; gap: 8px; margin-bottom: 20px; flex-wrap: wrap; }
  .tabs .pill { position: relative; }
  @media (max-width: 760px) { .tabs { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin: 0 -16px 12px; padding: 0 16px; } }
  h2 { margin: 44px 0 12px; }
  .star { --face: 104px; position: relative; display: flex; align-items: center; gap: 14px; width: fit-content; min-width: min(420px, 100%); max-width: 100%; margin: 0 0 14px -10px; padding: 10px 18px 10px 10px; border-radius: 62px; transition: background 0.2s; }
  .star:hover { background: var(--raise); }
  .who { display: flex; align-items: center; gap: 18px; flex: 1; min-width: 0; }
  .who > span:last-child { display: grid; gap: 6px; min-width: 0; }
  .star strong { font: 800 34px/1.05 var(--display); letter-spacing: -0.045em; text-transform: uppercase; color: var(--ink); }
  .star small { font-size: 14px; font-weight: 600; }
  @media (max-width: 760px) {
    .star { --face: 76px; min-width: 0; width: calc(100% + 20px); max-width: none; margin-right: -10px; padding: 8px 14px 8px 10px; border-radius: 46px; }
    .who { gap: 14px; }
    .star strong { font-size: 25px; }
  }
</style>
