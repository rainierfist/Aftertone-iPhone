<script>
  import { iphone } from '../lib/iphone.js'
  import { invoke } from '../lib/api.svelte.js'
  import { desktop } from '../lib/api.svelte.js'
  import { open } from '@tauri-apps/plugin-dialog'
  import Icon from '../parts/Icon.svelte'
  import Case from '../parts/Case.svelte'
  import { player } from '../lib/player.svelte.js'
  import Poster from '../parts/Poster.svelte'
  import Tracks from '../parts/Tracks.svelte'
  import { playList, shufflePlay } from '../lib/player.svelte.js'
  import { library, local, scan, save, keepList, toast } from '../lib/library.svelte.js'
  import { go } from '../lib/nav.svelte.js'
  import Backdrop from '../parts/Backdrop.svelte'
  import { total } from '../lib/format.js'
  let { view } = $props()
  let remote = $state(null)
  let error = $state('')
  let sure = $state(false)
  let run = 0

  const mine = $derived(view.name === 'mine' ? library.playlists.find((p) => p.id === view.id) : null)
  const data = $derived(
    view.name === 'liked' ? { kind: 'Collection', title: 'Liked songs', tracks: library.liked, empty: 'Tap the heart on any song and it lands here.' }
    : view.name === 'history' ? { kind: 'Collection', title: 'Recently played', tracks: library.history, empty: 'Songs you play show up here.' }
    : view.name === 'files' ? iphone ? { kind:'On this iPhone', title:'Downloads', tracks:local.tracks, empty:'Open a song menu and choose Save offline.' } : { kind: 'On this PC', title: 'Your files', tracks: local.tracks, empty: local.scanning ? 'Reading your music…' : 'Add a folder of FLAC, MP3 or M4A files. When you own a song, Aftertone plays your copy first.' }
    : mine ? { kind: mine.kind || 'Your playlist', title: mine.title, subtitle: mine.subtitle, detail: mine.detail, art: mine.art, count: mine.count, tracks: mine.tracks, empty: 'Right-click any song to add it here.' }
    : remote ?? (view.seed && !error ? { kind: view.seed.kind === 'album' ? 'Album' : 'Playlist', title: view.seed.title, subtitle: '', art: view.seed.art, tracks: [], empty: 'Loading…' } : null))
  const art = $derived(view.seed?.art || data?.art || data?.tracks.find((t) => t.art)?.art)

  $effect(() => {
    const id = ++run
    remote = null
    error = ''
    sure = false
    const ask = { album: () => invoke('album', { id: view.id }), playlist: () => invoke('playlist', { id: view.id }), link: () => invoke('open_link', { url: view.url }) }[view.name]
    ask?.().then((r) => id === run && (remote = r), (e) => id === run && (error = e))
  })

  function keep() {
    const { list } = keepList(data, view.url ?? `${view.name}/${view.id}`)
    toast(`${data.title} saved to your playlists`)
    go('mine', { id: list.id })
  }
  async function addFolder() {
    const dir = await open({ directory: true, title: 'Choose a music folder' })
    if (!dir || library.folders.includes(dir)) return
    library.folders.push(dir)
    save()
    scan()
  }
  function dropFolder(dir) {
    library.folders = library.folders.filter((f) => f !== dir)
    save()
    scan()
  }
  function remove() {
    if (!sure) return (sure = true)
    library.playlists = library.playlists.filter((p) => p.id !== view.id)
    save()
    go('home')
  }
</script>

<div class="page">
  {#if error}
    <p class="note">{error}</p>
  {:else if !data}
    <p class="note">{view.name === 'link' ? 'Reading that link…' : 'Loading…'}</p>
  {:else}
    {#if data.tracks.length || !view.seed}<Backdrop tracks={data.tracks} artist={data.artistId ? { id: data.artistId, name: data.subtitle } : null} figure={{ liked: 1, history: 2, files: 0 }[view.name] ?? 1} look={{ key: `page ${data.title}`, art, hue: { liked: 352, history: 205, files: 95 }[view.name] }} spot={{ x: 0.76, y: 0.32 }} />{/if}
    <header>
      <div class="cover"><Case url={art} size="var(--art, 250px)" out spin={player.playing && player.context === data.title} /></div>
      <div>
        <p class="dim">{data.kind}</p>
        {#if mine}<input class="name" value={mine.title} onchange={(e) => { mine.title = e.target.value.trim() || mine.title; save() }} aria-label="Playlist name" />
        {:else}<Poster text={data.title} />{/if}
        <p>
          {#if data.artistId}<button class="link" onclick={() => go('artist', { id: data.artistId })}>{data.subtitle}</button>{:else if data.subtitle}{data.subtitle}{/if}
          <span class="dim">{data.tracks.length || !view.seed ? total(data.tracks) : '\u00a0'}{data.detail ? `, ${data.detail}` : ''}</span>
        </p>
        {#if data.count > data.tracks.length}<p class="dim">{data.tracks.length} of {data.count} songs are here. A link only gives the first ones, so import a CSV file in the library for the rest.</p>{/if}
      </div>
    </header>
    <div class="acts">
      {#if data.tracks.length}
        <button class="play" onclick={() => playList(data.tracks, 0, data.title)} aria-label="Play"><Icon name="play" size={22} /></button>
        <button class="icon" onclick={() => shufflePlay(data.tracks, data.title)} aria-label="Shuffle"><Icon name="shuffle" size={22} /></button>
      {/if}
      {#if remote && data.tracks.length}<button class="pill" onclick={keep}>Save to playlists</button>{/if}
      {#if view.name === 'files' && desktop}
        <button class="pill" onclick={addFolder}>Add folder</button>
        {#each library.folders as f}<button class="pill dim" onclick={() => dropFolder(f)} title="Stop using this folder. Your files stay where they are.">{f.split(/[\\/]/).pop()} ✕</button>{/each}
      {/if}
      {#if mine}<button class="pill dim" onclick={remove} onblur={() => (sure = false)}>{sure ? 'Click again to delete' : 'Delete playlist'}</button>{/if}
    </div>
    {#if data.tracks.length}<Tracks tracks={data.tracks} context={data.title} playlist={mine} album={data.kind !== 'Album'} />
    {:else}<p class="note">{data.empty}</p>{/if}
  {/if}
</div>

<style>
  header { display: flex; align-items: center; gap: 36px; }
  header > div:last-child { min-width: 0; flex: 1; max-width: min(760px, 42%); }
  .cover { view-transition-name: cover; flex: none; }
  @media (max-width: 760px) { header { --art: 150px; flex-direction: column; align-items: stretch; gap: 20px; } header > div:last-child { max-width: none; } }
  header :global(h1) { margin: 14px 0 18px; }
  .name { font: 800 clamp(38px, 5.4vw, 76px) / 0.9 var(--display); letter-spacing: -0.045em; text-transform: uppercase; color: var(--ink); filter: var(--press); margin: 14px 0 18px; }
  .name { width: 100%; background: none; border: 0; outline-offset: 6px; user-select: text; }
  header p { text-shadow: 0 0 3px var(--bg), 0 0 10px var(--bg), 0 0 22px var(--bg); }
  header p:not(:first-child) { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; line-clamp: 4; overflow: hidden; }
  header .link { font-weight: 600; margin-right: 10px; }
  .acts { display: flex; align-items: center; gap: 12px; margin: 24px 0 18px; flex-wrap: wrap; }
</style>
