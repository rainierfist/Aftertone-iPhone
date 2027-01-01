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
  import { ahead, featuring, idOf, leadOf, load, meet, overview, viewOf } from '../lib/spotify.js'
  import { costly } from '../lib/films.js'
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

  // The artist asked for stands above everything else. Who that is, is decided before anything is shown.
  const star = $derived(result?.star ?? null)
  const behind = $derived(result?.behind)
  const backed = $derived(behind ? { name: behind } : null) // one and the same while parts arrive, or the photo would start over
  const others = $derived((result?.artists ?? []).filter((a) => !star || (a.url && star.url ? a.url !== star.url : plain(a.title) !== plain(star.title))))

  // A search that stays open says something about taste; half-typed words do not.
  $effect(() => {
    if (!star || !q.toLowerCase().includes(star.title.toLowerCase())) return
    const { id, title: name } = star
    const timer = setTimeout(() => searched({ id: id || null, name }), 3000)
    return () => clearTimeout(timer)
  })
  // Whoever asked for an artist most likely opens their page next.
  $effect(() => {
    const view = star && viewOf(star), t = view && setTimeout(async () => { if (!(await costly())) ahead(view) }, 600)
    return () => clearTimeout(t)
  })
  const song = (track) => keepRecent({ kind: 'song', track })

  const plain = (s) => (s ?? '').toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, '')
  const spoken = (s) => ` ${s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `
  /** Whether `query` asks for the artist of this name. Someone who only shares it with a song in `tracks` is not meant. */
  function meant(name, query, tracks) {
    const [asked, who] = [plain(query), plain(name)]
    if (!who || !(who.startsWith(asked) || spoken(query).includes(spoken(name)))) return false
    const first = tracks.slice(0, 5)
    return !first.some((t) => plain(t.title) === who) || first.some((t) => plain(t.artist).includes(who))
  }
  /** Your own songs with exactly this title. */
  function own(query) {
    const all = [...library.liked, ...library.history, ...library.playlists.flatMap((p) => p.tracks)].filter((t) => plain(t.title) && plain(t.title) === plain(query))
    return stay([], all).slice(0, 3)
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

  const wait = (ms) => new Promise((done) => setTimeout(done, ms))
  /** `better` without moving what is `shown`: that is put right where it stands, and the rest follows. */
  function stay(shown, better) {
    const now = new Map(better.map((t) => [t.id, t])), had = new Set()
    const fresh = (t) => { const name = `${t.title}|${t.artist}`.toLowerCase(), is = !had.has(t.id) && !had.has(name); had.add(t.id).add(name); return is }
    return [...shown.map((t) => now.get(t.id) ?? t), ...better].filter(fresh)
  }
  /** The official songs alone, when there are enough of them. */
  const enough = (tracks, n) => { const theirs = tracks.filter((t) => t.albumUrl); return theirs.length < n ? tracks : theirs }
  const portrait = (title, id, seen) => invoke('spotify_cards', { found: [seen ?? { kind: 'artist', id, title }] }).then((c) => c[0], () => null)
  /** The artist asked for, by the official songs. Half a name may mean several, and then the official artists, `all` of
      the overview, tell. Most of them have their picture there already. */
  async function lead(query, { tracks, people }, all, cards) {
    const names = Object.keys(people).filter((n) => meant(n, query, tracks)).sort((a, b) => b.length - a.length)
    const name = names.find((n) => plain(n) === plain(query)) ?? names.find((n) => spoken(query).includes(spoken(n)))
    if (name) return (await Promise.race([portrait(name, people[name], all.find((c) => c.kind === 'artist' && c.id === people[name] && c.art)), wait(700)])) ?? { kind: 'artist', title: name, subtitle: 'Artist', art: '', url: `https://open.spotify.com/artist/${people[name]}` }
    const top = names.length ? (await Promise.race([cards, wait(1500)]))?.find((c) => c.kind === 'artist') : null
    return top && meant(top.title, query, tracks) ? top : null
  }

  /** The artist with their official picture, where the quick answer came first and brought another. */
  async function crowned(star, cards) {
    if (!star || /scdn|spotifycdn/.test(star.art)) return star
    const is = (c) => c.kind === 'artist' && c.art && (star.url ? c.url === star.url : plain(c.title) === plain(star.title))
    const id = star.url?.split('/').pop() ?? (await idOf(star.title))
    const now = cards.find(is) ?? (id && (await portrait(star.title, id)))
    return now?.art ? { ...star, art: now.art, url: now.url ?? star.url } : star
  }

  const TOP = 4 // songs above everything else
  const radioOf = (star) => ({ kind: 'mix', url: star.url, title: `${star.title} radio`, subtitle: 'Radio', art: star.art })
  /** What a search for everything finds, part by part. Spotify's own search decides, and a part is shown when it is
      final. Its overview has the artist, the first songs and what there is around them, all in one answer; the rest of
      the songs follows, and with them the names of the albums. Nothing on show moves again. `had` is what an earlier search left off with, `mine` are songs of your own to begin with. Only when
      Spotify is slow does the catalogue's quick answer come first, and it is put right where it stands. */
  async function* everything(query, had, mine, on) {
    const late = wait(2000)
    const quick = had ? Promise.resolve(had) : invoke('search', { query }).then(atHome)
    // Anything else that was asked meanwhile may have cut it short.
    const look = async () => {
      for (let n = 1; ; n++) {
        const since = performance.now(), all = await overview(query).catch(() => [])
        if (all.length || !on() || n === 3 || performance.now() - since > 8000) return all
        await wait(50)
      }
    }
    const over = look(), few = over.then((all) => all.filter((c) => c.kind === 'song'))
    const asking = over.then(() => (on() ? invoke('official', { query }) : [])).catch(() => [])
    const cards = over.then((all) => (on() ? invoke('spotify_cards', { found: all.filter((c) => c.kind !== 'song') }) : [])).catch(() => [])
    const known = await idOf(query)
    if (known) portrait(query, known) // it is there by the time the songs are
    let answer = had
    if (!had && !known && mine.length) yield (answer = { q: query, star: null, behind: await leadOf(mine[0].artist), tracks: mine })
    const found = await quick.catch(async (e) => { if ((await asking).length) return { tracks: [] }; throw e })
    const settled = async (rows) => {
      const got = await invoke('settle', { query, rows, tracks: stay(answer?.tracks ?? [], found.tracks) })
      meet(got.people)
      return got
    }
    const best = asking.then((rows) => (rows.length ? settled(rows) : null)).catch(() => null)
    const glance = few.then(async (rows) => (rows.length ? settled(rows).then((got) => ({ ...got, tracks: got.tracks.filter((t) => t.artistUrl).slice(0, TOP) })) : best)).catch(() => best)
    const first = await Promise.race([glance, late])
    const tracks = stay(answer?.tracks ?? [], first ? (first.tracks.length > TOP ? enough(first.tracks, 5) : first.tracks) : found.tracks)
    if (answer) answer = { ...answer, tracks }
    else {
      const top = found.artists?.[0]
      const who = first ? await lead(query, first, await over, cards) : meant(top?.title, query, tracks) ? top : null
      answer = { q: query, star: who, behind: who?.title ?? (tracks[0] ? await leadOf(tracks[0].artist) : ''), tracks }
    }
    const around = (all) => {
      const [artists, albums] = ['artist', 'album'].map((kind) => all.filter((c) => c.kind === kind))
      return { artists: artists.length ? artists : found.artists ?? [], albums: albums.length ? albums : found.albums ?? [] }
    }
    const soon = first && (await Promise.race([cards, wait(60)]))
    if (soon?.length) answer = { ...answer, ...around(soon), lists: answer.lists ?? (answer.star?.url ? [radioOf(answer.star)] : []) }
    yield answer
    // The row of playlists opens with the artist's radio, and the others line up behind it.
    const { star } = answer, radio = star?.url ? [radioOf(star)] : []
    const lists = radio.length ? featuring({ url: star.url, name: star.title }).catch(() => radio) : radio
    const real = await best
    if (real) yield (answer = { ...answer, tracks: stay(answer.tracks, enough(real.tracks, 5)) })
    yield (answer = { ...answer, ...around(await cards), lists: had?.lists ?? (await Promise.race([lists, wait(50)])) ?? radio })
    if (radio.length) yield (answer = { ...answer, lists: await lists })
    // The rest of the songs. When there are many, what only others know under these words is left out.
    const rows = await asking
    let long = []
    for (let i = 0; i < 4 && !long.length && on(); i++) long = await invoke('official_songs', { query }) // it gives way to other searches
    const more = long.length > rows.length ? await settled(long) : real ?? found
    yield { ...answer, star: await crowned(answer.star, await cards), tracks: stay(answer.tracks, enough(more.tracks, 20)), whole: !!long.length }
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
    const key = keyOf(place, query)
    const had = place !== 'files' ? known.get(key) : null
    if (had) result = had
    else if (place !== last) result = null // otherwise the last answer stays until the new one arrives
    last = place
    if (had && (place !== 'all' || had.whole)) return
    const on = () => id === run
    const keep = (r) => { if (place !== 'files' && (place !== 'playlists' || r.playlists[0]?.url)) known.set(key, r); if (on()) result = r }
    const failed = (e) => on() && !result?.tracks?.length && (error = e)
    if (place === 'all') {
      const mine = untrack(() => own(query))
      return void (async () => { for await (const r of everything(query, had, mine, on)) { keep(r); if (!on()) return } await putRight(known.get(key), on) })().catch(failed)
    }
    if (place === 'playlists') return void (async () => { for await (const r of listsFor(query)) { keep(r); if (!on()) return known.delete(key) } })().catch(failed)
    const words = query.toLowerCase().split(/\s+/)
    const fits = (t) => words.every((w) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(w))
    const ask = place === 'files' ? Promise.resolve({ tracks: local.tracks.filter(fits) }) : invoke('search_source', { source: place, query }).then((tracks) => ({ tracks }))
    ask.then(keep, failed)
  })
  const searching = $derived(!result || (from === 'all' && !result.artists && (['artists', 'albums'].includes(source) || !result.tracks.length)))
  const nothing = $derived(source === 'playlists' ? !result?.playlists?.length : source === 'artists' ? !result?.artists?.length : source === 'albums' ? !result?.albums?.length
    : !result?.tracks.length && (source !== 'all' || (!result?.albums?.length && !result?.artists?.length)))

  async function play(e) {
    afterglow(e.currentTarget.parentElement, e)
    keepRecent(star)
    try { playList((await load(viewOf(star))).tracks, 0, star.title) } catch (e) { toast(`${star.title} could not be played. ${e}`) }
  }
