<script>
  import { page, recall } from '../lib/api.svelte.js'
  import Icon from '../parts/Icon.svelte'
  import Backdrop from '../parts/Backdrop.svelte'
  import Poster from '../parts/Poster.svelte'
  import Cards from '../parts/Cards.svelte'
  import Releases from '../parts/Releases.svelte'
  import Swap from '../parts/Swap.svelte'
  import Tracks from '../parts/Tracks.svelte'
  import Videos from '../parts/Videos.svelte'
  import { playList, shufflePlay } from '../lib/player.svelte.js'
  import { afterglow, tapLight } from '../lib/afterglow.js'
  import { headline, sized } from '../lib/format.js'
  import Pictures from '../parts/Pictures.svelte'
  import { fold, melt, giveWay } from '../lib/motion.js'
  let { id, seed } = $props()
  let picking = $state(false)
  let whole = $state(false)
  let reading = $state(false)
  const short = (n) => Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n)

  // A page seen before is there at once. A new one stands with the name and photo that led to it while the rest is asked.
  let data = $state.raw(recall('artist', { id }) ?? null)
  let error = $state('')
  if (!data) page('artist', { id }).then((r) => (data = r), (e) => (error = String(e)))
  const blank = { fans: 0, tracks: [], albums: [], related: [] }
  const a = $derived(data ?? (seed ? { ...blank, name: seed.title, art: (seed.art ?? '').replace('/500x500-', '/1000x1000-') } : null))

  let about = $state.raw(null)
  let lists = $state.raw([])
  let guest = $state.raw([])
  $effect(() => {
    if (!data) return
    const { name, art } = data
    const ask = (cmd, args, set) => {
      const had = recall(cmd, args)
      if (had !== undefined) set(had)
      else page(cmd, args).then(set, () => {})
    }
    ask('about', { name }, (r) => (about = r))
    ask('featuring', { id, name, art }, (r) => (lists = r))
    ask('appears', { name }, (r) => (guest = r))
  })

  const plain = (t) => headline(t).replace(/ - .*$/, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  const plays = $derived(new Map(about?.plays?.map(([title, n]) => [plain(title), n])))
  const note = (t) => plays.get(plain(t.title)) ?? (plain(t.album) === plain(t.title) ? 'Single' : t.album)
</script>

{#if error && !a}
  <p class="page note">{error}</p>
{:else if !a}
  <p class="page note" out:giveWay>Loading…</p>
{:else}
  <div class="page">
    {#if a.art || data}<Backdrop photo={a.art?.includes('/artist//') ? '' : a.art} artist={{ id, name: a.name }} tracks={a.tracks} look={{ key: `artist ${a.name}`, art: a.art }} />{/if}
    <header class="hero">
      <Poster text={a.name} tall={150} />
      <dl class={{ here: data }}>
        <div><dt>{data ? short(a.fans) : '\u00a0'}</dt><dd>Fans on Deezer</dd></div>
        <div><dt>{data ? a.albums.length : '\u00a0'}</dt><dd>Releases</dd></div>
        {#if about?.audience}<div in:melt={{ ms: 320 }}><dt>{about.audience.split(' ')[0]}</dt><dd>{about.audience.split(' ').slice(1).join(' ').replace(/^m/, 'M')}</dd></div>{/if}
      </dl>
      <div class="acts">
        <button class="play" disabled={!a.tracks.length} onclick={(e) => { afterglow(e.currentTarget, e); playList(a.tracks, 0, a.name) }} aria-label="Play {a.name}"><Icon name="play" size={24} /></button>
        <button class="icon" disabled={!a.tracks.length} onclick={() => shufflePlay(a.tracks, a.name)} aria-label="Shuffle"><Icon name="shuffle" size={22} /></button>
        <button class={['pill', { on: picking }]} onclick={(e) => { tapLight(e); picking = !picking }} aria-expanded={picking}>Change picture</button>
      </div>
      {#if picking}<div class="room" transition:fold><Pictures name={a.name} art={a.art?.includes('/artist//') ? '' : a.art} /></div>{/if}
    </header>
    {#if error}<p class="note">{error}</p>{/if}
    {#if data}<div class="rest" in:melt={{ ms: 360 }}>
      {#if a.tracks.length}<section>
        <div class="head"><h2>Popular</h2>{#if a.tracks.length > 5}<button class="pill" onclick={(e) => { tapLight(e); whole = !whole }} aria-expanded={whole}><Swap text={whole ? 'Show less' : 'Show all'} /></button>{/if}</div>
        <Tracks tracks={whole ? a.tracks : a.tracks.slice(0, 5)} context={a.name} album={false} ranked {note} />
      </section>{/if}
      {#if a.albums.length}<Releases items={a.albums} />{/if}
      {#if lists.length}<div transition:fold><Cards title="Featuring {a.name}" items={lists} /></div>{/if}
      {#if about?.videos?.length}<div transition:fold><Videos title="Music videos" items={about.videos} /></div>{/if}
      {#if about?.story}<section transition:fold>
        <h2>About</h2>
        <article class="about">
          {#if about.photo}<img src={sized(about.photo, 800)} alt="" loading="lazy" />{/if}
          <div>
            <strong>{a.name}</strong>
            {#if about.audience}<p class="dim">{about.audience}</p>{/if}
            <p class={['story', { reading }]}>{about.story}</p>
            <button class="pill" onclick={(e) => { tapLight(e); reading = !reading }} aria-expanded={reading}><Swap text={reading ? 'Show less' : 'Show more'} /></button>
          </div>
        </article>
      </section>{/if}
      <Cards title="Fans also like" items={a.related} />
      {#if guest.length}<div transition:fold><Cards title="Appears on" items={guest} /></div>{/if}
    </div>{/if}
  </div>
{/if}

<style>
  .hero { max-width: min(640px, 56%); min-height: 400px; padding-top: 40px; }
  .room { display: grid; }
  dl { display: flex; gap: 38px; }
  dl:not(.here) { opacity: 0; }
  dl { transition: opacity 0.3s; }
  dt { font: 800 34px/1 var(--display); letter-spacing: -0.045em; }
  dd { margin: 0; color: var(--dim); font-size: 13px; }
  @media (max-width: 760px) { .hero { padding-top: 190px; min-height: 0; max-width: none; } dl { gap: 24px; } dt { font-size: 23px; } }
  header :global(h1) { margin-bottom: 16px; }
  .acts { display: flex; align-items: center; gap: 12px; margin: 24px 0 18px; }
  .pill { position: relative; }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
  .rest > section { margin-top: 52px; }
  .rest > section:first-child { margin-top: 20px; }
  .about { position: relative; margin-top: 16px; max-width: 720px; border-radius: 26px; overflow: hidden; background: var(--solid); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.12); }
  .about img { width: 100%; aspect-ratio: 16 / 11; object-fit: cover; object-position: 50% 22%; mask: linear-gradient(#000 62%, transparent); }
  .about > div { padding: 0 22px 22px; }
  .about img + div { margin-top: -46px; position: relative; }
  .about strong { font: 800 30px/1 var(--display); letter-spacing: -0.045em; text-transform: uppercase; color: var(--ink); }
  .about p { margin-top: 6px; }
  .about .story { margin: 14px 0 16px; line-height: 1.55; white-space: pre-line; user-select: text; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; line-clamp: 4; overflow: hidden; }
  .about .reading { -webkit-line-clamp: none; line-clamp: none; }
  @media (min-width: 1100px) {
    .about:has(img) { display: grid; grid-template-columns: 5fr 6fr; align-items: center; max-width: 980px; }
    .about img { height: 100%; min-height: 330px; aspect-ratio: auto; mask: linear-gradient(90deg, #000 62%, transparent); }
    .about img + div { margin: 0; padding: 26px 30px 26px 10px; }
    .about .story { -webkit-line-clamp: 6; line-clamp: 6; }
    .about .reading { -webkit-line-clamp: none; line-clamp: none; }
  }
</style>
