<script>
  import { untrack } from 'svelte'
  // The equalizer: a sea of liquid glass before the playing disc, with four drops on it, one for each part of the music.
  // Lifting a drop gives more of its part, pushing it under less, and holding its name lets it be heard alone.
  // See lib/sea.js and lib/sound.svelte.js.
  import { player, current, energy, audio } from '../lib/player.svelte.js'
  import { library } from '../lib/library.svelte.js'
  import { LIMIT, SHAPES, TONES, toneOf, shapeOf, turn, shape, pull, solo, levels, watch } from '../lib/sound.svelte.js'
  import { sea, drop as round, REST, REACH } from '../lib/sea.js'
  import { paints } from '../lib/color.js'
  import { sized } from '../lib/format.js'
  import { tapLight } from '../lib/afterglow.js'
  import { calm } from '../lib/motion.js'
  import Choice from './Choice.svelte'
  // `active` while it is in sight; `lone` where it has a page's panel to itself.
  let { active = true, lone = false } = $props()
  const eq = $derived(library.eq)
  const track = $derived(current() ?? library.history[0])
  const tones = $derived(TONES.map((_, i) => (eq.on ? toneOf(eq.bands, i) : 0)))
  const chosen = $derived(!eq.on ? 'off' : shapeOf(eq.bands) || 'own')
  // A shape made by hand joins the others once there is one.
  const options = $derived({ off: 'Off', ...Object.fromEntries(Object.keys(SHAPES).map((k) => [k, k])), ...(eq.own || chosen === 'own' ? { own: 'Yours' } : {}) })
  const signed = (gain) => { const v = Math.round(Math.abs(gain)); return v ? `${gain > 0 ? '+' : '−'}${v}` : '0' }
  let box = $state()
  const knobs = [] // the grips, which ride on the sea
  let held = $state(-1) // the drop under the finger
  let heard = $state(-1) // the tone that is heard alone
  let sweeping = 0 // when the last light set out across the sea

  function paint(canvas) {
    const pen = sea(canvas)
    if (!pen) return
    const lift = [0, 0, 0, 0] // where the sea stands, which follows what is chosen like water that sways
    const speed = [0, 0, 0, 0]
    const light = [0, 0, 0, 0]
    const loud = Array(10).fill(0)
    let frame, last = 0, t = 0, awake = library.eq.on ? 1 : 0, swell = 0, grip = [0.5, 0], colour = paints().map((c) => [...c])
    let spin = 0, turning = 0, worn = 0, cover = '', next = null // the picture on the disc fades to the next
    function draw(ms) {
      frame = null
      const dt = Math.min(0.034, (ms - last) / 1000)
      last = ms
      const on = library.eq.on || heard >= 0
      const plays = player.playing && !player.loading
      let busy = plays
      const ease = (rate) => 1 - Math.exp(-rate * dt)
      t += dt * (calm.matches ? 0 : 1)
      for (let i = 0; i < 4; i++) {
        const to = library.eq.on ? toneOf(library.eq.bands, i) : 0
        if (calm.matches) { lift[i] = to; continue }
        // A held drop keeps up with the finger; let go or chosen, the sea swings into place.
        const [back, drag] = held === i ? [900, 52] : [150, 11]
        for (let k = 0; k < 2; k++) {
          speed[i] += ((to - lift[i]) * back - speed[i] * drag) * (dt / 2)
          lift[i] += speed[i] * (dt / 2)
        }
        if (Math.abs(to - lift[i]) > 0.01 || Math.abs(speed[i]) > 0.05) busy = true
      }
      const high = canvas.clientHeight
      for (const { el, i } of knobs) el.style.transform = `translateY(${(-lift[i] * REACH * high).toFixed(1)}px)`
      const hears = on && plays && levels(loud, audio.currentTime)
      for (let i = 0; i < 4; i++) {
        const { of } = TONES[i]
        const to = hears ? (of.reduce((a, w, k) => a + w * loud[k], 0) / of.reduce((a, w) => a + w, 0)) ** 1.3 : 0
        light[i] += (to - light[i]) * ease(to > light[i] ? 24 : 7)
        if (light[i] > 0.01) busy = true
      }
      awake += ((on ? 1 : 0) - awake) * ease(4.5)
      swell += (energy() - swell) * ease(18)
      turning += ((plays ? 1 : 0) - turning) * ease(plays ? 2 : 3)
      if (!calm.matches) spin = (spin + dt * turning * 1.5) % (2 * Math.PI)
      const lit = held >= 0 ? held : heard
      grip = [lit < 0 ? grip[0] : grip[1] < 0.02 ? (lit + 0.5) / 4 : grip[0] + ((lit + 0.5) / 4 - grip[0]) * ease(16), grip[1] + ((lit < 0 ? 0 : 1) - grip[1]) * ease(12)]
      if (next && worn < 0.02) { pen.art(next); next = null }
      const wear = cover && !next ? 1 : 0
      worn += (wear - worn) * ease(9)
      if (Math.abs(wear - worn) > 0.01 || turning > 0.01) busy = true
      const goal = paints()
      colour.forEach((c, k) => c.forEach((v, j) => { c[j] += (goal[k][j] - v) * ease(5); if (Math.abs(goal[k][j] - c[j]) > 0.004) busy = true }))
      const sweep = sweeping ? (ms - sweeping) / 950 : 0
      if (sweep >= 1) sweeping = 0
      pen.draw({ lift, light, paints: colour, t, awake, beat: calm.matches ? 0 : swell, sweep: sweep < 1 ? Math.max(0, sweep) : 0, held: grip, spin, worn, drop: round(high) / high })
      if (busy || sweeping || lit >= 0 || Math.abs((on ? 1 : 0) - awake) > 0.005 || swell > 0.01 || grip[1] > 0.01) wake()
    }
    const wake = () => { if (!frame && active && !document.hidden) frame = requestAnimationFrame(draw) }
    const size = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = canvas
      if (!w || !h) return
      const sharp = Math.min(devicePixelRatio, 3, Math.sqrt(1.1e6 / (w * h))) // as sharp as the screen, up to a million points
      canvas.width = Math.round(w * sharp)
      canvas.height = Math.round(h * sharp)
      canvas.parentElement.style.setProperty('--drop', `${round(h)}px`)
      wake()
    })
    size.observe(canvas)
    document.addEventListener('visibilitychange', wake)
    addEventListener('worn', wake)
    $effect(() => { active; player.playing; player.loading; held; heard; eq.on; eq.bands.join(); wake() })
    $effect(() => {
      const url = sized(track?.art, 1000)
      if (url === cover) return
      cover = url
      next = null
      if (!url) return wake()
      const image = new Image()
      image.crossOrigin = 'anonymous'
      image.onload = () => { if (cover === url) { next = image; wake() } }
      image.onerror = () => { if (cover === url) cover = '' }
      image.src = url
    })
    return () => {
      cancelAnimationFrame(frame)
      size.disconnect()
      document.removeEventListener('visibilitychange', wake)
      removeEventListener('worn', wake)
      pen.end()
    }
  }
  $effect(() => { if (active) return watch() })

  // A drop moves by how far the finger goes, so a touch alone changes nothing.
  const grips = new Map()
  let last = {} // the press before, for a double press, which Safari does not report for fingers
  function grab(e, i) {
    if (e.button) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const from = eq.on ? $state.snapshot(eq.bands) : eq.bands.map(() => 0)
    grips.set(e.pointerId, { i, y: e.clientY, from, gain: toneOf(from, i) })
    held = i
    if (last.i === i && e.timeStamp - last.at < 320) pull(i, 0)
    last = { i, at: e.timeStamp }
  }
  function move(e) {
    const g = grips.get(e.pointerId)
    if (!g || (e.clientY === g.y && !g.moved)) return
    g.moved = true
    const gain = g.gain - (e.clientY - g.y) / box.clientHeight / REACH
    if (Math.abs(gain - g.gain) > 1) last = {}
    pull(g.i, Math.abs(gain) < 0.7 ? 0 : gain, g.from) // it holds on a little where the sea rests
    held = g.i
  }
  function drop(e) {
    grips.delete(e.pointerId)
    if (!grips.size) held = -1
  }
  function keys(e, i) {
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 3, PageDown: -3 }[e.key]
    if (!by && e.key !== 'Home') return
    e.preventDefault()
    e.stopPropagation()
    pull(i, by ? tones[i] + by : 0)
  }

  // A name held down plays its part alone. A finger that only starts to scroll is let go.
  let waiting
  const hear = (i) => { clearTimeout(waiting); heard = i; solo(i) }
  const hold = (e, i) => { if (!e.button) { clearTimeout(waiting); waiting = setTimeout(() => hear(i), 130) } }
  const release = () => { if (heard >= 0 || waiting) hear(-1); waiting = null }
  $effect(() => { if (active) return release })

  function choose(e, key) {
    tapLight(e, e.currentTarget.parentElement)
    sweeping = performance.now()
    if (key === 'off') turn(false)
    else shape(SHAPES[key] ?? eq.own ?? eq.bands)
  }
  function flip() {
    sweeping = performance.now()
    turn(!eq.on)
  }