</script>

<div class="page">
  {#if !q}<Backdrop look={{ hue: 300 }} figure={1} tag="Louder than you." low={recents().length > 0} />{:else if result}<Backdrop spare={star?.art || ''} artist={backed} tracks={result.tracks.slice(0, 1)} look={{ key: `search ${result.q ?? q}`, art: result.tracks[0]?.art }} low />{/if}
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
  {:else if searching}
    <p class="note" out:giveWay>Searching…</p>
  {:else if nothing}
    <p class="note" out:giveWay>Nothing matches “{q}” here. Try another choice above.</p>
  {:else if ['playlists', 'artists', 'albums'].includes(source)}
    <div out:giveWay><Cards items={result[source]} opened={keepRecent} wrap /></div>
  {:else}
    <div class="found" out:giveWay>
    <!-- A list of one keeps its artist while it fades out. An if would ask for one who is gone. -->
    {#each source === 'all' && star ? [star] : [] as star}
      <div class="star" in:melt={{ ms: 320 }} out:giveWay>
        <button class="who" onclick={(e) => { tapLight(e, e.currentTarget.parentElement); keepRecent(star); go('artist', viewOf(star)) }}>
          <Art url={star.art} artist={star.title} size="var(--face)" round />
          <span><strong class="clip">{star.title}</strong><small class="dim">Artist</small></span>
        </button>
        <button class="play" onclick={play} aria-label="Play {star.title}"><Icon name="play" size={22} /></button>
      </div>
    {/each}
    <Tracks tracks={source === 'all' ? result.tracks.slice(0, TOP) : result.tracks} radio context="Search: {q}" played={song} />
    {#if source === 'all' && result.artists}<div in:melt={{ ms: 360 }} out:giveWay>
      <Cards title="Featuring {star?.title ?? ''}" items={result.lists} opened={keepRecent} saves />
      <Cards title="Albums" items={result.albums} opened={keepRecent} />
      <Cards title="Artists" items={others} opened={keepRecent} />
      {#if result.tracks.length > TOP}
        <h2>More songs</h2>
        <Tracks tracks={result.tracks.slice(TOP)} radio context="Search: {q}" played={song} />
      {/if}
    </div>{/if}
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
