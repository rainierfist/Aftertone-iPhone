<script>
  // What an artist brought out: the newest first, then the most popular, then all others, sorted by kind.
  import Art from './Art.svelte'
  import Icon from './Icon.svelte'
  import Swap from './Swap.svelte'
  import { tapLight } from '../lib/afterglow.js'
  import { nav, go } from '../lib/nav.svelte.js'
  import { ahead, soon, viewOf } from '../lib/spotify.js'
  import { iphone } from '../lib/iphone.js'
  import { costly } from '../lib/films.js'
  import { melt, shift } from '../lib/motion.js'
  import { once } from '../lib/format.js'
  // `newest` is the address of the last one, where that is known; else the dates tell.
  let { items: given, artist, newest = null } = $props()
  const items = $derived(once(given))
  const FORMS = { all: 'All', album: 'Albums', single: 'Singles', ep: 'EPs', compile: 'Compilations' }
  const ONE = { album: 'Album', single: 'Single', ep: 'EP', compile: 'Compilation' }
  let form = $state('all')
  let whole = $state(false)
  const forms = $derived(Object.keys(FORMS).filter((f) => f === 'all' || items.some((c) => c.form === f)))
  const latest = $derived(items.find((c) => newest && c.url === newest) ?? items.reduce((a, b) => ((b.date ?? '') > (a?.date ?? '') ? b : a), null))
  const list = $derived(form !== 'all' ? items.filter((c) => c.form === form) : latest ? [latest, ...items.filter((c) => c !== latest)] : items)
  const few = $derived(nav.phone ? 4 : 6)
  const shown = $derived(whole ? list : list.slice(0, few))
  const viewOn = (c) => viewOf({ ...c, by: artist })
  // No mouse tells beforehand what a finger will press. The first ones are fetched, unless that costs something.
  if (iphone) $effect(() => {
    const first = shown.slice(0, 3)
    const t = setTimeout(async () => { if (!(await costly())) first.forEach((c) => ahead(viewOn(c))) }, 1200)
    return () => clearTimeout(t)
  })
</script>

<section>
  <h2>Popular releases</h2>
  {#if forms.length > 2}<div class="forms">
    {#each forms as f}<button class={['pill', { on: form === f }]} aria-pressed={form === f} onclick={(e) => { tapLight(e); form = f }}>{FORMS[f]}</button>{/each}
  </div>{/if}
  <ul>
    {#each shown as c (c.url ?? c.id)}
      <li animate:shift in:melt={{ delay: 60 }} out:melt={{ ms: 140 }} {@attach soon(() => viewOn(c))}>
        <button onclick={(e) => { tapLight(e); go('album', viewOn(c), e.currentTarget.querySelector('span')) }}>
          <Art url={c.art} size="84px" record={{ artist, album: c.title }} />
          <span>
            {#if c === latest}<em>Latest release</em>{/if}
            <strong>{c.title}</strong>
            <small class="dim"><b>{ONE[c.form] ?? 'Album'}</b>{(c.date ?? '').slice(0, 4)}</small>
          </span>
        </button>
      </li>
    {/each}
  </ul>
  {#if list.length > few}<button class="pill more" onclick={(e) => { tapLight(e); whole = !whole }} aria-expanded={whole}><Swap text={whole ? 'Show less' : 'See discography'} /></button>{/if}
</section>

<style>
  section { margin-top: 52px; }
  .forms { display: flex; gap: 8px; margin: 16px 0 0; flex-wrap: wrap; }
  .pill { position: relative; }
  ul { list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(320px, 100%), 1fr)); gap: 6px 14px; margin: 14px -10px 0; padding: 0; }
  li { min-width: 0; }
  li button { position: relative; display: flex; align-items: center; gap: 16px; width: 100%; padding: 8px 10px; border-radius: 16px; transition: background 0.2s; }
  li button:hover { background: var(--raise); }
  li span:last-child { display: grid; gap: 3px; min-width: 0; }
  em { font-style: normal; font-size: 12.5px; font-weight: 700; color: var(--accent); }
  strong { font-size: 16px; font-weight: 650; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  small { display: flex; gap: 9px; font-size: 13px; font-variant-numeric: tabular-nums; }
  b { font-weight: 650; color: var(--text); }
  .more { display: block; margin: 18px auto 0; min-height: 42px; padding: 0 22px; }
</style>
