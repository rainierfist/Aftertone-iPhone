<script>
  // The equalizer: ten slim glasses, filled in the song's colours. A fuller glass gives more of its band, and the music
  // rises in each as far as it is filled. They stand together as the four parts of the music; holding a part's name
  // lets it be heard alone. See lib/sound.svelte.js.
  import { player, audio } from '../lib/player.svelte.js'
  import { library } from '../lib/library.svelte.js'
  import { LIMIT, FLAT, SAYS, PARTS, SIGNATURE, isSignature, turn, shape, pull, solo, levels, watch } from '../lib/sound.svelte.js'
  import { tapLight } from '../lib/afterglow.js'
  import { calm } from '../lib/motion.js'
  import Choice from './Choice.svelte'
  // `active` while it is in sight; `lone` where it has a page's panel to itself.
  let { active = true, lone = false } = $props()
  const eq = $derived(library.eq)
  const gains = $derived(eq.on ? eq.bands : FLAT)
  const chosen = $derived(!eq.on ? 'off' : isSignature(eq.bands) ? 'signature' : 'own')
  const whole = (gain) => Math.sign(gain) * Math.round(Math.abs(gain))
  const signed = (gain) => { const v = whole(gain); return v ? `${v > 0 ? '+' : '−'}${Math.abs(v)}` : '0' }
  // From the heading's ink to the two beside it, as the logo is printed.
  const hue = (i) => (i < 4.5 ? `color-mix(in oklab, var(--ink) ${(i / 4.5) * 100}%, var(--ink-2))` : `color-mix(in oklab, var(--ink) ${((9 - i) / 4.5) * 100}%, var(--ink-1))`)
  let held = $state(-1) // the glass under the finger
  let near = $state(-1) // the one the mouse or the keyboard is at
  let alone = $state.raw(null) // the part that is heard by itself
  const about = $derived(held >= 0 ? held : near)

  // The music in the glasses. In silence they are simply full.
  const liquid = []
  $effect(() => {
    if (!active) return
    const stop = watch()
    const loud = Array(10).fill(0)
    const high = Array(10).fill(1)
    let last = performance.now()
    let frame = requestAnimationFrame(function draw(ms) {
      const dt = Math.min(0.05, (ms - last) / 1000)
      last = ms
      const hears = (library.eq.on || alone) && player.playing && !player.loading && !calm.matches && levels(loud, audio.currentTime)
      liquid.forEach((el, i) => {
        const to = hears ? 0.12 + 0.88 * loud[i] : 1
        if (Math.abs(to - high[i]) < 0.002) return
        high[i] += (to - high[i]) * (1 - Math.exp(-(to > high[i] && hears ? 22 : 7) * dt))
        el.style.transform = `translateY(${((1 - high[i]) * 100).toFixed(1)}%)`
      })
      frame = requestAnimationFrame(draw)
    })
    return () => { cancelAnimationFrame(frame); stop() }
  })

  // A glass follows how far the finger goes, so a touch alone changes nothing. A sweep to the side takes the others along.
  const slots = []
  let grip = null
  let last = {} // the press before, for a double press, which Safari does not report for fingers
  function grab(e, i) {
    if (e.button || grip) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const { width, height } = e.currentTarget.getBoundingClientRect()
    grip = { id: e.pointerId, x: e.clientX, y: e.clientY, gain: gains[i], step: (2 * LIMIT) / (height - width), way: '' }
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
      while (held !== at) { pull(held, to); held += Math.sign(at - held) }
    }
    pull(held, to)
  }
  function drop(e) {
    if (grip?.id !== e.pointerId) return
    grip = null
    held = near = -1
  }
  function keys(e, i) {
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 3, PageDown: -3 }[e.key]
    if (!by && e.key !== 'Home') return
    e.preventDefault()
    e.stopPropagation()
    pull(i, by ? gains[i] + by : 0)
  }

  // A name held down plays its part alone. A finger that only starts to scroll is let go.
  let waiting
  const hear = (part) => { clearTimeout(waiting); alone = part; solo(part) }
  const hold = (e, part) => { if (!e.button) { clearTimeout(waiting); waiting = setTimeout(() => hear(part), 130) } }
  const release = () => { if (alone || waiting) hear(null); waiting = null }
  $effect(() => { if (active) return release })

  function choose(e, key) {
    tapLight(e, e.currentTarget.parentElement)
    if (key === 'off') turn(false)
    else shape(key === 'signature' ? SIGNATURE : eq.own ?? FLAT)
  }
