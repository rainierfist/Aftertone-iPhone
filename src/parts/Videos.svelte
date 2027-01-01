<script>
  // An artist's music videos. The one in front comes to life for a moment: its picture starts to move from just where it
  // stands, without sound, and throws its light on the page around it. Under a mouse that is whichever one it rests on.
  // The desktop opens a video in the full player; an iPhone in its own video player.
  import Icon from './Icon.svelte'
  import Arrows from './Arrows.svelte'
  import Swap from './Swap.svelte'
  import { iphone, native } from '../lib/iphone.js'
  import { desktop, invoke, STREAM } from '../lib/api.svelte.js'
  import { tapLight } from '../lib/afterglow.js'
  import { flowRow, frontOf } from '../lib/drag.js'
  import { calm, melt } from '../lib/motion.js'
  import { nav, go, openMenu, showStage } from '../lib/nav.svelte.js'
  import { playList } from '../lib/player.svelte.js'
  import { toast } from '../lib/library.svelte.js'
  import Still from './Still.svelte'
  import { costly, filmFrame, frameOf, pictureOf, songOf } from '../lib/films.js'
  import { foresee, watch as play } from '../lib/ownfilm.svelte.js'
  let { title, items } = $props()
  let row = $state()
  let whole = $state(false)
  let opening = $state('')
  const flow = flowRow({ snap: true })

  let front = $state(0)
  let over = $state(-1) // under the mouse
  let seen = $state(false)
  let live = $state(-1) // whose film runs
  let runs = $state(false)
  let reel = $state.raw({}) // what runs there: { src, at, zoom }
  let fetching = $state(-1)
  const wanted = $derived(!seen || nav.stage || calm.matches ? -1 : over >= 0 ? over : whole ? -1 : front)
  // Going past is not stopping. Each film runs once, until another was looked at.
  let done = -1
  $effect(() => {
    const i = wanted
    if (i !== done) done = -1
    fetching = -1
    if (i < 0 || i === done || !items[i]) return void (live = -1)
    if (i === live) return
    live = -1
    const t = setTimeout(async () => {
      const found = await running(items[i], i)
      if (i !== wanted) return
      fetching = -1
      if (found) [reel, live] = [found, i]
    }, items[i].clip ? 420 : 800)
    return () => clearTimeout(t)
  })
  $effect(() => { live; runs = false })
  // The first ones in sight without a clip are looked up once the page rests, so they move as soon as a mouse stays.
  $effect(() => {
    if (!seen || nav.stage || calm.matches) return
    const near = items.slice(front, front + 3).filter((v) => !v.clip).map((v) => v.film), t = setTimeout(() => near.forEach(foresee), 900)
    return () => clearTimeout(t)
  })
  async function running(v, i) {
    if (v.clip) {
      if (await costly()) return
      const f = await frameOf(v.clip)
      return { src: v.clip, at: f?.at ?? 0, zoom: f?.zoom ?? 1 }
    }
    // Without a clip the film itself is opened, where its picture was taken, for a mouse that stays.
    if (!desktop || over !== i) return
    fetching = i
    const { part = 0.25, zoom, poor } = await pictureOf(v)
    if (!v.film) return
    const [film, own] = await Promise.all([invoke('preview', { film: v.film }).catch(() => null), poor && filmFrame(v)])
    return film && { src: STREAM + film.key, at: own?.at ?? film.duration * part, zoom: own?.zoom ?? zoom, most: 24 }
  }
  function watchRow(node) {
    const io = new IntersectionObserver(([e]) => (seen = e.isIntersecting), { threshold: 0.6 })
    io.observe(node)
    return () => io.disconnect()
  }
  const rest = (i) => { done = i; live = -1 }
  // It is laid over the picture once it shows the very same one, and starts from there.
  const begin = (e) => { const film = e.currentTarget; film.play().then(() => (runs = true), () => {}) }

  // The light of the picture: a few dots of it, drawn large, so that it is soft without the work of a blur.
  const glow = (card) => (canvas) => {
    const c = canvas.getContext('2d')
    let timer
    const draw = () => {
      const from = card()?.querySelector('video.runs') ?? card()?.querySelector('img')
      try { c.drawImage(from, 0, 0, 16, 9) } catch {} // not loaded yet
      timer = setTimeout(draw, 120)
    }
    draw()
    return () => clearTimeout(timer)
  }

  async function watch(e, i) {
    tapLight(e)
    if (!iphone) {
      playList(items.map(songOf), i, title)
      nav.panel = 'video'
      return showStage(true)
    }
    if (opening) return
    const v = items[i]
    opening = v.id
    try {
      await play(v.film || await find(v))
    } catch {
      toast('That video can’t be shown here, so you hear it instead.')
      playList([songOf(v)], 0, title)
    } finally { opening = '' }
  }
  async function find(v) {
    const candidates = await invoke('search_source', { source: 'videos', query: `${v.artist} ${v.title} official video` })
    const id = await native('aftertone', { cmd: 'match', track: songOf(v), candidates, least: 0.55 })
    if (!id) throw 'No video'
    return id.slice(3)
  }
  const visit = (name, id) => go('artist', id ? { url: `https://open.spotify.com/artist/${id}`, seed: { kind: 'artist', title: name } } : { by: name, seed: { kind: 'artist', title: name } })
</script>

