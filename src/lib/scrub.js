import { player, seek, hold, release } from './player.svelte.js'

/** Moves the song along a slider as wide as its element: it shows where the finger is, and goes there on release. */
export function scrub(input) {
  let finger = null
  const to = (e) => {
    const box = input.getBoundingClientRect()
    return Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * player.duration
  }
  const on = {
    pointerdown(e) {
      if (finger !== null || e.button || input.disabled) return
      finger = e.pointerId
      input.setPointerCapture(finger)
      hold(to(e))
    },
    pointermove(e) { if (e.pointerId === finger) hold(to(e)) },
    pointerup(e) { if (e.pointerId === finger) { finger = null; seek(to(e)) } },
    pointercancel(e) { if (e.pointerId === finger) { finger = null; release() } },
    input() { if (finger === null) seek(input.valueAsNumber) }, // the keyboard
  }
  for (const [name, fn] of Object.entries(on)) input.addEventListener(name, fn)
}