</script>

<div class={['equalizer', { lone, off: !eq.on }]}>
  <div class="glasses">
    {#each PARTS as part (part.name)}
      <div class={['part', { back: alone && alone !== part }]} style:flex={part.to - part.from + 1}>
        <div class="row">
          {#each SAYS.slice(part.from, part.to + 1) as [name, says], k (name)}
            {@const i = part.from + k}
            <button class={['slot', { held: held === i, about: about === i }]} bind:this={slots[i]} style:--hue={hue(i)} style:--v={(gains[i] + LIMIT) / (2 * LIMIT)}
              role="slider" aria-label={name} aria-description={says} aria-orientation="vertical" aria-valuemin={-LIMIT} aria-valuemax={LIMIT} aria-valuenow={whole(gains[i])} aria-valuetext="{signed(gains[i])} decibels"
              onpointerdown={(e) => grab(e, i)} onpointermove={move} onpointerup={drop} onpointercancel={drop} onlostpointercapture={drop} onkeydown={(e) => keys(e, i)}
              onpointerenter={(e) => { if (e.pointerType === 'mouse') near = i }} onpointerleave={() => (near = -1)} onfocus={(e) => { if (e.currentTarget.matches(':focus-visible')) near = i }} onblur={() => (near = -1)}>
              <span class="glas"><span class="fill"><i bind:this={liquid[i]}></i></span></span>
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
  <p class="dim">{#if about >= 0}<strong style:color={hue(about)}>{SAYS[about][0]}</strong> {SAYS[about][1]}{:else}Fuller is more. Hold a name to hear only that part.{/if}</p>
  <Choice label="Shape of the sound" options={{ off: 'Off', signature: 'Signature', own: 'Yours' }} value={chosen} rim="signature" pick={choose} />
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
  .fill { position: absolute; inset: auto 0 0; height: calc(100cqw + (100cqh - 100cqw) * var(--v)); border-radius: 99px; overflow: hidden; background: color-mix(in oklab, var(--hue) 34%, transparent); transition: height 0.55s cubic-bezier(0.3, 1.35, 0.4, 1), background 0.4s; }
  .held .fill { transition: none; }
  .fill i { position: absolute; inset: 0; border-radius: 99px 99px 0 0; background: linear-gradient(to top, color-mix(in oklab, var(--hue) 58%, black), var(--hue) 62%, color-mix(in oklab, var(--hue) 72%, white)); transition: opacity 0.4s; will-change: transform; }
  .fill::after { content: ''; position: absolute; left: 30%; right: 30%; top: calc(50cqw - 1.5px); height: 3px; border-radius: 3px; background: #fff; box-shadow: 0 1px 4px rgb(0 0 0 / 0.35); }
  .off .fill { background: rgb(255 255 255 / 0.14); }
  .off .fill i { opacity: 0; }
  .off .fill::after { opacity: 0.55; }
  b { position: absolute; left: 50%; bottom: calc(100% + 7px); translate: -50% 6px; opacity: 0; font: 800 21px/1 var(--display); letter-spacing: -0.03em; font-variant-numeric: tabular-nums; transition: opacity 0.18s, translate 0.25s cubic-bezier(0.2, 0.9, 0.3, 1.4); }
  .about b { opacity: 1; translate: -50% 0; }
  .name { align-self: center; min-height: 44px; padding: 10px 6px 4px; margin: 0 -8px; font: 800 clamp(16px, 1.7vw, 24px)/1 var(--display); letter-spacing: -0.035em; text-transform: uppercase; white-space: nowrap; touch-action: pan-y; transition: color 0.2s, scale 0.3s cubic-bezier(0.2, 0.9, 0.3, 1.6); }
  .name:hover, .name.lit { color: var(--ink); }
  .name.lit { scale: 1.12; }
  p { margin: 0 0 4px; font-size: 14px; text-align: center; }
  p strong { margin-right: 3px; }

  /* In the player the glasses take what room the panel leaves above the choices. */
  .lone { height: 100%; grid-template-rows: minmax(0, 1fr) auto auto; gap: 10px; padding: 4px 14px 12px; }
  .lone .glasses { height: auto; min-height: 0; }
</style>
