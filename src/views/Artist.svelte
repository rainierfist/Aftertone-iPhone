<script>
  import { invoke } from '../lib/api.svelte.js'
  import Icon from '../parts/Icon.svelte'
  import Art from '../parts/Art.svelte'
  import Backdrop from '../parts/Backdrop.svelte'
  import Poster from '../parts/Poster.svelte'
  import Cards from '../parts/Cards.svelte'
  import Tracks from '../parts/Tracks.svelte'
  import { playList, shufflePlay } from '../lib/player.svelte.js'
  import { afterglow } from '../lib/afterglow.js'
  import { go } from '../lib/nav.svelte.js'
  import Pictures from '../parts/Pictures.svelte'
  let { id, seed } = $props()
  let picking = $state(false)
  const short = (n) => Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n)
</script>

{#await invoke('artist', { id })}
  <div class="page">
    {#if seed}<header><div class="cover"><Art url={seed.art} artist={seed.title} size="var(--art, 208px)" round /></div><div><Poster text={seed.title} /></div></header>{:else}<p class="note">Loading…</p>{/if}
  </div>
{:then a}
  <div class="page">
    <Backdrop photo={a.art?.includes('/artist//') ? '' : a.art} artist={{ id, name: a.name }} tracks={a.tracks} look={{ key: `artist ${a.name}`, art: a.art }} />
    <header class="hero">
      <Poster text={a.name} tall={150} />
      <dl>
        <div><dt>{short(a.fans)}</dt><dd>Fans on Deezer</dd></div>
        <div><dt>{a.albums.length}</dt><dd>Albums and singles</dd></div>
        <div><dt>{a.tracks.length}</dt><dd>Top songs</dd></div>
      </dl>
      <div class="chips">{#each a.related.slice(0, 5) as r (r.id)}<button class="pill" onclick={() => go('artist', { id: r.id, seed: r })}>{r.title}</button>{/each}</div>
      <div class="acts">
        <button class="play" onclick={(e) => { afterglow(e.currentTarget, e); playList(a.tracks, 0, a.name) }} aria-label="Play {a.name}"><Icon name="play" size={24} /></button>
        <button class="icon" onclick={() => shufflePlay(a.tracks, a.name)} aria-label="Shuffle"><Icon name="shuffle" size={22} /></button>
        <button class={['pill', { on: picking }]} onclick={() => (picking = !picking)} aria-expanded={picking}>Change picture</button>
      </div>
      {#if picking}<Pictures name={a.name} art={a.art?.includes('/artist//') ? '' : a.art} />{/if}
    </header>
    <Tracks tracks={a.tracks} context={a.name} />
    <Cards title="Albums and singles" items={a.albums} tall />
    <Cards title="You might also like" items={a.related} />
  </div>
{:catch e}
  <p class="page note">{e}</p>
{/await}

<style>
  .hero { display: block !important; max-width: min(640px, 56%); min-height: 400px; padding-top: 40px; }
  dl { display: flex; gap: 38px; }
  dt { font: 800 34px/1 var(--display); letter-spacing: -0.045em; filter: url(#ink); }
  dd { margin: 0; color: var(--dim); font-size: 13px; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 22px; }
  header { display: flex; align-items: center; gap: 36px; --art: 230px; }
  header > div:last-child { min-width: 0; flex: 1; max-width: 760px; }
  .cover { view-transition-name: cover; }
  @media (max-width: 760px) { header { --art: 116px; gap: 18px; } .hero { padding-top: 190px; min-height: 0; max-width: none; } dl { gap: 24px; } dt { font-size: 23px; } }
  header :global(h1) { margin-bottom: 16px; }
  .acts { display: flex; align-items: center; gap: 12px; margin: 24px 0 18px; }
</style>
