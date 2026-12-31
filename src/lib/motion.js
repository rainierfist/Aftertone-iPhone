import { tick } from 'svelte'
import { cubicOut } from 'svelte/easing'

export const calm = matchMedia('(prefers-reduced-motion: reduce)')

/** While one page gives way to the next: `ready` until they move, `done` is settled once they stand still again. */
export const turning = { ready: false, done: null }

// How things within a page come and go. Nothing appears, disappears or jumps in a single frame.

/** Fades in or out where it is. */
export function melt(node, { ms = 220, delay = 0, grow = 1 } = {}) {
  const full = +getComputedStyle(node).opacity
  return { duration: calm.matches ? 0 : ms, delay: calm.matches ? 0 : delay, easing: cubicOut,
    css: (t, u) => `opacity: ${t * full};${grow === 1 ? '' : ` scale: ${1 - u * (1 - grow)};`}` }
}
/** Fades out above what takes its place, which can settle at once. Called back before it is gone, it stands in the
    page again and can be pressed. */
export function giveWay(node, { ms = 180, delay = 0 } = {}) {
  const { offsetTop: top, offsetLeft: left, offsetWidth: width, style } = node
  const gone = { position: 'absolute', top: `${top}px`, left: `${left}px`, width: `${width}px`, margin: 0, pointerEvents: 'none' }
  const was = Object.fromEntries(Object.keys(gone).map((k) => [k, style[k]]))
  Object.assign(style, gone)
  return { ...melt(node, { ms, delay }), tick: () => Object.assign(style, node.inert ? gone : was) }
}
/** Opens up room for itself, or gives it back. */
export function fold(node, { ms = 300 } = {}) {
  if (calm.matches) return { duration: 0 }
  const s = getComputedStyle(node)
  const gap = parseFloat(getComputedStyle(node.parentElement).rowGap) || 0
  const sides = ['height', 'padding-top', 'padding-bottom', 'margin-top', 'border-top-width', 'border-bottom-width'].map((k) => [k, parseFloat(s.getPropertyValue(k)) || 0])
  const below = parseFloat(s.marginBottom) || 0
  return { duration: ms, easing: cubicOut,
    css: (t) => `overflow: clip; min-height: 0; opacity: ${t}; ${sides.map(([k, v]) => `${k}: ${v * t}px`).join('; ')}; margin-bottom: ${below * t - gap * (1 - t)}px` }
}
/** For `animate:`: what stays moves to its new place. Rows far outside the window are left alone. */
export function shift(node, { from, to }) {
  const [x, y] = [from.left - to.left, from.top - to.top]
  const near = Math.min(from.top, to.top) < innerHeight + 100 && Math.max(from.bottom, to.bottom) > -100
  return { duration: calm.matches || !near || !(x || y) ? 0 : 340, easing: cubicOut, css: (t, u) => `translate: ${x * u}px ${y * u}px` }
}

// Runs a view change as one continuous move. `from` is the artwork that travels into the next page.
export function travel(change, from) {
  // iOS snapshots include the persistent player and blend two complete menus together.
  if (matchMedia("(max-width: 760px)").matches || !document.startViewTransition || calm.matches || document.hidden) return change()
  if (from) from.style.viewTransitionName = 'cover'
  const t = document.startViewTransition(async () => {
    if (from) from.style.viewTransitionName = ''
    await change()
    await tick()
  })
  t.ready.catch(() => {}) // a quicker click simply replaces the move in progress
}

/** `.mouse` stands on the page while a mouse points at things: not for a finger, and not while a list runs by under a
    mouse that rests. The menu behind the player's left edge only stays open under the pointer, so it keeps it. */
export function pointing() {
  const { classList } = document.documentElement
  const set = (on) => classList.contains('mouse') !== on && classList.toggle('mouse', on)
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) set(true) }, { passive: true })
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') set(false) }, { passive: true })
  addEventListener('wheel', (e) => { if (!e.target.closest?.('.edge')) set(false) }, { passive: true })
}

// Leans a cover toward the pointer and moves a highlight across it.
export function tilt(node) {
  let frame
  const move = (e) => {
    if (e.pointerType !== 'mouse' || calm.matches) return
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      const r = node.getBoundingClientRect()
      const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
      const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
      node.style.setProperty('--rx', `${(0.5 - y) * 14}deg`)
      node.style.setProperty('--ry', `${(x - 0.5) * 18}deg`)
      node.style.setProperty('--lx', `${x * 100}%`)
      node.style.setProperty('--ly', `${y * 100}%`)
      node.dataset.lit = ''
    })
  }
  const leave = () => {
    cancelAnimationFrame(frame)
    delete node.dataset.lit
    node.style.setProperty('--rx', '0deg')
    node.style.setProperty('--ry', '0deg')
  }
  node.addEventListener('pointermove', move)
  node.addEventListener('pointerleave', leave)
  return () => {
    cancelAnimationFrame(frame)
    node.removeEventListener('pointermove', move)
    node.removeEventListener('pointerleave', leave)
  }
}
