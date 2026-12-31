<script module>
  const known = new Map() // answers to earlier searches, by source and words
</script>

<script>
  import { iphone } from '../lib/iphone.js'
  import { tick, untrack } from 'svelte'
  import { invoke } from '../lib/api.svelte.js'
  import Art from '../parts/Art.svelte'
  import Icon from '../parts/Icon.svelte'
  import Recent from '../parts/Recent.svelte'
  import Suggest from '../parts/Suggest.svelte'
  import Tracks from '../parts/Tracks.svelte'
  import Cards from '../parts/Cards.svelte'
  import Backdrop from '../parts/Backdrop.svelte'
  import { afterglow, tapLight } from '../lib/afterglow.js'
  import { giveWay, fold, melt, calm } from '../lib/motion.js'
  import { nav, go } from '../lib/nav.svelte.js'
  import { dragRow } from '../lib/drag.js'
  import { once } from '../lib/format.js'
  import { featuring, idOf, listsOf, load, meet, viewOf } from '../lib/spotify.js'
  import { findRelease } from '../lib/releases.js'
  import { playList } from '../lib/player.svelte.js'
  import { local, library, searched, toast, recents, keepRecent } from '../lib/library.svelte.js'
  let { q, source } = $props()
  // The first four sort the answer everything gives; the others ask one place. What lies off the beaten track is
  // said by what it is, never by where it comes from, and stays folded away until it is wanted.
  const PARTS = { all: 'All', songs: 'Songs', artists: 'Artists', albums: 'Albums' }
  const sources = { ...PARTS, playlists: 'Playlists', videos: 'Videos' }
  const DEEP = { youtube: 'Live and covers', ...(iphone ? { files: 'Downloads' } : { soundcloud: 'Remixes and rarities', files: 'Your files' }) }
  let deep = $state(untrack(() => source in DEEP))
  let tabs = $state()
  const choose = (id) => (nav.view = { ...nav.view, q: document.getElementById('search')?.value.trim() || q, source: id })
  async function dig(e) {
    tapLight(e)
    deep = !deep
    if (!deep && source in DEEP) choose('all')
    await tick()
    if (deep) tabs.scrollTo({ left: tabs.scrollWidth, behavior: calm.matches ? 'instant' : 'smooth' }) // a phone's row runs off its edge
  }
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
    if (!name || !asked || !(asked.includes(name) || name.startsWith(asked))) return null
    // Someone who only shares a name with the song asked for does not.
    const first = result.tracks.slice(0, 5)
    return first.some((t) => plain(t.title) === name) && !first.some((t) => plain(t.artist).includes(name)) ? null : top
  })
  const others = $derived((result?.artists ?? []).filter((a) => a !== star))
  const home = $derived(star?.url)
  let lists = $state.raw(untrack(() => listsOf(home))) // playlists with that artist
  $effect(() => {
    const [url, name] = [home, untrack(() => star?.title)]
    const had = listsOf(url)
    lists = had
    if (!url || had.length) return
    let live = true
    featuring({ url, name }).then((found) => live && (lists = found), () => {})
    return () => (live = false)
  })

  // A search that stays open says something about taste; half-typed words do not.
  $effect(() => {
    if (!star || !q.toLowerCase().includes(star.title.toLowerCase())) return
    const { id, title: name } = star
    const timer = setTimeout(() => searched({ id: id || null, name }), 3000)
    return () => clearTimeout(timer)
  })
  let started = false // a song of this answer plays, so its rows stay where they are
  const song = (track) => { started = true; keepRecent({ kind: 'song', track }) }

  /** Every song met so far, once each: your own first, then earlier searches. */
  function seen() {
    const all = [...library.liked, ...library.history, ...library.playlists.flatMap((p) => p.tracks), ...[...known.values()].flatMap((r) => r.tracks)]
    return [...new Map(all.map((t) => [`${t.title}|${t.artist}`.toLowerCase(), t])).values()]
  }

  /** Playlists from Spotify, which leaves out some at random: with few there it is asked again, and the list grows. */
  async function* listsFor(query) {
    let had = []
    for (let i = 0; i < 4 && had.length < 20; i++) {
      const playlists = await invoke('playlists', { query, yields: true }).catch((e) => { if (i) return []; throw e })
      if (i && !(playlists[0]?.url && playlists.length > had.length)) continue
      yield { tracks: [], playlists: (had = playlists) }
      if (!had[0]?.url) return
    }
  }

  /** The answer as it is officially: Spotify's own search gives the songs, with order, albums, covers and artists, and
      then the artists and albums themselves. */
  async function* official(query, found, on) {
    const rows = await invoke('official', { query })
    if (rows.length) {
      const { tracks, people } = await invoke('settle', { query, rows, tracks: found.tracks })
      meet(people)
      yield (found = { ...found, tracks })
    }
    const cards = await invoke('spotify_cards', { found: await invoke('official_cards', { query }) })
    const [artists, albums] = ['artist', 'album'].map((kind) => cards.filter((c) => c.kind === kind))
    if (cards.length) yield (found = { ...found, ...(artists.length && { artists }), ...(albums.length && { albums }) })
    // The rest of the list. When it is a long one, what only others know under these words is left out.
    let all = []
    for (let i = 0; i < 4 && !all.length && on(); i++) all = await invoke('official_songs', { query }) // it gives way to other searches
    if (all.length <= rows.length) return yield { ...found, whole: !!all.length }
    const { tracks, people } = await invoke('settle', { query, rows: all, tracks: found.tracks })
    meet(people)
    const theirs = tracks.filter((t) => t.albumUrl)
    yield { ...found, tracks: theirs.length < 20 ? tracks : theirs, whole: true }
  }
  /** Artists of the quick answer lead to their official page where that is known already. */
  const atHome = async (r) => ({ ...r, artists: once(await Promise.all((r.artists ?? []).map(async (c) => {
    const id = await idOf(c.title)
    return id ? { ...c, url: `https://open.spotify.com/artist/${id}` } : c
  }))) }) // others of the same name would lead to the same page
  /** Songs the official search did not name are looked up one by one, as long as the answer is on show. */
  async function putRight(answer, on) {
    for (const t of answer.tracks) {
      if (t.albumUrl || !on()) continue
      const fields = await findRelease(t)
      const shown = fields?.album && on() && result.tracks.find((x) => x.id === t.id)
      if (shown) [t, shown].forEach((x) => Object.assign(x, fields))
    }
  }

  // Before the page is drawn, or it would say for a moment that nothing was found.
  $effect.pre(() => {
    const id = ++run
    const query = q
    const place = from
    error = ''
    if (!query) return void (result = null)
    const words = query.toLowerCase().split(/\s+/)
    const fits = (t) => words.every((w) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(w))
    const key = keyOf(place, query)
    started = false
    // It comes a moment after the songs, and does not move rows someone is busy with.
    const settle = async (r) => {
      const on = () => id === run
      for await (const better of official(query, r, on)) {
        known.set(key, better)
        if (!on()) return
        if (!started && !nav.menu) result = better
      }
      if (on()) await putRight(known.get(key), on)
    }
    if (place !== 'files' && known.has(key)) {
      const had = known.get(key)
      result = had
      return void (place === 'all' && !had.whole && settle(had).catch(() => {}))
    }
    // What is already known shows at once; otherwise the last answer stays until the new one arrives.
    const near = place === 'all' ? untrack(() => seen().filter(fits)) : []
    if (near.length) result = { tracks: near.slice(0, 5) }
    else if (place !== last) result = null
    last = place
    const keep = (r) => { if (place !== 'files' && (place !== 'playlists' || r.playlists[0]?.url)) known.set(key, r); if (id === run) result = r }
    const failed = (e) => id === run && (error = e)
    if (place === 'playlists') return void (async () => { for await (const r of listsFor(query)) { keep(r); if (id !== run) return known.delete(key) } })().catch(failed)
    const ask = place === 'files'
      ? Promise.resolve({ tracks: local.tracks.filter(fits) })
      : place === 'all' ? invoke('search', { query }).then(atHome) : invoke('search_source', { source: place, query }).then((tracks) => ({ tracks }))
    ask.then((r) => { keep(r); if (place === 'all') settle(r).catch(() => {}) }, failed)
  })
  const nothing = $derived(source === 'playlists' ? !result?.playlists?.length : source === 'artists' ? !result?.artists?.length : source === 'albums' ? !result?.albums?.length
    : !result?.tracks.length && (source !== 'all' || (!result?.albums?.length && !result?.artists?.length)))

  async function play(e) {
    afterglow(e.currentTarget.parentElement, e)
    keepRecent(star)
    try { playList((await load(viewOf(star))).tracks, 0, star.title) } catch (e) { toast(`${star.title} could not be played. ${e}`) }
  }
