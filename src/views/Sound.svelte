<script>
  import Equalizer from '../parts/Equalizer.svelte'
  import Quality from '../parts/Quality.svelte'
  import Renewal from '../parts/Renewal.svelte'
  import Sync from '../parts/Sync.svelte'
  import { iphone } from '../lib/iphone.js'
  import { nav } from '../lib/nav.svelte.js'
</script>

<div class="page sound">
  <h1>Settings</h1>
  <div class="two">
    <div class="tone"><h2>Equalizer</h2><Equalizer active={nav.view.name === 'sound' && !nav.stage} /></div>
    <Quality />
  </div>
  {#if iphone}<Sync /><Renewal />{/if}
</div>

<style>
  h1 { font-size: clamp(56px, 9vw, 128px); letter-spacing: 0; } /* its T, T and I would touch */
  .two { display: grid; grid-template-columns: minmax(0, 7fr) minmax(300px, 5fr); gap: clamp(28px, 5vw, 90px); margin-top: 20px; }
  .tone { --high: clamp(230px, 100vh - 575px, 480px); min-width: 0; }
  .tone h2 { margin-bottom: 15px; } /* how far a glass is pulled stands right below */
  @media (max-width: 760px) { .two { grid-template-columns: minmax(0, 1fr); gap: 34px; margin-top: 22px; } }
</style>
