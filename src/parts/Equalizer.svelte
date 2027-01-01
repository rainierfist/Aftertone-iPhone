<script>
  import { untrack } from 'svelte'
  // The equalizer: ten slim glasses with a bead in each, tied to its foot by strings of light. A higher bead gives more
  // of its band, and the music sets the strings swinging: long waves for the bass, ripples for the treble. They stand
  // together as the four parts of the music; holding a part's name lets it be heard alone. See lib/sound.svelte.js.
  import { player, audio } from '../lib/player.svelte.js'
  import { library, toast } from '../lib/library.svelte.js'
  import { LIMIT, FLAT, SAYS, PARTS, SIGNATURE, isSignature, turn, shape, pull, solo, levels, watch, trial, toned, heard, retry, undo, keep } from '../lib/sound.svelte.js'
  import { tapLight } from '../lib/afterglow.js'
  import { calm, fold } from '../lib/motion.js'
  import Choice from './Choice.svelte'
  // What is slid is heard at once and stands beside the other choices as `New`, which changes none of them until it is
  // saved.
  let { active = true } = $props() // while it is in sight
  const eq = $derived(library.eq)
  const gains = $derived(heard())
  const chosen = $derived(trial.on ? 'trial' : !eq.on ? 'off' : isSignature(eq.bands) ? 'signature' : 'own')
  const whole = (gain) => Math.sign(gain) * Math.round(Math.abs(gain))
  const signed = (gain) => { const v = whole(gain); return v ? `${v > 0 ? '+' : '−'}${Math.abs(v)}` : '0' }
  // From the heading's ink to the two beside it, as the logo is printed.
  const hue = (i) => (i < 4.5 ? `color-mix(in oklab, var(--ink) ${(i / 4.5) * 100}%, var(--ink-2))` : `color-mix(in oklab, var(--ink) ${((9 - i) / 4.5) * 100}%, var(--ink-1))`)
  let held = $state(-1) // the glass under the finger
  let near = $state(-1) // the one the mouse or the keyboard is at
  let alone = $state.raw(null) // the part that is heard by itself
  const about = $derived(held >= 0 ? held : near)

  // A light goes round the edge of every glass, each from a place of its own, its own way round and at its own pace.
  const ROUNDS = [[0.08, 0.13], [0.71, -0.17], [0.36, 0.2], [0.9, -0.12], [0.22, 0.16], [0.57, 0.11], [0.03, -0.19], [0.8, 0.15], [0.45, -0.14], [0.64, 0.21]] // where it starts, and rounds a second
  const fills = [] // from the foot of a glass to its bead
  const canvases = []
  let room = $state() // around all the glasses
  // It looks up by itself what is chosen: begun anew with every change, it would leave the glasses empty meanwhile.
  $effect(() => { if (active) return untrack(play) })
  function play() {
    const stop = watch()
    const pens = canvases.map((c) => c.getContext('2d'))
    const loud = Array(10).fill(0)
    const swing = Array(10).fill(0) // how far the strings go
    const level = gainsNow() // where the beads are, which follow what is chosen
    const speed = Array(10).fill(0)
    const at = ROUNDS.map(([from]) => from) // how far round each light is
    const inks = []
    const drawn = [] // how a string that hangs still looks, which need not be drawn again
    let last = performance.now(), t = 0, turn = 0, wide = 0, high = 0, sharp = 1
    const size = new ResizeObserver(() => {
      wide = canvases[0].clientWidth
      high = canvases[0].clientHeight
      sharp = Math.min(devicePixelRatio, 3)
      for (const c of canvases) { c.width = Math.round(wide * sharp); c.height = Math.round(high * sharp) }
      drawn.length = 0
    })
    size.observe(room)
    let frame = requestAnimationFrame(function draw(ms) {
      const dt = Math.min(0.034, (ms - last) / 1000)
      last = ms
      t += calm.matches ? 0 : dt
      const hears = (toned() || alone) && player.playing && !player.loading && !calm.matches && levels(loud, audio.currentTime)
      const goal = gainsNow()
      turn = (turn + 1) % 10
      inks[turn] = getComputedStyle(canvases[turn]).color // the song's colours drift, so one is looked up with every frame
      for (let i = 0; i < 10; i++) {
        const gap = goal[i] - level[i]
        if (calm.matches || Math.abs(gap) + Math.abs(speed[i]) < 0.01) { level[i] = goal[i]; speed[i] = 0 }
        else if (held === i) { level[i] += gap * (1 - Math.exp(-45 * dt)); speed[i] = 0 }
        else for (let k = 0; k < 2; k++) { speed[i] += ((goal[i] - level[i]) * 190 - speed[i] * 17) * (dt / 2); level[i] += speed[i] * (dt / 2) }
        const tall = wide + ((high - wide) * (level[i] + LIMIT)) / (2 * LIMIT)
        fills[i].style.height = `${tall.toFixed(1)}px`
        const to = hears ? 0.1 + 0.9 * loud[i] : 0
        swing[i] += (to - swing[i]) * (1 - Math.exp(-(to > swing[i] ? 22 : 6) * dt))
        const ink = (inks[i] ??= getComputedStyle(canvases[i]).color)
        const runs = toned() && !calm.matches
        const look = !runs && !hears && swing[i] < 0.004 && !speed[i] ? ink + tall : ''
        if (!look || look !== drawn[i]) strings(pens[i], i, tall, look ? 0 : swing[i], t, ink)
        drawn[i] = look
        if (!runs) continue
        at[i] = (at[i] + dt * ROUNDS[i][1] * (0.7 + 1.3 * swing[i]) + 1) % 1 // the louder its part, the faster
        round(pens[i], at[i], Math.sign(ROUNDS[i][1]), ink)
      }
      frame = requestAnimationFrame(draw)
    })
    function strings(pen, i, tall, far, t, ink) {
      pen.setTransform(sharp, 0, 0, sharp, 0, 0)
      pen.clearRect(0, 0, wide, high)
      const [foot, long] = [high - wide * 0.2, tall - wide * 1.1]
      if (long < 1) return
      const points = Math.ceil(long / 3)
      const waves = (1.5 + i * 0.85) * Math.PI * (long / high) // as long in a short string as in a tall one
      const line = (side, late, width, alpha, colour) => {
        pen.beginPath()
        for (let k = 0; k <= points; k++) {
          const u = k / points
          const x = wide / 2 + side * far * wide * 0.36 * Math.sin(Math.PI * u) ** 0.7 * Math.sin(waves * u * 2 - t * (3.2 + i * 0.7) + late)
          pen[k ? 'lineTo' : 'moveTo'](x, foot - long * u)
        }
        pen.globalAlpha = alpha
        pen.lineWidth = width
        pen.strokeStyle = colour
        pen.stroke()
      }
      const thick = Math.max(1, wide / 30)
      pen.lineCap = pen.lineJoin = 'round'
      line(1, 0, 9 * thick, 0.1 + 0.08 * far, ink)
      line(1, 0, 4.5 * thick, 0.24, ink)
      line(-0.8, 0.9, 1.1 * thick, 0.55, ink)
      line(0.55, 2.1, 1 * thick, 0.4, ink)
      line(1, 0, 1.9 * thick, 1, ink)
      line(1, 0, 0.8 * thick, 0.75, '#fff')
      pen.globalAlpha = 1
    }
    // The light with its tail, on the edge of a glass; `s` goes round it once from 0 to 1.
    function round(pen, s, way, ink) {
      const r = wide / 2 - 1.2
      const [side, bow] = [high - wide, Math.PI * r]
      const whole = 2 * (side + bow)
      const point = (s) => {
        let d = (((s % 1) + 1) % 1) * whole
        if (d < side) return [wide / 2 + r, high - wide / 2 - d]
        if ((d -= side) < bow) return [wide / 2 + r * Math.cos(d / r), wide / 2 - r * Math.sin(d / r)]
        if ((d -= bow) < side) return [wide / 2 - r, wide / 2 + d]
        d -= side
        return [wide / 2 - r * Math.cos(d / r), high - wide / 2 + r * Math.sin(d / r)]
      }
      const thick = Math.max(1, wide / 30)
      // Fourteen tails lie over one another, each a little shorter: together they fade without a seam.
      const parts = Math.ceil((0.28 * whole) / 4)
      const path = Array.from({ length: parts + 1 }, (_, k) => point(s - (way * 4 * k) / whole))
      const tail = (part, width, alpha, colour) => {
        pen.beginPath()
        path.slice(0, Math.max(2, Math.round(parts * part) + 1)).forEach((xy, k) => pen[k ? 'lineTo' : 'moveTo'](...xy))
        pen.lineWidth = width * thick
        pen.globalAlpha = alpha
        pen.strokeStyle = colour
        pen.stroke()
      }
      for (let k = 14; k; k--) tail((k / 14) ** 1.4, 2, 0.17, ink)
      for (let k = 4; k; k--) { tail(k * 0.13, 6, 0.05, ink); tail(k * 0.06, 1.3, 0.3, '#fff') }
      // Its tip glows.
      const [x, y] = point(s)
      for (const [size, alpha, colour] of [[6.5, 0.12, ink], [4, 0.22, ink], [2.3, 0.6, ink], [1.35, 1, '#fff']]) {
        pen.beginPath()
        pen.arc(x, y, size * thick, 0, 2 * Math.PI)
        pen.globalAlpha = alpha
        pen.fillStyle = colour
        pen.fill()
      }
      pen.globalAlpha = 1
    }
    return () => { cancelAnimationFrame(frame); size.disconnect(); stop() }
  }
  const gainsNow = () => [...heard()]

  // Light runs through the glass that is slid, the way it goes, between its foot and its bead.
  const lights = []
  function shine(i, up) {
    if (calm.matches) return
    const way = ['translateY(120%) skewY(-16deg)', 'translateY(-120%) skewY(-16deg)']
    lights[i].getAnimations().forEach((a) => a.cancel())
    lights[i].animate({ transform: up ? way : way.reverse(), opacity: [0, 1, 1, 0] }, { duration: 760, easing: 'cubic-bezier(0.3, 0.1, 0.3, 1)' })
  }

  // A glass follows how far the finger goes, so a touch alone changes nothing. A sweep to the side takes the others along.
  const slots = []
  let grip = null
  let last = {} // the press before, for a double press, which Safari does not report for fingers
  function grab(e, i) {
    if (e.button || grip) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const { width, height } = e.currentTarget.getBoundingClientRect()
    grip = { id: e.pointerId, x: e.clientX, y: e.clientY, gain: gains[i], step: (2 * LIMIT) / (height - width), way: '', lit: 0, turn: e.clientY, at: 0 }
    held = i
    if (last.i === i && e.timeStamp - last.at < 320) pull(i, 0)
    last = { i, at: e.timeStamp }
  }
  function move(e) {
    if (grip?.id !== e.pointerId) return
    const [dx, dy] = [e.clientX - grip.x, e.clientY - grip.y]
    if (!grip.way) {
      if (Math.hypot(dx, dy) < 5) return
      grip.way = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'across' : 'up'
      last = {}
    }
    const gain = grip.gain - dy * grip.step
    const to = Math.abs(gain) < 0.7 ? 0 : gain // it holds on a little in the middle
    if (grip.way === 'across') {
      const off = slots.map((el) => { const b = el.getBoundingClientRect(); return Math.abs(b.left + b.width / 2 - e.clientX) })
      const at = off.indexOf(Math.min(...off))
      while (held !== at) { pull(held, to); held += Math.sign(at - held); shine(held, true) }
    } else flow(e)
    pull(held, to)
  }
  // It sets out as the slide does, again when that turns round, and anew for as long as it goes on.
  function flow(e) {
    const gone = e.clientY - grip.turn
    if (Math.abs(gone) < 9) return
    const way = Math.sign(gone)
    if (way !== grip.lit || e.timeStamp - grip.at > 620) { shine(held, way < 0); grip.at = e.timeStamp }
    grip.lit = way
    grip.turn = e.clientY
  }
  function drop(e) {
    if (grip?.id !== e.pointerId) return
    if (grip.way) shine(held, true)
    grip = null
    held = near = -1
  }
  function keys(e, i) {
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 3, PageDown: -3 }[e.key]
    if (!by && e.key !== 'Home') return
    e.preventDefault()
    e.stopPropagation()
    pull(i, by ? gains[i] + by : 0)
    shine(i, !(by < 0))
  }

  // A name held down plays its part alone. A finger that only starts to scroll is let go.
  let waiting
  const hear = (part) => { clearTimeout(waiting); alone = part; solo(part) }
  const hold = (e, part) => { if (!e.button) { clearTimeout(waiting); waiting = setTimeout(() => hear(part), 130) } }
  const release = () => { if (alone || waiting) hear(null); waiting = null }
  $effect(() => { if (active) return release })

  function save() {
    keep()
    toast('Saved as Yours')
  }
  function choose(e, key) {
    tapLight(e, e.currentTarget.parentElement)
    if (key === 'off') turn(false)
    else if (key === 'trial') retry()
    else shape(key === 'signature' ? SIGNATURE : eq.own ?? FLAT)
  }
