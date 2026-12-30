<script>
  // A song's menu: a pane of glass that grows out of the button pressed, with the light going round its rim.
  // `lists` opens it on the playlists alone.
  import { iphone, native } from '../lib/iphone.js'
  import { afterglow, tapLight } from '../lib/afterglow.js'
  import { glass } from '../lib/glass.js'
  import { calm, fold } from '../lib/motion.js'
  import { nav, go, drawn } from '../lib/nav.svelte.js'
  import { player, current, playNext, enqueue, visit } from '../lib/player.svelte.js'
  import { library, local, isLiked, toggleLike, addTo, createPlaylist, save, toast } from '../lib/library.svelte.js'
  import { backOut, cubicOut } from 'svelte/easing'
  import Art from './Art.svelte'
  import Icon from './Icon.svelte'
  import Swap from './Swap.svelte'
  const m = nav.menu // every menu is a new one, see App
  const sound = $derived(m.track.id === current()?.id ? player.media : null)
  const quality = (s) => [s.source, [s.lossless ? 'Lossless' : '', s.codec, s.kbps ? `${s.kbps} kbps` : ''].filter(Boolean).join(' ')].join(', ')
  let el = $state()
  let choosing = $state(!!m.lists)
  let done = false

  // Below what was pressed when it fits there, else above, on the side with more room.
  const at = m.button?.getBoundingClientRect() ?? { left: m.x, right: m.x, top: m.y, bottom: m.y }
  const [W, EDGE] = [264, 10]
  const left = Math.max(EDGE, Math.min(m.button ? at.right - W + 6 : m.x, innerWidth - W - EDGE))
  let up = $state(false)
  const room = $derived(up ? at.top - (nav.phone ? 60 : 16) : innerHeight - at.bottom - (nav.phone ? 34 : 16))
  function settle(node) {
    const below = innerHeight - at.bottom - 34
    const items = node.querySelector('.items')
    up = node.offsetHeight - items.clientHeight + items.scrollHeight > below && at.top > below
  }
  const grow = (node, { ms, from, easing }) => ({ duration: calm.matches ? 0 : ms, easing,
    css: (t, u) => `opacity: ${Math.min(1, t * 1.6)}; transform: scale(${1 - u * (1 - from)}); transform-origin: ${(at.left + at.right) / 2 - left}px ${up ? '100%' : '0'}` })
  $effect(() => afterglow(el, m.button ?? { clientX: m.x, clientY: m.y }))

  const close = () => { if (nav.menu === m) nav.menu = null }
  // The light starts first, what it stands for follows two frames later, and the menu leaves once the light has crossed.
  const act = (fn) => (e) => {
    if (done) return
    done = true
    tapLight(e)
    drawn(() => fn(m.track, m.playlist))
    setTimeout(close, 210)
  }
  // A press elsewhere only closes the menu, except on another song's button, which brings its own. Once it is
  // leaving, presses count again.
  function outside(e) {
    if (done || nav.menu !== m || el.contains(e.target) || e.target.closest?.('[data-menu]')) return
    close()
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  const downloaded = $derived(iphone && local.tracks.some((t) => t.id === m.track.id))
  async function offline(t, remove) {
    try {
      if (!remove) toast('Saving ' + t.title + '…')
      await native(remove ? 'remove' : 'download', {track:t})
      local.tracks = await native('local_tracks')
      toast(!remove ? 'Saved offline' : t.id.startsWith('file:') ? 'File removed' : 'Download removed')
    } catch (e) { toast(String(e)) }
  }
  function removeFrom(t, p) {
    p.tracks = p.tracks.filter((x) => x.id !== t.id)
    save()
  }
</script>

<svelte:window onclickcapture={outside} onscrollcapture={(e) => e.target.tagName === 'MAIN' && close()} onresize={close} onkeydown={(e) => e.key === 'Escape' && close()} />

<div class={['menu', { phone: nav.phone }]} bind:this={el} role="menu" style:width="{W}px" style:left="{left}px" style:max-height="{room}px"
  style:top={up ? 'auto' : `${at.bottom + 6}px`} style:bottom={up ? `${innerHeight - at.top + 6}px` : 'auto'}
  {@attach settle} {@attach glass} in:grow|global={{ ms: 340, from: 0.55, easing: backOut }} out:grow|global={{ ms: 170, from: 0.86, easing: cubicOut }}>
  <i class="rim" aria-hidden="true"></i>
  <div class="song"><Art track={m.track} size={44} /><span><strong class="clip">{m.track.title}</strong><small class="clip dim">{m.lists ? 'Add to a playlist' : m.track.artist}</small></span></div>
  <div class="items">
    {#if !m.lists}
      <button role="menuitem" onclick={act(playNext)}><Icon name="after" size={20} />Play next</button>
      <button role="menuitem" onclick={act(enqueue)}><Icon name="queue" size={20} />Add to queue</button>
      <button role="menuitem" class={{ on: isLiked(m.track) }} onclick={act(toggleLike)}><Icon name={isLiked(m.track) ? 'hearted' : 'heart'} size={20} /><Swap text={isLiked(m.track) ? 'Remove from liked songs' : 'Like'} /></button>
      <button role="menuitem" aria-expanded={choosing} onclick={(e) => { tapLight(e); choosing = !choosing }}><Icon name="plus" size={20} />Add to playlist<b class={{ choosing }}><Icon name="down" size={16} /></b></button>
    {/if}
    {#if choosing}
      <div class={['lists', { alone: m.lists }]} transition:fold>
        <button role="menuitem" onclick={act((t) => { const p = createPlaylist(t.title, [t]); toast('Playlist created'); go('mine', { id: p.id }) })}><i class="new"><Icon name="plus" size={18} /></i>New playlist</button>
        {#each library.playlists as p (p.id)}
          <button role="menuitem" onclick={act((t) => addTo(p, t))}><Art url={p.cover || p.art} track={p.cover || p.art ? null : p.tracks[0]} size={34} /><span class="clip">{p.title}</span></button>
        {/each}
      </div>
    {/if}
    {#if !m.lists}
      {#if m.track.artist}<button role="menuitem" onclick={act((t) => visit('artist', t))}><Icon name="person" size={20} />Go to artist</button>{/if}
      {#if m.track.albumId || m.track.album}<button role="menuitem" onclick={act((t) => visit('album', t))}><Icon name="disc" size={20} />Go to album</button>{/if}
      {#if iphone}<button role="menuitem" onclick={act((t) => offline(t, downloaded))}><Icon name={downloaded ? 'close' : 'save'} size={20} />{downloaded ? m.track.id.startsWith('file:') ? 'Remove file' : 'Remove download' : 'Save offline'}</button>{/if}
      {#if sound && !iphone}<button role="menuitem" onclick={act(() => (nav.versions = true))}><Icon name="swap" size={20} /><span>Choose another version<small class="clip dim">{quality(sound)}</small></span></button>{/if}
      {#if m.playlist}<button role="menuitem" onclick={act(removeFrom)}><Icon name="close" size={20} />Remove from this playlist</button>{/if}
    {/if}
  </div>
</div>

<style>
  .menu { position: fixed; z-index: 50; display: flex; flex-direction: column; border-radius: 24px; background: oklch(0.2 calc(var(--c) * 0.2) var(--h) / 0.8); will-change: transform, opacity; }
  .song { display: flex; align-items: center; gap: 12px; padding: 12px 14px 8px; }
  .song span { display: grid; min-width: 0; }
  strong { font-weight: 700; }
  small { display: block; font-size: 12.5px; }
  .items { overflow-y: auto; scrollbar-width: none; overscroll-behavior: contain; padding: 0 7px 7px; min-height: 0; border-radius: 0 0 24px 24px; }
  button { position: relative; display: flex; align-items: center; gap: 13px; width: 100%; min-height: 40px; padding: 4px 10px; border-radius: 14px; font-weight: 550; transition: background 0.18s; }
  button > :global(svg) { flex: none; color: var(--dim); transition: color 0.18s; }
  button:hover, button:focus-visible { background: var(--raise); }
  button:hover > :global(svg), .on > :global(svg) { color: var(--accent); }
  button:active { background: var(--hover); }
  button > span { min-width: 0; }
  b { margin-left: auto; color: var(--dim); transition: rotate 0.3s cubic-bezier(0.2, 0.8, 0.2, 1); }
  .choosing { rotate: 180deg; }
  .lists { padding-left: 12px; }
  .alone { padding-left: 0; }
  .lists button { min-height: 44px; }
  .new { display: grid; place-items: center; flex: none; width: 34px; height: 34px; border-radius: 5px; background: var(--raise); }
  .phone button { min-height: 44px; }
</style>