<section>
  <header><h2>{title}</h2>
    {#if !whole}<Arrows {row} about={title} />{/if}
    {#if items.length > 3}<button class="pill" onclick={(e) => { tapLight(e); whole = !whole; row.scrollLeft = 0; front = 0 }} aria-expanded={whole}><Swap text={whole ? 'Show less' : 'Show all'} /></button>{/if}
  </header>
  {#key whole}<div class={['row', { whole }]} bind:this={row} role="list" in:melt={{ ms: 320 }} onscroll={() => (front = frontOf(row))} onpointerleave={() => (over = -1)} {@attach !whole && flow} {@attach watchRow}>
    {#each items as v, i (v.id)}
      <article role="listitem" onpointerenter={(e) => e.pointerType === 'mouse' && (over = i)}>
        {#if wanted === i}<canvas width="16" height="9" aria-hidden="true" in:melt={{ ms: 900 }} out:melt={{ ms: 600 }} {@attach glow(() => row.children[i])}></canvas>{/if}
        <div class="sway">
          <button class={['film', { pending: opening === v.id || fetching === i }]} onclick={(e) => watch(e, i)} aria-label="Watch {v.title}">
            <span class="lens">
              <Still film={v} near={i < front + (iphone ? 3 : 7)} />
              {#if live === i}<video class={{ runs }} style:--zoom={reel.zoom} src={reel.src} muted playsinline disablepictureinpicture preload="auto" onloadedmetadata={(e) => (e.currentTarget.currentTime = reel.at || 0.01)} onseeked={begin}
                ontimeupdate={(e) => reel.most && e.currentTarget.currentTime > reel.at + reel.most && rest(i)} onended={() => rest(i)} onerror={() => rest(i)} out:melt={{ ms: 500 }}></video>{/if}
            </span>
            <i><Icon name="play" size={18} /></i>
          </button>
          <div class="words">
            <div>
              <strong>{v.title}</strong>
              <p class="dim">{#if v.explicit}<abbr title="Explicit">E</abbr>{/if}{#each v.people as [name, id], n}{n ? ', ' : ''}<button class="link" onclick={() => visit(name, id)}>{name}</button>{/each}</p>
            </div>
            <button class="icon" data-menu onclick={(e) => openMenu(e, songOf(v))} aria-label="More for {v.title}"><Icon name="more" /></button>
          </div>
        </div>
      </article>
    {/each}
  </div>{/key}
</section>

<style>
  section { margin-top: 52px; }
  header { display: flex; align-items: center; gap: 12px; min-height: 38px; margin: -6px 0; }
  header .pill { position: relative; }
  header > h2:only-of-type { margin-right: auto; }
  /* Room around the films for their light, which would end at the edge of the row. */
  .row { display: grid; grid-auto-flow: column; grid-auto-columns: 348px; gap: 20px; margin: -18px calc(var(--r) * -1) -40px calc(var(--l) * -1); padding: 40px var(--r) 46px var(--l); scroll-padding-left: var(--l); overflow-x: auto; overflow-y: clip; scrollbar-width: none; user-select: none; cursor: grab; }
  .row .film { cursor: grab; }
  .row:global(.dragging), .row:global(.dragging) button { cursor: grabbing; }
  .whole { grid-auto-flow: row; grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr)); gap: 26px 20px; overflow: visible; cursor: default; }
  .whole .film { cursor: pointer; }
  article { position: relative; min-width: 0; }
  .sway { --shape: 16 / 9; --corner: 14px; }
  canvas { position: absolute; z-index: -1; left: -9%; top: -16%; width: 118%; height: auto; aspect-ratio: 16 / 9; opacity: 0.62; pointer-events: none; mask: radial-gradient(closest-side, #000 52%, transparent); }
  article { isolation: isolate; }
  .film { position: relative; display: block; width: 100%; aspect-ratio: 16 / 9; border-radius: 14px; overflow: hidden; isolation: isolate; background: var(--raise); }
  .film::after { content: ''; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.1); pointer-events: none; }
  .lens { position: absolute; inset: 0; transition: scale 0.6s cubic-bezier(0.2, 0.8, 0.2, 1); }
  .film:hover .lens { scale: 1.035; }
  video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; scale: var(--zoom, 1); opacity: 0; transition: opacity 0.25s; }
  video.runs { opacity: 1; }
  .film > i:not(:global(.after)) { position: absolute; right: 12px; bottom: 12px; display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; background: var(--text); color: var(--bg); box-shadow: 0 4px 14px rgb(0 0 0 / 0.35); }
  @media (hover: hover) { /* the pictures speak for themselves until one is pointed at */
    .film > i:not(:global(.after)) { opacity: 0; translate: 0 8px; transition: opacity 0.24s, translate 0.36s cubic-bezier(0.2, 0.9, 0.25, 1); }
    .film:is(:hover, :focus-visible, .pending) > i:not(:global(.after)) { opacity: 1; translate: 0; }
  }
  .words { display: flex; align-items: start; gap: 6px; margin-top: 12px; }
  .words > div { flex: 1; min-width: 0; }
  strong { font-size: 16px; font-weight: 650; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 1; line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
  p { margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  abbr { display: inline-grid; place-items: center; width: 15px; height: 15px; margin-right: 7px; border-radius: 3px; background: var(--line); font-size: 10px; font-weight: 700; text-decoration: none; }
  @media (max-width: 760px) { .row { grid-auto-columns: min(82vw, 348px); gap: 14px; scroll-snap-type: x mandatory; } .whole { scroll-snap-type: none; } article { scroll-snap-align: start; scroll-snap-stop: always; } .film > i:not(:global(.after)) { width: 48px; height: 48px; } }
</style>
