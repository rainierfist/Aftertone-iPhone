<script module>
  const known = new Map()
</script>

<script>
  // Ways to go on with what is being typed. The arrow only fills one in, to type further.
  import Icon from './Icon.svelte'
  import { invoke } from '../lib/api.svelte.js'
  import { tapLight } from '../lib/afterglow.js'
  import { nav, drawn } from '../lib/nav.svelte.js'
  import { fold, melt } from '../lib/motion.js'
  let { q } = $props()
  let list = $state.raw([])
  $effect(() => {
    const words = q.toLowerCase()
    if (known.has(words)) return void (list = known.get(words))
    let live = true
    invoke('suggest', { query: words }).then((found) => { known.set(words, found); if (live) list = found }, () => {})
    return () => (live = false)
  })
  const shown = $derived(list.filter((s) => s !== q.toLowerCase()).slice(0, 4))
  // What is typed stands back, what it would become is bright.
  const split = (s) => { const typed = s.startsWith(q.toLowerCase()) ? q.length : 0; return [s.slice(0, typed), s.slice(typed)] }
  const take = (s) => (nav.view = { ...nav.view, q: s })
  function choose(e, s) {
    tapLight(e)
    drawn(() => { take(s); document.activeElement?.blur() })
  }
</script>

{#if shown.length}
  <ul transition:fold={{ ms: 240 }}>
    {#each shown as s (s)}
      {@const [typed, rest] = split(s)}
      <!-- Pressing one must not take the field's focus first, or the list would be gone before the press counts. -->
      <li in:melt>
        <button class="go" onmousedown={(e) => e.preventDefault()} onclick={(e) => choose(e, s)}><Icon name="search" size={19} /><span class="clip"><i class="dim">{typed}</i>{rest}</span></button>
        <button class="icon" onmousedown={(e) => e.preventDefault()} onclick={() => take(s)} aria-label="Fill in {s}"><Icon name="fill" size={18} /></button>
      </li>
    {/each}
  </ul>
{/if}

<style>
  ul { list-style: none; margin: 0 -10px 10px; padding: 0; max-width: 760px; }
  li { display: flex; align-items: center; }
  .go { position: relative; display: flex; align-items: center; gap: 16px; flex: 1; min-width: 0; min-height: 46px; padding: 0 12px; border-radius: 14px; font-size: 16px; font-weight: 600; white-space: pre; }
  .go:hover { background: var(--raise); }
  i { font-style: normal; font-weight: 450; }
  .icon { width: 44px; height: 46px; }
</style>
