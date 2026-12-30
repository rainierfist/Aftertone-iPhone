<script>
  // Shown while a song plays from a copy that keeps every bit of the recording, and only then. `tall` sets it in two
  // lines, beside the player bar's buttons.
  import { player } from '../lib/player.svelte.js'
  import { made } from '../lib/sound.svelte.js'
  import { open } from '../lib/nav.svelte.js'
  import { calm, fold } from '../lib/motion.js'
  import { cubicOut } from 'svelte/easing'
  let { tall = false } = $props()
  // The slider beside it gives way gradually.
  const widen = (node) => { const w = node.offsetWidth; return { duration: calm.matches ? 0 : 340, easing: cubicOut, css: (t) => `width: ${t * w}px; min-width: 0; margin-right: ${t * 12}px; padding-inline: ${t * 14}px; opacity: ${t}; overflow: clip` } }
  const come = (node) => (tall ? widen(node) : fold(node))
</script>

{#if player.media?.lossless}
  <button class={['badge', { tall }]} onclick={() => open('sound')} aria-label="Lossless, {made(player.media)}. Open sound settings" transition:come>
    <i class="rim" aria-hidden="true"></i><b><svg viewBox="0 0 16 10" aria-hidden="true"><path d="M1 5c1.200-5 2.300-5 3.500 0s2.300 5 3.500 0 2.300-5 3.500 0 2.300 5 3.500 0" /></svg>Lossless</b><span class="clip">{made(player.media)}</span>
  </button>
{/if}

<style>
  .badge { position: relative; display: inline-flex; align-items: center; gap: 6px; min-width: 0; max-width: 100%; height: 22px; padding: 0 10px 0 8px; border-radius: 11px; background: rgb(0 0 0 / 0.3); font-size: 12px; line-height: 1; white-space: nowrap; color: var(--text); font-variant-numeric: tabular-nums; }
  .badge:not(.tall)::after { content: ''; position: absolute; inset: -6px -8px -16px; } /* a finger finds it */
  .tall { flex: none; flex-direction: column; align-items: flex-start; justify-content: center; gap: 5px; height: 44px; margin-right: 12px; padding: 0 14px; border-radius: 22px; }
  b { display: flex; align-items: center; gap: 6px; font-weight: 700; }
  span { color: var(--dim); }
  svg { flex: none; width: 15px; height: 10px; fill: none; stroke: var(--accent); stroke-width: 1.7; stroke-linecap: round; }
  @media (max-width: 1240px) { .tall { display: none; } } /* a small window keeps its slider; the Sound page says it too */
</style>
