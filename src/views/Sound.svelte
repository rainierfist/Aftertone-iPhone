<script>
  import Equalizer from '../parts/Equalizer.svelte'
  import Quality from '../parts/Quality.svelte'
  import { nav } from '../lib/nav.svelte.js'
</script>

<div class="page sound">
  <h1>Sound</h1>
  <div class="two">
    <div class="tone"><Equalizer active={nav.view.name === 'sound' && !nav.stage} /></div>
    <Quality />
  </div>
</div>

<style>
  h1 { font-size: clamp(56px, 9vw, 128px); }
  .two { display: grid; grid-template-columns: minmax(0, 7fr) minmax(300px, 5fr); gap: clamp(28px, 5vw, 90px); margin-top: 20px; }
  .tone { --high: clamp(250px, 100vh - 480px, 520px); min-width: 0; }
  @media (max-width: 760px) { .two { grid-template-columns: minmax(0, 1fr); gap: 34px; margin-top: 8px; } }
</style>
