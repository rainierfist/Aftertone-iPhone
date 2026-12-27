<script>
  import { iphone, native } from '../lib/iphone.js'
  import { melt } from '../lib/motion.js'
  import { nav, go } from '../lib/nav.svelte.js'
  import { player, current, playNext, enqueue } from '../lib/player.svelte.js'
  import { library, local, isLiked, toggleLike, addTo, createPlaylist, save, toast } from '../lib/library.svelte.js'
  const m = $derived(nav.menu)
  const sound = $derived(m.track.id === current()?.id ? player.media : null)
  const quality = (s) => [s.source, [s.lossless ? 'Lossless' : '', s.codec, s.kbps ? `${s.kbps} kbps` : ''].filter(Boolean).join(' ')].join(', ')
  let el = $state()
  const x = $derived(Math.min(m.x, innerWidth - 240))
  const y = $derived(Math.max(8, Math.min(m.y, innerHeight - (el?.offsetHeight ?? 300) - 12)))
  const act = (fn) => () => { const { track, playlist } = nav.menu; nav.menu = null; fn(track, playlist) }

  const downloaded = $derived(iphone && local.tracks.some(t=>t.id===m.track.id))
  async function offline(t, remove) {
    try {
      if (!remove) toast('Saving ' + t.title + '…')
      await native(remove ? 'remove' : 'download', {track:t})
      local.tracks = await native('local_tracks')
      toast(remove ? 'Download removed' : 'Saved offline')
    } catch (e) { toast(String(e)) }
  }
  function removeFrom(t, p) {
    p.tracks = p.tracks.filter((x) => x.id !== t.id)
    save()
  }
</script>

<svelte:window onclick={() => (nav.menu = null)} onkeydown={(e) => e.key === 'Escape' && (nav.menu = null)} onresize={() => (nav.menu = null)} />

<div class="menu" bind:this={el} style:left="{x}px" style:top="{y}px" role="menu" out:melt={{ ms: 150, grow: 0.97 }}>
  <button role="menuitem" onclick={act(playNext)}>Play next</button>
  <button role="menuitem" onclick={act(enqueue)}>Add to queue</button>
  <button role="menuitem" onclick={act(toggleLike)}>{isLiked(m.track) ? 'Remove from liked songs' : 'Like'}</button>
  {#if m.track.artistId}<button role="menuitem" onclick={act((t) => go('artist', { id: t.artistId }))}>Go to artist</button>{/if}
  {#if m.track.albumId}<button role="menuitem" onclick={act((t) => go('album', { id: t.albumId }))}>Go to album</button>{/if}
  {#if iphone}
    <button role="menuitem" onclick={act(t=>offline(t,local.tracks.some(x=>x.id===t.id)))}>{downloaded ? 'Remove download' : 'Save offline'}</button>
  {/if}
  {#if sound && !iphone}<button role="menuitem" onclick={act(() => (nav.versions = true))}>Choose another version<small class="clip dim">{quality(sound)}</small></button>{/if}
  {#if m.playlist}<button role="menuitem" onclick={act(removeFrom)}>Remove from this playlist</button>{/if}
  <hr />
  <span class="dim">Add to playlist</span>
  <div>
    <button role="menuitem" onclick={act((t) => { const p = createPlaylist(t.title, [t]); toast('Playlist created'); go('mine', { id: p.id }) })}>New playlist</button>
    {#each library.playlists as p (p.id)}
      <button class="clip" role="menuitem" onclick={act((t) => addTo(p, t))}>{p.title}</button>
    {/each}
  </div>
</div>

<style>
  .menu { position: fixed; z-index: 50; width: 228px; padding: 6px; border-radius: 16px; background: var(--solid); box-shadow: 0 12px 40px rgb(0 0 0 / 0.5); display: grid; }
  .menu div { display: grid; max-height: 180px; overflow-y: auto; }
  button { padding: 8px 10px; border-radius: 7px; }
  button:hover, button:focus-visible { background: var(--line); }
  small { display: block; font-size: 12px; }
  hr { border: 0; border-top: 1px solid var(--line); margin: 6px 4px; }
  span { padding: 4px 10px; font-size: 12px; }
</style>
