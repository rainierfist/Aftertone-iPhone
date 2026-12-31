<script>
  import { player } from '../lib/player.svelte.js'
  import { scrub } from '../lib/scrub.js'
  import { nav } from '../lib/nav.svelte.js'
  import { clock } from '../lib/format.js'
  let hover = $state(null)
  const each = $derived(nav.phone ? 5 : 4)
  const bars = $derived(Array.from({ length: 400 / each }, (_, i) => Math.max(0.03, ...(player.peaks?.slice(i * each, (i + 1) * each) ?? []))))
  const path = $derived(bars.map((p, i) => {
    const h = p * 48
    return `M${(i + 0.5) * each} ${50 - h}V${50 + h}`
  }).join(''))
  const done = $derived(player.duration ? player.time / player.duration : 0)

  function move(e) {
    const box = e.currentTarget.getBoundingClientRect()
    hover = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width))
  }
</script>

<div class={['wave', { busy: player.loading }]} onpointermove={move} onpointerleave={() => (hover = null)} role="presentation">
  {#key player.peaks}
    <svg viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true">
      <path d={path} />
      <path class="done" d={path} style:clip-path="inset(0 {100 - done * 100}% 0 0)" />
    </svg>
  {/key}
  {#if hover !== null && player.media}
    <i style:left="{hover * 100}%"></i>
    <output style:left="clamp(24px, {hover * 100}%, calc(100% - 24px))">{clock(hover * player.duration)}</output>
  {/if}
  <input type="range" min="0" max={player.duration || 1} step="1" value={player.time} disabled={!player.media} aria-label="Position in song" aria-valuetext={clock(player.time)} {@attach scrub} />
</div>

<style>
  .wave { position: relative; height: 40px; }
  svg { position: absolute; inset: 0; width: 100%; height: 100%; animation: rise 0.6s cubic-bezier(0.2, 0.8, 0.2, 1); }
  path { stroke: color-mix(in oklch, var(--text) 26%, transparent); stroke-width: 2.4; stroke-linecap: round; vector-effect: non-scaling-stroke; transform-box: view-box; }
  .done { stroke: var(--accent); }
  .busy svg { animation: breathe 1.2s ease-in-out infinite alternate; }
  input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; touch-action: none; }
  .wave:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: -2px; }
  i { position: absolute; inset: 4px auto 4px; width: 1px; background: var(--text); }
  output { position: absolute; top: -26px; transform: translateX(-50%); padding: 3px 8px; border-radius: 6px; background: var(--text); color: var(--bg); font-size: 12px; font-weight: 650; font-variant-numeric: tabular-nums; }
  @keyframes rise { from { transform: scaleY(0.05); } }
  @keyframes breathe { from { opacity: 0.45; } }
</style>
