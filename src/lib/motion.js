import { tick } from 'svelte'

export const calm = matchMedia('(prefers-reduced-motion: reduce)')

// Runs a view change as one continuous move. `from` is the artwork that travels into the next page.
export function travel(change, from) {
  // iOS snapshots include the persistent player and blend two complete menus together.
  if (matchMedia("(max-width: 760px)").matches || !document.startViewTransition || calm.matches || document.hidden) return change()
  if (from) from.style.viewTransitionName = 'cover'
  const t = document.startViewTransition(async () => {
    if (from) from.style.viewTransitionName = ''
    change()
    await tick()
  })
  t.ready.catch(() => {}) // a quicker click simply replaces the move in progress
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
