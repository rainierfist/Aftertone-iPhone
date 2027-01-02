<script>
  // The words as motion graphics, see titles.js. They fill what they are put into and never leave it.
  import { player, playhead, energy } from '../lib/player.svelte.js'
  import { plan, show, waits } from '../lib/titles.js'
  import { sized } from '../lib/format.js'
  import { calm } from '../lib/motion.js'
  let { words, visible = true } = $props()
  const { track, lyrics, offset, sung, showing } = $derived(words)
  let W = $state(0), H = $state(0), canvas = $state(), art = $state.raw(null)
  // In the long parts without words a ring runs until the voice comes back.
  const scenery = $derived.by(() => {
    if (!track || !lyrics?.synced) return []
    const list = plan(lyrics.lines.map((l, i) => ({ text: l.text, ...sung[i] })))
    return [...list, ...waits(list)]
  })
  // The cover moves inside the largest letters.
  $effect(() => {
    if (!track?.art || !visible) return
    const img = new Image()
    img.src = sized(track.art, 500)
    img.decode().then(() => (art = img), () => {})
    return () => (art = null)
  })
  function direct(node) {
    let frame, read = 0, swell = 0
    const marks = ['--ink', '--paper', '--ink-1', '--ink-2', '--g1', '--g2', '--g3'].map((name) => { const i = document.createElement('i'); i.hidden = true; i.style.color = `var(${name})`; node.append(i); return i })
    let [ink, paper, one, two, ...glow] = []
    const paint = () => {
      if (!canvas) return
      if (performance.now() - read > 500) { read = performance.now(); [ink, paper, one, two, ...glow] = marks.map((i) => getComputedStyle(i).color) }
      const t = playhead() + offset, k = Math.min(devicePixelRatio, 1.5, 1920 / (W || 1)), [w, h] = [Math.round(W * k) || 1, Math.round(H * k) || 1]
      if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h]
      const hit = energy()
      swell += (hit - swell) * (hit > swell ? 0.24 : 0.06)
      show(canvas, scenery, { t, k, art, calm: calm.matches, beat: swell, ink, paper, one, two, glow, night: '#08080a', hint: 'rgb(255 255 255 / 0.24)' })
    }
    const loop = () => { paint(); frame = requestAnimationFrame(loop) }
    $effect(() => {
      if (!visible || !player.playing) return
      frame = requestAnimationFrame(loop)
      return () => cancelAnimationFrame(frame)
    })
    $effect(() => { player.time, scenery, offset, art, W, H; if (visible) paint() })
    // Once the player has closed, its picture gives its memory back. The next one is drawn as it opens.
    $effect(() => {
      if (visible) return
      const gone = setTimeout(() => canvas && ([canvas.width, canvas.height] = [1, 1]), 900)
      return () => clearTimeout(gone)
    })
    return () => marks.forEach((i) => i.remove())
  }
</script>

<div class="words" bind:clientWidth={W} bind:clientHeight={H} {@attach direct}>
  <canvas bind:this={canvas}></canvas>
  {#if lyrics?.synced}<p class="line" data-scene={scenery.find((s) => s?.i === showing)?.kind}>{showing >= 0 ? lyrics.lines[showing].text : ''}</p>{/if}
</div>

<style>
  .words { position: absolute; inset: 0; pointer-events: none; }
  canvas { display: block; width: 100%; height: 100%; }
  .line { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } /* for those who have the screen read out */
</style>