</script>

<div class={['equalizer', { off: !toned() }]}>
  <div class="glasses" bind:this={room}>
    {#each PARTS as part (part.name)}
      <div class={['part', { back: alone && alone !== part }]} style:flex={part.to - part.from + 1}>
        <div class="row">
          {#each SAYS.slice(part.from, part.to + 1) as [name, says], k (name)}
            {@const i = part.from + k}
            <button class={['slot', { held: held === i, about: about === i }]} bind:this={slots[i]} style:--hue={hue(i)}
              role="slider" aria-label={name} aria-description={says} aria-orientation="vertical" aria-valuemin={-LIMIT} aria-valuemax={LIMIT} aria-valuenow={whole(gains[i])} aria-valuetext="{signed(gains[i])} decibels"
              onpointerdown={(e) => grab(e, i)} onpointermove={move} onpointerup={drop} onpointercancel={drop} onlostpointercapture={drop} onkeydown={(e) => keys(e, i)}
              onpointerenter={(e) => { if (e.pointerType === 'mouse') near = i }} onpointerleave={() => (near = -1)} onfocus={(e) => { if (e.currentTarget.matches(':focus-visible')) near = i }} onblur={() => (near = -1)}>
              <span class="glas"><canvas bind:this={canvases[i]}></canvas><span class="fill" bind:this={fills[i]}><i class="light" bind:this={lights[i]}></i><i class="bead"></i>{#if held === i}<i class="rim"></i>{/if}</span></span>
              <b>{signed(gains[i])}</b>
            </button>
          {/each}
        </div>
        <button class={['name', { lit: alone === part }]} aria-label="Hold to hear only: {part.name}"
          onpointerdown={(e) => hold(e, part)} onpointerup={release} onpointercancel={release} onpointerleave={release} oncontextmenu={(e) => e.preventDefault()}
          onkeydown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) hear(part) } }} onkeyup={release} onblur={() => { if (alone === part) release() }}>{part.name}</button>
      </div>
    {/each}
  </div>
  <p class="dim">{#if about >= 0}<strong style:color={hue(about)}>{SAYS[about][0]}</strong> {SAYS[about][1]}{:else}Higher is more. Hold a name to hear only that part.{/if}</p>
  <Choice label="Shape of the sound" options={{ off: 'Off', signature: 'Signature', own: 'Yours', ...(trial.bands && { trial: 'New' }) }} value={chosen} rim="signature" pick={choose} />
  {#if trial.on}<div class="keep" transition:fold>
    <span class="dim">Not saved yet</span>
    <button class="pill" onclick={undo}>Undo</button>
    <button class="pill on" onclick={save}>{eq.own ? 'Replace Yours' : 'Save as Yours'}</button>
  </div>{/if}
</div>

<style>
  .equalizer { display: grid; gap: 14px; min-width: 0; }
  .glasses { display: flex; gap: clamp(16px, 3.4vw, 44px); height: var(--high, 380px); min-width: 0; padding-top: 34px; }
  .part { display: flex; flex-direction: column; min-width: 0; transition: opacity 0.25s; }
  .part.back { opacity: 0.22; }
  .row { display: flex; flex: 1; gap: clamp(7px, 1.1vw, 14px); min-height: 0; }
  .slot { position: relative; flex: 1; min-width: 0; border-radius: 99px; touch-action: none; cursor: grab; transition: scale 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.5); }
  .slot:active { cursor: grabbing; }
  .slot.held { scale: 1.08 1.02; }
  .glas { position: absolute; inset: 0; container-type: size; border-radius: inherit; overflow: hidden; background: linear-gradient(rgb(255 255 255 / 0.1), rgb(255 255 255 / 0.045)); }
  .glas::before { content: ''; position: absolute; left: 32%; right: 32%; top: calc(50% - 1px); height: 2px; border-radius: 2px; background: rgb(255 255 255 / 0.22); }
  .glas::after { content: ''; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.1), inset 0 1.5px 1.5px rgb(255 255 255 / 0.4), inset 0 -10px 16px -12px rgb(255 255 255 / 0.45); }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; color: var(--hue); transition: opacity 0.4s; }
  .fill { position: absolute; inset: auto 0 0; height: 50%; border-radius: 99px; clip-path: inset(0 round 99px); }
  .bead { position: absolute; left: 10cqw; top: 10cqw; width: 80cqw; height: 80cqw; border-radius: 50%; background: radial-gradient(circle at 34% 26%, #fff 5%, rgb(255 255 255 / 0.45) 16%, transparent 38%), radial-gradient(circle at 60% 88%, color-mix(in oklab, var(--hue) 70%, white), transparent 52%), color-mix(in oklab, var(--hue) 46%, transparent); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.45), inset 0 -3px 6px color-mix(in oklab, var(--hue) 80%, white), 0 2px 10px rgb(0 0 0 / 0.35), 0 0 14px color-mix(in oklab, var(--hue) 55%, transparent); transition: opacity 0.4s, filter 0.4s; }
  .light { position: absolute; inset: 14% -10%; opacity: 0; background: linear-gradient(to top, transparent, color-mix(in oklab, var(--g1) 34%, transparent) 26%, color-mix(in oklab, var(--g2) 60%, transparent) 42%, rgb(255 255 255 / 0.82) 51%, color-mix(in oklab, var(--g3) 55%, transparent) 61%, color-mix(in oklab, var(--g3) 22%, transparent) 78%, transparent); will-change: transform, opacity; }
  .off canvas { opacity: 0.3; }
  .off .bead { opacity: 0.6; filter: grayscale(1); }
  b { position: absolute; left: 50%; bottom: calc(100% + 7px); translate: -50% 6px; opacity: 0; font: 800 21px/1 var(--display); letter-spacing: -0.03em; font-variant-numeric: tabular-nums; transition: opacity 0.05s; }
  .about b { opacity: 1; translate: -50% 0; transition: opacity 0.18s, translate 0.25s cubic-bezier(0.2, 0.9, 0.3, 1.4); }
  .name { align-self: center; min-height: 44px; padding: 10px 6px 4px; margin: 0 -8px; font: 800 clamp(16px, 1.7vw, 24px)/1 var(--display); letter-spacing: -0.035em; text-transform: uppercase; white-space: nowrap; touch-action: pan-y; transition: color 0.2s, scale 0.3s cubic-bezier(0.2, 0.9, 0.3, 1.6); }
  .name:hover, .name.lit { color: var(--ink); }
  .name.lit { scale: 1.12; }
  p { margin: 0 0 4px; font-size: 14px; text-align: center; }
  p strong { margin-right: 3px; }
  .keep { display: flex; align-items: center; gap: 8px; }
  .keep span { flex: 1; padding-left: 4px; font-size: 14px; }
  .keep .pill { min-height: 44px; }
</style>
