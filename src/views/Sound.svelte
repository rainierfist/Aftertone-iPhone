<script>
  import Equalizer from '../parts/Equalizer.svelte'
  import Quality from '../parts/Quality.svelte'
  import { nav } from '../lib/nav.svelte.js'
</script>

<div class="page sound">
  <h1>Sound</h1>
  <div class="two">
    <div class="tone">
      <Equalizer active={nav.view.name === 'sound' && !nav.stage} />
      <p class="dim">Pull the rim out for more of a tone, push it in for less. Low tones are at the foot, high ones at the top. The disc turns it on and off.</p>
    </div>
    <Quality />
  </div>
</div>

<style>
  h1 { font-size: clamp(56px, 9vw, 128px); }
  .two { display: grid; grid-template-columns: minmax(0, 7fr) minmax(300px, 5fr); gap: clamp(28px, 5vw, 90px); margin-top: 20px; }
  .tone { --ring: min(760px, max(380px, 100vh - 500px)); display: grid; gap: 16px; align-content: start; }
  .tone p { max-width: 74ch; margin: 0 auto; text-align: center; text-wrap: balance; }
  @media (max-width: 760px) { .two { grid-template-columns: minmax(0, 1fr); gap: 34px; margin-top: 8px; } }
</style>
