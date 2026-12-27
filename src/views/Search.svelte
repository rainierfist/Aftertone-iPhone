<script module>
  const known = new Map() // answers to earlier searches, by source and words
</script>

<script>
  import { iphone } from '../lib/iphone.js'
  import { untrack } from 'svelte'
  import { invoke, desktop } from '../lib/api.svelte.js'
  import Tracks from '../parts/Tracks.svelte'
  import Cards from '../parts/Cards.svelte'
  import Backdrop from '../parts/Backdrop.svelte'
  import { giveWay } from '../lib/motion.js'
  import { nav } from '../lib/nav.svelte.js'
  import { local, library, searched, toast } from '../lib/library.svelte.js'
  let { q, source } = $props()
  const sources = iphone ? { all:'Everything', playlists:'Playlists', deezer:'Deezer', ytmusic:'YouTube Music', youtube:'YouTube', files:'Downloads' } : { all: 'Everything', playlists: 'Playlists', deezer: 'Deezer', ytmusic: 'YouTube Music', youtube: 'YouTube', soundcloud: 'SoundCloud', files: 'Your files' }
  let result = $state(null)
  let error = $state('')
  let run = 0
  let last = ''

  // A search that stays open says something about taste; half-typed words do not.
  $effect(() => {
    const top = source === 'all' && result?.artists?.[0]
    if (!top || !q.toLowerCase().includes(top.title.toLowerCase())) return
    const timer = setTimeout(() => searched({ id: top.id, name: top.title }), 3000)
    return () => clearTimeout(timer)
  })

  /** Every song met so far, once each: your own first, then earlier searches. */
  function seen() {
    const all = [...library.liked, ...library.history, ...library.playlists.flatMap((p) => p.tracks), ...[...known.values()].flatMap((r) => r.tracks)]
    return [...new Map(all.map((t) => [`${t.title}|${t.artist}`.toLowerCase(), t])).values()]
  }

  $effect(() => {
    const id = ++run
    const [query, from] = [q, source]
    error = ''
    if (!query) return void (result = null)
    const words = query.toLowerCase().split(/\s+/)
    const fits = (t) => words.every((w) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(w))
    const key = `${from}|${words.join(' ')}`
    if (from !== 'files' && known.has(key)) return void (result = known.get(key))
    // What is already known shows at once; otherwise the last answer stays until the new one arrives.
    const near = from === 'all' ? untrack(() => seen().filter(fits)) : []
    if (near.length) result = { tracks: near.slice(0, 8) }
    else if (from !== last) result = null
    last = from
    const ask = from === 'playlists' ? invoke('playlists', {query}).then(playlists=>({tracks:[],playlists})) : from === 'files'
      ? Promise.resolve({ tracks: local.tracks.filter(fits) })
      : from === 'all' ? invoke('search', { query }) : invoke('search_source', { source: from, query }).then((tracks) => ({ tracks }))
    ask.then((r) => { if (from !== 'files') known.set(key, r); if (id === run) result = r }, (e) => id === run && (error = e))
  })
</script>

<div class="page">
  {#if !q}<Backdrop look={{ hue: 300 }} figure={1} tag="Louder than you." />{:else if result}<Backdrop photo={result.artists?.[0]?.art || ''} artist={result.artists?.[0] ? { id: result.artists[0].id, name: result.artists[0].title } : null} tracks={result.tracks.slice(0, 1)} look={{ key: `search ${q}`, art: result.tracks[0]?.art }} low />{/if}
  <div class="tabs">
    {#each Object.entries(sources) as [id, name]}
      <button class={['pill', { on: source === id }]} onclick={() => (nav.view = { ...nav.view, q: document.getElementById('search')?.value.trim() || q, source: id })}>{name}</button>
    {/each}
  </div>
  {#if q && source === 'playlists'}
    <button class="pill" onclick={() => {
      if (desktop || iphone) invoke('spotify_search',{query:q}).catch(e=>toast(String(e)))
      else window.open('https://open.spotify.com/search/'+encodeURIComponent(q)+'/playlists','_blank','noopener')
    }}>Search Spotify ↗</button>
    <p class="note" out:giveWay>{iphone ? 'Deezer playlists · YouTube Music fallback' : 'Deezer playlists · Paste a public Spotify playlist link in Search to open it here.'}</p>
  {/if}
  {#if !q}
    <p class="note" out:giveWay>{#if iphone}Search by song or artist, or paste a Spotify, Deezer or Apple Music link. Choose Downloads to search offline.{:else}Search every source at once, or paste a song, album or playlist link from Spotify, Apple Music, Deezer, YouTube or SoundCloud.{/if}</p>
  {:else if error}
    <p class="note" out:giveWay>That search did not go through. {error}</p>
  {:else if !result}
    <p class="note" out:giveWay>Searching…</p>
  {:else if source === 'playlists' && result.playlists?.length}
    <div out:giveWay><Cards title="Playlists" items={result.playlists} wrap /></div>
  {:else if !result.tracks.length && !result.albums?.length && !result.artists?.length}
    <p class="note" out:giveWay>Nothing matches “{q}” here. Try another source above.</p>
  {:else}
    <div class="found" out:giveWay>
    <Tracks tracks={source === 'all' ? result.tracks.slice(0, 8) : result.tracks} radio context="Search: {q}" />
    <Cards title="Artists" items={result.artists} />
    <Cards title="Albums" items={result.albums} />
    {#if source === 'all' && result.tracks.length > 8}
      <h2>More songs</h2>
      <Tracks tracks={result.tracks.slice(8)} radio context="Search: {q}" />
    {/if}
    </div>
  {/if}
</div>

<style>
  .tabs { display: flex; gap: 8px; margin-bottom: 20px; flex-wrap: wrap; }
  @media (max-width: 760px) { .tabs { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin: 0 -16px 12px; padding: 0 16px; } }
  h2 { margin: 44px 0 12px; }
</style>
