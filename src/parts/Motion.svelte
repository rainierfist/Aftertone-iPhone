<script>
  // The lyrics as motion graphics: the words, and behind them the threads of light. Whatever picture is there stays.
  import { player } from '../lib/player.svelte.js'
  import { threads } from '../lib/threads.js'
  import Words from './Words.svelte'
  // `zone` is where there is room for the words, { x, y, w, h }.
  let { words, visible = true, zone } = $props()
  function fly(canvas) {
    const light = threads(canvas, () => visible, () => zone)
    $effect(() => { player.playing; player.loading; visible; zone; light.wake() })
    return () => light.stop()
  }
</script>

<canvas class="threads" aria-hidden="true" {@attach fly}></canvas>
<div class="room" style:left="{zone.x}px" style:top="{zone.y}px" style:width="{zone.w}px" style:height="{zone.h}px"><Words {words} {visible} /></div>

<style>
  .room { position: absolute; }
  .threads { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
</style>
