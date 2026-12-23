<script>
  import { resolveIn, dissolve } from '../lib/afterglow.js'
  let { text } = $props()
</script>

<span>{#key text}<b class="clip" in:resolveIn out:dissolve>{text}</b>{/key}</span>

<style>
  span { display: grid; min-width: 0; max-width: 100%; }
  b { grid-area: 1 / 1; font-weight: inherit; }
</style>
