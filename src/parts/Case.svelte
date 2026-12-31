<script>
  // An album as an object: its cover with the disc slipping out behind. The disc turns while playing.
  import Art from './Art.svelte'
  import { sized } from '../lib/format.js'
  let { url = '', track = null, record = null, size = 56, spin = false, out = false } = $props()
  const art = $derived(track?.art || url)
</script>

<span class={['case', { spin, out }]} style:--d={typeof size === 'number' ? `${size}px` : size}>
  <i style:background-image={art ? `url("${sized(art, 250)}")` : 'none'}></i>
  <Art {track} {url} {record} size="var(--d)" />
</span>

<style>
  .case { position: relative; display: block; width: calc(var(--d) * 1.36); height: var(--d); flex: none; }
  .case > :global(span) { position: relative; box-shadow: 0 0.5em 1.6em rgb(0 0 0 / 0.35); }
  i { position: absolute; left: calc(var(--d) * 0.38); top: 2%; width: calc(var(--d) * 0.96); height: calc(var(--d) * 0.96); border-radius: 50%; background: var(--raise) center / cover; mask: radial-gradient(circle, transparent 9%, #000 9.5%); transition: translate 0.6s cubic-bezier(0.2, 0.9, 0.25, 1.15); }
  i::before { content: ''; position: absolute; inset: 0; border-radius: 50%; background: conic-gradient(from 20deg, transparent 8%, rgb(255 90 160 / 0.35), rgb(255 230 90 / 0.35), rgb(80 230 255 / 0.4), transparent 34% 56%, rgb(150 110 255 / 0.35), rgb(90 255 190 / 0.35), transparent 82%); mix-blend-mode: screen; }
  i::after { content: ''; position: absolute; inset: 0; border-radius: 50%; box-shadow: inset 0 0 0 0.09em rgb(255 255 255 / 0.55); background: radial-gradient(circle, rgb(255 255 255 / 0.75) 9% 17%, transparent 17.5%); }
  .spin i { animation: turn 3.2s linear infinite; }
  .case:not(.out):not(.spin) i { translate: -26% 0; }
  .case:not(.out):not(.spin):hover i { translate: 0 0; }
  @keyframes turn { to { rotate: 1turn; } }
</style>
