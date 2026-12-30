<script>
  import { untrack } from 'svelte'
  // The equalizer: a ring of liquid glass around the playing disc. Its rim is pulled outward for more of a band and
  // pushed inward for less, on either side; the music lights it from within. See lib/ring.js and lib/sound.svelte.js.
  import { player, current, energy, audio } from '../lib/player.svelte.js'
  import { library } from '../lib/library.svelte.js'
  import { BANDS, LIMIT, SHAPES, shapeOf, turn, shape, pull, levels, watch } from '../lib/sound.svelte.js'
  import { ring, outline, angle, REST, REACH, HUB } from '../lib/ring.js'
  import { paints } from '../lib/color.js'
  import { sized } from '../lib/format.js'
  import { tapLight } from '../lib/afterglow.js'
  import { calm, melt } from '../lib/motion.js'
  import { nav } from '../lib/nav.svelte.js'
  // `active` while it is in sight; `lone` where it has a page's panel to itself.
  let { active = true, lone = false } = $props()
  const eq = $derived(library.eq)
  const track = $derived(current() ?? library.history[0])
  const chosen = $derived(shapeOf(eq.bands))
  const label = (hertz) => (hertz < 1000 ? `${hertz}` : `${hertz / 1000}k`)
  const signed = (gain) => `${gain > 0 ? '+' : gain < 0 ? '−' : ''}${Math.abs(gain)}`
  let box = $state()
  const knobs = [] // the grips, which ride on the rim as it swings
  let held = $state(-1) // the band under the finger
  let sweeping = 0 // when the last light set out across the ring

  // Where things stand on the ring, in halves of its width. `side` is 1 on the right and -1 on the left.
  const spot = (i, r, side) => `left: ${50 + Math.sin(angle(i)) * r * side * 50}%; top: ${50 + Math.cos(angle(i)) * r * 50}%`

  function paint(canvas) {
    const pen = ring(canvas)
    if (!pen) return
    const now = Array(10).fill(0) // where the rim is, which follows what is chosen like a drop that wobbles
    const speed = Array(10).fill(0)
    const light = Array(10).fill(0)
    const loud = Array(10).fill(0)
    let frame, last = 0, t = 0, awake = library.eq.on ? 1 : 0, swell = 0, grip = [0, 0], colour = paints().map((c) => [...c])
    function draw(ms) {
      frame = null
      const dt = Math.min(0.034, (ms - last) / 1000)
      last = ms
      const on = library.eq.on
      let busy = player.playing && !player.loading
      const ease = (rate) => 1 - Math.exp(-rate * dt)
      t += dt * (calm.matches ? 0 : 1)
      for (let i = 0; i < 10; i++) {
        const to = on ? library.eq.bands[i] : 0
        if (calm.matches) { now[i] = to; continue }
        // A held band keeps up with the finger; let go or chosen, it swings into place.
        const [pullBack, drag] = held === i ? [900, 52] : [190, 13]
        for (let k = 0; k < 2; k++) {
          speed[i] += ((to - now[i]) * pullBack - speed[i] * drag) * (dt / 2)
          now[i] += speed[i] * (dt / 2)
        }
        if (Math.abs(to - now[i]) > 0.01 || Math.abs(speed[i]) > 0.05) busy = true
      }
      const half = canvas.clientWidth / 2
      for (const { el, i, side } of knobs) el.style.transform = `translate(${(Math.sin(angle(i)) * side * now[i] * REACH * half).toFixed(1)}px, ${(Math.cos(angle(i)) * now[i] * REACH * half).toFixed(1)}px)`
      const heard = on && player.playing && !player.loading && levels(loud, audio.currentTime)
      for (let i = 0; i < 10; i++) {
        const to = heard ? loud[i] ** 1.25 : 0
        light[i] += (to - light[i]) * ease(to > light[i] ? 26 : 7)
        if (light[i] > 0.01) busy = true
      }
      awake += ((on ? 1 : 0) - awake) * ease(7)
      swell += (energy() - swell) * ease(18)
      grip = [held < 0 ? grip[0] : angle(held), grip[1] + ((held < 0 ? 0 : 1) - grip[1]) * ease(14)]
      const goal = paints()
      colour.forEach((c, k) => c.forEach((v, j) => { c[j] += (goal[k][j] - v) * ease(5); if (Math.abs(goal[k][j] - c[j]) > 0.004) busy = true }))
      const sweep = sweeping ? (ms - sweeping) / 850 : 0
      if (sweep >= 1) sweeping = 0
      pen.draw({ gains: now, light, paints: colour, t, awake, beat: calm.matches ? 0 : swell, sweep: sweep < 1 ? Math.max(0, sweep) : 0, held: grip })
      if (busy || sweeping || held >= 0 || Math.abs((on ? 1 : 0) - awake) > 0.01 || swell > 0.01 || grip[1] > 0.01) wake()
    }
    const wake = () => { if (!frame && active && !document.hidden) frame = requestAnimationFrame(draw) }
    const size = new ResizeObserver(() => {
      const px = Math.min(1500, Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 3)))
      if (!px) return
      canvas.width = canvas.height = px
      wake()
    })
    size.observe(canvas)
    document.addEventListener('visibilitychange', wake)
    addEventListener('worn', wake)
    $effect(() => { active; player.playing; player.loading; held; eq.on; eq.bands.join(); wake() })
    return () => {
      cancelAnimationFrame(frame)
      size.disconnect()
      document.removeEventListener('visibilitychange', wake)
      removeEventListener('worn', wake)
      pen.end()
    }
  }
  $effect(() => { if (active) return watch() })

  // A grip moves its band by how far the finger goes outward, so a touch alone changes nothing.
  const grips = new Map()
  let last = {} // the press before, for a double press, which Safari does not report for fingers
  function reach(e, i, side) {
    const r = box.getBoundingClientRect()
    const [x, y] = [(e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1]
    return x * Math.sin(angle(i)) * side + y * Math.cos(angle(i))
  }
  function grab(e, i, side) {
    if (e.button) return
    e.currentTarget.setPointerCapture(e.pointerId)
    grips.set(e.pointerId, { i, side, from: reach(e, i, side), gain: eq.on ? eq.bands[i] : 0 })
    held = i
    if (last.i === i && e.timeStamp - last.at < 320) pull(i, 0)
    last = { i, at: e.timeStamp }
  }
  function move(e) {
    const g = grips.get(e.pointerId)
    if (!g) return
    if (!eq.on) shape(SHAPES.Flat)
    const gain = g.gain + (reach(e, g.i, g.side) - g.from) / REACH
    if (Math.abs(gain - g.gain) > 1) last = {}
    pull(g.i, Math.abs(gain) < 0.8 ? 0 : gain) // the rim holds on a little where it rests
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
    pull(i, by ? (eq.on ? eq.bands[i] : 0) + by : 0)
  }
  function choose(e, bands) {
    tapLight(e)
    sweeping = performance.now()
    shape(bands)
  }
  function flip(e) {
    sweeping = performance.now()
    turn(!eq.on)
  }
</script>

<div class={['equalizer', { lone, phone: nav.phone }]}>
  <div class="room">
    <div class={['ring', { off: !eq.on }]} bind:this={box} style:--hub="{HUB * 100}%">
      <canvas {@attach (canvas) => untrack(() => paint(canvas))} aria-hidden="true"></canvas>
      <button class="disc" onclick={flip} aria-pressed={eq.on} aria-label={eq.on ? 'Turn the equalizer off' : 'Turn the equalizer on'}>
        <i class={{ spin: player.playing && !player.loading }} style:background-image={track?.art ? `url("${sized(track.art, 500)}")` : 'none'}></i>
        {#if held >= 0}<span class="read" transition:melt={{ ms: 140 }}><b>{signed(eq.bands[held])}</b><small>dB at {label(BANDS[held])}Hz</small></span>
        {:else}<span class="state" in:melt={{ ms: 200, delay: 60 }} out:melt={{ ms: 120 }}>{eq.on ? 'On' : 'Off'}</span>{/if}
      </button>
      {#each BANDS as hertz, i}
        <span class={['mark', { lit: held === i }]} style={spot(i, 0.945, 1)} aria-hidden="true">{label(hertz)}</span>
        <span class={['mark', { lit: held === i, none: !eq.on || !eq.bands[i] }]} style={spot(i, 0.945, -1)} aria-hidden="true">{signed(eq.bands[i])}</span>
        {#each [1, -1] as side}
          <!-- The left side does the same as the right, so the keyboard and a screen reader meet each band once. -->
          <button class={['grip', { lit: held === i }]} style={spot(i, REST, side)} {@attach (el) => { const knob = { el, i, side }; knobs.push(knob); return () => knobs.splice(knobs.indexOf(knob), 1) }}
            role="slider" tabindex={side > 0 ? 0 : -1} aria-hidden={side < 0} aria-label="{label(hertz)} hertz" aria-orientation="vertical" aria-valuemin={-LIMIT} aria-valuemax={LIMIT} aria-valuenow={eq.on ? eq.bands[i] : 0} aria-valuetext="{signed(eq.bands[i])} decibels"
            onpointerdown={(e) => grab(e, i, side)} onpointermove={move} onpointerup={drop} onpointercancel={drop} onlostpointercapture={drop}
            onkeydown={(e) => keys(e, i)}><i></i></button>
        {/each}
      {/each}
    </div>
  </div>
  <div class="shapes" role="group" aria-label="Shapes">
    {#each Object.entries(SHAPES) as [name, bands]}
      <button class={{ on: eq.on && chosen === name }} aria-pressed={eq.on && chosen === name} onclick={(e) => choose(e, bands)}><svg viewBox="0 0 100 100" aria-hidden="true"><path d={outline(bands)} /><circle cx="50" cy="50" r="13" /></svg>{name}</button>
    {/each}
    {#if eq.own}<button class={{ on: eq.on && !chosen }} aria-pressed={eq.on && !chosen} onclick={(e) => choose(e, eq.own)} in:melt><svg viewBox="0 0 100 100" aria-hidden="true"><path d={outline(eq.own)} /><circle cx="50" cy="50" r="13" /></svg>Yours</button>{/if}
  </div>
</div>

<style>
  .equalizer { display: grid; gap: 14px; min-width: 0; }
  .room { display: grid; place-items: center; min-width: 0; }
  .ring { position: relative; width: min(100%, var(--ring, 560px)); aspect-ratio: 1; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .disc { position: absolute; inset: calc(50% - var(--hub) / 2); border-radius: 50%; overflow: hidden; display: grid; place-items: center; background: #0b090a; }
  .disc > * { grid-area: 1 / 1; }
  .disc > i { width: 100%; height: 100%; border-radius: 50%; background: var(--raise) center / cover; transition: opacity 0.4s, filter 0.4s; mask: radial-gradient(circle, transparent 5.5%, #000 6%); }
  .disc > i::before { content: ''; position: absolute; inset: 0; border-radius: 50%; background: conic-gradient(from 20deg, transparent 8%, rgb(255 90 160 / 0.3), rgb(255 230 90 / 0.3), rgb(80 230 255 / 0.34), transparent 34% 56%, rgb(150 110 255 / 0.3), rgb(90 255 190 / 0.3), transparent 82%); mix-blend-mode: screen; }
  .disc > i::after { content: ''; position: absolute; inset: 0; border-radius: 50%; background: radial-gradient(circle, rgb(255 255 255 / 0.7) 5.5% 11%, transparent 11.5%); box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / 0.4); }
  .spin { animation: turn 4.2s linear infinite; }
  @keyframes turn { to { rotate: 1turn; } }
  .off .disc > i { opacity: 0.42; filter: saturate(0.4); }
  .state, .read { position: relative; text-align: center; pointer-events: none; }
  .state { align-self: end; margin-bottom: 13%; padding: 3px 12px; border-radius: 99px; background: rgb(0 0 0 / 0.55); font-size: 13px; font-weight: 700; }
  .read { display: grid; align-content: center; width: 100%; height: 100%; background: rgb(0 0 0 / 0.66); }
  .read b { font: 800 clamp(34px, 5vw, 58px) / 0.9 var(--display); letter-spacing: -0.045em; color: var(--ink); font-variant-numeric: tabular-nums; }
  .read small { font-size: 12.5px; font-weight: 600; color: var(--dim); }
  .mark { position: absolute; translate: -50% -50%; font-size: 12px; font-weight: 600; color: var(--dim); font-variant-numeric: tabular-nums; pointer-events: none; transition: color 0.15s, scale 0.25s cubic-bezier(0.2, 0.9, 0.3, 1.6), opacity 0.25s; }
  .mark.lit { color: var(--text); scale: 1.25; }
  .mark.none { opacity: 0.32; }
  .grip { position: absolute; width: 11%; min-width: 38px; aspect-ratio: 1; translate: -50% -50%; border-radius: 50%; display: grid; place-items: center; touch-action: none; cursor: grab; }
  .grip:active { cursor: grabbing; }
  .grip i { width: 8px; height: 8px; border-radius: 50%; background: #fff; box-shadow: 0 0 10px var(--accent), 0 0 0 0 rgb(255 255 255 / 0.3); transition: scale 0.25s cubic-bezier(0.2, 0.9, 0.3, 1.6), box-shadow 0.2s, opacity 0.3s; }
  .grip:hover i { scale: 1.5; }
  .grip.lit i { scale: 1.9; box-shadow: 0 0 16px var(--accent), 0 0 0 4px rgb(255 255 255 / 0.22); }
  .off .grip:not(.lit) i { opacity: 0.45; }
  .shapes { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
  .shapes button { position: relative; display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px 0 9px; border-radius: 22px; background: var(--raise); font-weight: 600; white-space: nowrap; flex: none; transition: background 0.2s, color 0.2s; }
  .shapes button:hover { background: var(--hover); }
  .shapes button.on, .shapes button.on:hover { background: var(--text); color: var(--bg); }
  svg { width: 30px; height: 30px; overflow: visible; fill: none; stroke: var(--accent); stroke-width: 6; stroke-linejoin: round; }
  svg circle { fill: currentColor; stroke: none; opacity: 0.55; }
  .on svg { stroke: var(--bg); }

  .phone .shapes { flex-wrap: nowrap; justify-content: flex-start; overflow-x: auto; scrollbar-width: none; margin: 0 -16px; padding: 0 16px; }
  /* In the player the ring takes what room the panel leaves above the shapes. */
  .lone { height: 100%; grid-template-rows: minmax(0, 1fr) auto; gap: 8px; padding-bottom: 14px; }
  .lone .room { container-type: size; }
  .lone .ring { width: min(100cqw, 100cqh); }
  .lone.phone .shapes { margin: 0; padding: 0 14px; }
</style>