</script>

<div class={['equalizer', { lone }]}>
  <div class={['sea', { off: !eq.on, alone: heard >= 0 }]} bind:this={box} style:--rest="{(1 - REST) * 100}%">
    <canvas {@attach (canvas) => untrack(() => paint(canvas))} aria-hidden="true"></canvas>
    <button class="sun" onclick={flip} aria-pressed={eq.on} aria-label={eq.on ? 'Turn the equalizer off' : 'Turn the equalizer on'}></button>
    {#each TONES as { name, says }, i}
      <button class={['grip', { lit: held === i }]} style:left="{(i + 0.5) * 25}%" {@attach (el) => { const knob = { el, i }; knobs.push(knob); return () => knobs.splice(knobs.indexOf(knob), 1) }}
        role="slider" aria-label={name} aria-orientation="vertical" aria-valuemin={-LIMIT} aria-valuemax={LIMIT} aria-valuenow={Math.round(tones[i])} aria-valuetext="{signed(tones[i])} decibels"
        onpointerdown={(e) => grab(e, i)} onpointermove={move} onpointerup={drop} onpointercancel={drop} onlostpointercapture={drop} onkeydown={(e) => keys(e, i)}><b>{signed(tones[i])}</b></button>
      <button class={['name', { lit: held === i || heard === i }]} style:left="{i * 25}%" aria-label="Hold to hear only: {name}, {says}"
        onpointerdown={(e) => hold(e, i)} onpointerup={release} onpointercancel={release} onpointerleave={release} oncontextmenu={(e) => e.preventDefault()}
        onkeydown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) hear(i) } }} onkeyup={release} onblur={() => { if (heard === i) release() }}><strong>{name}</strong><small>{says}</small></button>
    {/each}
  </div>
  <Choice label="Shape of the sound" {options} value={chosen} rim="Signature" pick={choose} />
  <p class="dim">Lift a drop for more, push it under for less. Hold a name to hear only that part.</p>