</script>

<div class="page">
  {#if !q}<Backdrop look={{ hue: 300 }} figure={1} tag="Louder than you." low={recents().length > 0} />{:else if result}<Backdrop spare={result.artists?.[0]?.art || ''} artist={result.artists?.[0] ? { name: result.artists[0].title } : null} tracks={result.tracks.slice(0, 1)} look={{ key: `search ${q}`, art: result.tracks[0]?.art }} low />{/if}
  {#if q || !recents().length}<div class="tabs" bind:this={tabs} {@attach nav.phone && dragRow} out:fold>
    {#each Object.entries(sources) as [id, name]}
      <button class={['pill', { on: source === id }]} onclick={(e) => { tapLight(e); choose(id) }}>{name}</button>
    {/each}
    <button class={['pill dig', { deep }]} onclick={dig} aria-expanded={deep}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2v12M6.6 2v12" /><path d="M10.8 2.4 14 13.6" /></svg>Dig deeper</button>
    {#if deep}
      {#each Object.entries(DEEP) as [id, name], i}
        <button class={['pill', { on: source === id }]} onclick={(e) => { tapLight(e); choose(id) }} in:melt={{ ms: 320, delay: 70 * i, grow: 0.7 }} out:melt={{ ms: 160, grow: 0.8 }}>{name}</button>
      {/each}
    {/if}
  </div>{/if}
  {#if q && nav.typing && source === 'all'}<div transition:fold={{ ms: 240 }}><Suggest {q} /></div>{/if}
  {#if q && source === 'playlists' && result?.playlists?.length && !result.playlists[0].url}
    <p class="note" out:giveWay>The official playlists did not answer just now, so here are some others.</p>
  {/if}
  {#if !q}
    {#if recents().length}<div out:giveWay><Recent /></div>
    {:else}<p class="note" out:giveWay>Search for any song, artist or album, or paste a link to one. {iphone ? 'Your downloads are under Dig deeper, for when you are offline.' : 'Live takes, remixes and your own files are under Dig deeper.'}</p>{/if}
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
        <button class="who" onclick={(e) => { tapLight(e, e.currentTarget.parentElement); keepRecent(star); go('artist', viewOf(star)) }}>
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
  /* Records in a crate. The one that leans is stood up while the crate is open. */
  .dig { display: inline-flex; align-items: center; gap: 6px; padding-left: 13px; }
  .dig svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
  .dig path:last-child { transform-box: fill-box; transform-origin: 100% 100%; transition: transform 0.45s cubic-bezier(.3,1.8,.5,1); }
  .dig.deep path:last-child { transform: translateX(-1.6px) rotate(16deg); }
  @media (max-width: 760px) { .tabs { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin: 0 -16px 12px; padding: 0 16px; } }
  h2 { margin: 44px 0 12px; }
  .star { --face: 104px; position: relative; display: flex; align-items: center; gap: 14px; width: fit-content; min-width: min(420px, 100%); max-width: 100%; margin: 0 0 14px -10px; padding: 10px 18px 10px 10px; border-radius: 62px; transition: background 0.2s; }
  .star:hover { background: var(--raise); }
  .who { display: flex; align-items: center; gap: 18px; flex: 1; min-width: 0; }
  .who > span:last-child { display: grid; gap: 6px; min-width: 0; }
  .star strong { font: 800 34px/1.05 var(--display); letter-spacing: -0.045em; text-transform: uppercase; color: var(--ink); }
  /* A long name takes two lines. The room at the top and the right is for accents and the last letter, which stand out of so tight a line. */
  .star strong { white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; padding: 0.14em 0.07em 0 0; margin-top: -0.14em; }
  .star small { font-size: 14px; font-weight: 600; }
  @media (max-width: 760px) {
    .star { --face: 76px; min-width: 0; width: calc(100% + 20px); max-width: none; margin-right: -10px; padding: 8px 14px 8px 10px; border-radius: 46px; }
    .who { gap: 14px; }
    .star strong { font-size: 25px; }
  }
</style>
