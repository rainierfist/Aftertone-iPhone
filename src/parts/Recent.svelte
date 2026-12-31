<script>
  // What was opened from a search, to go back to with one press.
  import Art from './Art.svelte'
  import Icon from './Icon.svelte'
  import { invoke } from '../lib/api.svelte.js'
  import { tapLight } from '../lib/afterglow.js'
  import { go } from '../lib/nav.svelte.js'
  import { playList, prepare } from '../lib/player.svelte.js'
  import { library, recents, keepRecent, dropRecent, isLiked, toggleLike, keepList, toast } from '../lib/library.svelte.js'
  import { melt, shift } from '../lib/motion.js'
  const KIND = { artist: 'Artist', album: 'Album', playlist: 'Playlist', link: 'Playlist', mix: 'Radio' }
  const key = (r) => r.kind + (r.track?.id ?? r.url ?? r.id)
  const about = (r) => r.track ? ['Song', r.track.artist] : [KIND[r.kind], ['album', 'link'].includes(r.kind) ? r.subtitle : '']
  const from = (r) => r.url ?? `${r.kind}/${r.id}`
  const kept = (r) => library.playlists.some((p) => p.from === from(r))

  function open(e, r) {
    tapLight(e, e.currentTarget.parentElement)
    keepRecent(r)
    if (r.track) playList([r.track], 0, 'Recent searches')
    else go(r.kind, { ...(r.url ? { url: r.url } : { id: r.id }), seed: r.kind === 'artist' && !r.art ? undefined : { ...r } })
  }
  async function keep(e, r) {
    const row = e.currentTarget.parentElement
    if (r.track) { if (!isLiked(r.track)) tapLight(e, row); return toggleLike(r.track) }
    tapLight(e, row)
    try {
      keepList(await (r.url ? invoke('open_link', { url: r.url }) : invoke(r.kind, { id: r.id })), from(r))
      toast(`${r.title} saved to your playlists`)
    } catch (e) { toast(`${r.title} could not be saved. ${e}`) }
  }
</script>

<h2>Recent searches</h2>
<ul>
  {#each recents() as r (key(r))}
    {@const [kind, by] = about(r)}
    {@const title = r.track?.title ?? r.title}
    {@const on = r.track ? isLiked(r.track) : kept(r)}
    <li animate:shift out:melt={{ ms: 160 }}>
      <button class="open" onclick={(e) => open(e, r)} onpointerenter={() => r.track && prepare(r.track)} onpointerleave={() => r.track && prepare()}>
        <Art track={r.track} url={r.art} size={48} round={r.kind === 'artist'} artist={r.kind === 'artist' ? title : ''} />
        <span><strong class="clip">{title}</strong><small class="dim"><b>{kind}</b>{#if by}<i class="clip">{by}</i>{/if}</small></span>
      </button>
      {#if r.kind !== 'artist'}<button class={['icon', { on }]} disabled={on && !r.track} onclick={(e) => keep(e, r)} aria-label={r.track ? `${on ? 'Unlike' : 'Like'} ${title}` : `Save ${title}`}><Icon name={r.track ? (on ? 'hearted' : 'heart') : on ? 'check' : 'plus'} size={20} /></button>{/if}
      <button class="icon" onclick={() => dropRecent(r)} aria-label="Remove {title} from recent searches"><Icon name="close" size={18} /></button>
    </li>
  {/each}
</ul>
<button class="pill clear" onclick={(e) => { tapLight(e); setTimeout(dropRecent, 180) }}>Clear recent searches</button>

<style>
  h2 { margin: 6px 0 10px; }
  ul { list-style: none; margin: 0 -10px; padding: 0; max-width: 760px; }
  li { position: relative; display: flex; align-items: center; height: 64px; padding: 0 4px 0 10px; border-radius: 12px; }
  li:hover { background: var(--raise); }
  .open { display: flex; align-items: center; gap: 14px; flex: 1; min-width: 0; height: 100%; }
  .open > span:last-child { display: grid; min-width: 0; }
  strong { font-weight: 600; font-size: 16px; }
  small { display: flex; gap: 8px; min-width: 0; font-size: 13px; }
  b { font-weight: 650; color: var(--accent); }
  i { font-style: normal; }
  .icon { width: 42px; height: 56px; border-radius: 14px; }
  .icon:disabled { opacity: 1; }
  .clear { position: relative; display: block; margin: 26px auto 0; min-height: 44px; padding: 0 22px; }
</style>
