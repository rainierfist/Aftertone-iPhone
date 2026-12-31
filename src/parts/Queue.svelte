<script>
  import Icon from './Icon.svelte'
  import Art from './Art.svelte'
  import { player, current, start, removeAt } from '../lib/player.svelte.js'
  import { tapLight } from '../lib/afterglow.js'
  import { library, save } from '../lib/library.svelte.js'
  import { named } from '../lib/format.js'
  import { melt, shift, giveWay } from '../lib/motion.js'
  let pressed = $state('') // that row stays until its light has passed, the others make room at once
  const upcoming = $derived(named(player.queue.slice(player.index + 1, player.index + 101)))
  function press(e, key, i) {
    const row = e.currentTarget.parentElement
    tapLight(e, row)
    Object.assign(row.style, { zIndex: 1, background: 'var(--solid)' }) // the songs behind it pass unseen
    pressed = key
    start(player.index + 1 + i)
    setTimeout(() => pressed === key && (pressed = ''), 600)
  }
</script>

<div class="queue">
  {#if current()}
    {#if player.context}<p class="dim from clip">Playing from {player.context}</p>{/if}
    {#each upcoming as { t, key }, i (key)}
      <div class="row" animate:shift in:melt out:melt={pressed === key ? { delay: 280, ms: 240 } : { ms: 160 }}>
        <button class="go" onclick={(e) => press(e, key, i)}>
          <Art track={t} />
          <span><strong class="clip">{t.title}</strong><small class="clip dim">{t.artist}</small></span>
        </button>
        <button class="icon" onclick={() => removeAt(player.index + 1 + i)} aria-label="Remove {t.title}"><Icon name="close" size={15} /></button>
      </div>
    {:else}
      <p class="dim" in:melt={{ delay: 120 }} out:giveWay>Nothing is lined up after this song.</p>
    {/each}
  {:else}
    <p class="dim">Songs you play next line up here.</p>
  {/if}
  <label class="dim"><input type="checkbox" bind:checked={library.autoplay} onchange={save} /> Keep playing similar songs</label>
</div>

<style>
  .queue { height: 100%; overflow: hidden auto; touch-action: pan-y; padding: 8px 12px 24px; }
  p { padding: 8px; }
  .row { position: relative; display: flex; align-items: center; border-radius: 8px; padding: 6px 4px 6px 8px; }
  .row:hover { background: var(--raise); }
  .row .icon { opacity: 0; }
  @media (hover: none) { .row .icon { opacity: 1; } }
  .row:hover .icon, .row .icon:focus-visible { opacity: 1; }
  .go { display: flex; gap: 12px; align-items: center; flex: 1; min-width: 0; }
  .go span { display: grid; min-width: 0; }
  strong { font-weight: 550; }
  small { font-size: 13px; }
  label { display: flex; gap: 8px; align-items: center; padding: 16px 8px; }
  input { accent-color: var(--accent); }
</style>
