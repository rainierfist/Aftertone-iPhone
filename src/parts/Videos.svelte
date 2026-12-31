<script>
  // An artist's videos. The desktop shows one in the full player; an iPhone in its own video player.
  import Icon from './Icon.svelte'
  import { iphone, native } from '../lib/iphone.js'
  import { tapLight } from '../lib/afterglow.js'
  import { dragRow } from '../lib/drag.js'
  import { nav, openMenu, showStage } from '../lib/nav.svelte.js'
  import { playList } from '../lib/player.svelte.js'
  import { toast } from '../lib/library.svelte.js'
  let { title, items } = $props()
  let opening = $state('')
  async function watch(e, i) {
    tapLight(e)
    if (!iphone) {
      playList(items, i, title)
      nav.panel = 'video'
      return showStage(true)
    }
    if (opening) return
    opening = items[i].id
    try { await native('watch', { videoId: opening.slice(3) }) } catch {
      toast('That video can’t be shown here, so you hear it instead.')
      playList([items[i]], 0, title)
    } finally { opening = '' }
  }
</script>

<section>
  <h2>{title}</h2>
  <div class="row" {@attach dragRow}>
    {#each items as v, i (v.id)}
      <article>
        <button class={['film', { pending: opening === v.id }]} onclick={(e) => watch(e, i)} aria-label="Watch {v.title}"><img src={v.art} alt="" loading="lazy" draggable="false" /><i><Icon name="play" size={18} /></i></button>
        <div><strong>{v.title}</strong><button class="icon" data-menu onclick={(e) => openMenu(e, v)} aria-label="More for {v.title}"><Icon name="more" /></button></div>
      </article>
    {/each}
  </div>
</section>

<style>
  section { margin-top: 52px; }
  .row { display: grid; grid-auto-flow: column; grid-auto-columns: 292px; gap: 18px; margin: 16px calc(var(--r) * -1) 0 calc(var(--l) * -1); padding: 0 var(--r) 6px var(--l); overflow-x: auto; scrollbar-width: none; user-select: none; }
  .row, .film { cursor: grab; }
  .row:global(.dragging), .row:global(.dragging) button { cursor: grabbing; }
  .film { position: relative; display: block; width: 100%; aspect-ratio: 16 / 9; border-radius: 16px; overflow: hidden; background: var(--raise); }
  img { width: 100%; height: 100%; object-fit: cover; transition: scale 0.6s cubic-bezier(0.2, 0.8, 0.2, 1); }
  .film:hover img { scale: 1.05; }
  .film > i:not(:global(.after)) { position: absolute; right: 10px; bottom: 10px; display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; background: var(--text); color: var(--bg); }
  article div { display: flex; align-items: start; gap: 6px; margin-top: 8px; }
  strong { flex: 1; min-width: 0; padding-top: 6px; font-weight: 600; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  @media (max-width: 760px) { .row { grid-auto-columns: min(76vw, 292px); gap: 14px; } }
</style>