</div>

<style>
  .equalizer { display: grid; gap: 14px; min-width: 0; }
  .sea { position: relative; height: var(--sea, 420px); min-width: 0; border-radius: 30px; overflow: hidden; background: rgb(0 0 0 / 0.28); container-type: inline-size; }
  .sea::after { content: ''; position: absolute; inset: 0; border-radius: inherit; padding: 1.2px; pointer-events: none; background: linear-gradient(165deg, rgb(255 255 255 / 0.5), rgb(255 255 255 / 0.08) 30% 72%, rgb(255 255 255 / 0.26)); mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .sun { position: absolute; left: 50%; bottom: calc(100% - var(--rest) + 4%); height: 40%; aspect-ratio: 1.4; translate: -50% 0; border-radius: 50% 50% 0 0; }
  .grip { position: absolute; top: var(--rest); width: 23%; max-width: 92px; height: 64px; margin: -32px 0 0; translate: -50% 0; border-radius: 32px; touch-action: none; cursor: grab; }
  .grip:active { cursor: grabbing; }
  .grip b { position: absolute; left: 50%; bottom: calc(50% + var(--drop, 21px) + 6px); translate: -50% 0; padding: 2px 8px; border-radius: 99px; background: rgb(0 0 0 / 0.42); font-size: 13.5px; font-weight: 700; line-height: 1.3; font-variant-numeric: tabular-nums; transition: scale 0.25s cubic-bezier(0.2, 0.9, 0.3, 1.6), opacity 0.3s; transform-origin: bottom; }
  .grip:hover b { scale: 1.12; }
  .grip.lit b { scale: 1.5; }
  .off .grip:not(.lit) b { opacity: 0; }
  .name { position: absolute; bottom: 0; width: 25%; padding: 12px 4px 14px; text-align: center; touch-action: pan-y; transition: opacity 0.25s; }
  .name strong { display: block; font: 800 clamp(18px, 3.3cqw, 40px) / 1 var(--display); letter-spacing: -0.04em; text-transform: uppercase; transition: color 0.2s, scale 0.3s cubic-bezier(0.2, 0.9, 0.3, 1.6); transform-origin: bottom; }
  .name small { display: block; margin-top: 5px; font-size: clamp(11.5px, 1.3cqw, 16px); line-height: 1.2; color: var(--dim); text-wrap: balance; }
  .name:hover strong, .name.lit strong { color: var(--ink); }
  .name.lit strong { scale: 1.12; }
  .alone .name:not(.lit), .alone .grip { opacity: 0.35; }
  p { margin: 0 auto; font-size: 13.5px; text-align: center; text-wrap: balance; }

  /* In the player the sea takes what room the panel leaves above the choices. */
  .lone { height: 100%; grid-template-rows: minmax(0, 1fr) auto auto; gap: 10px; padding: 4px 14px 12px; }
  .lone .sea { height: auto; }
  .lone p { font-size: 13px; }
</style>
