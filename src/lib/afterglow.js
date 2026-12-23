import { calm } from './motion.js'

// The app's signature. When something completes, a wave of light in the song's colours crosses the
// surface it happened on, then stays on the rim for a moment. `from` is the event or element it starts at.
export function afterglow(node, from) {
  if (!node || calm.matches) return
  const r = node.getBoundingClientRect()
  const at = from?.clientX ? { x: from.clientX, y: from.clientY } : from?.getBoundingClientRect ? middle(from.getBoundingClientRect()) : { x: r.left, y: r.top + r.height / 2 }
  node.querySelector(':scope > .after')?.remove()
  const light = document.createElement('i')
  light.className = 'after'
  light.setAttribute('aria-hidden', 'true')
  light.style.setProperty('--x', `${at.x - r.left}px`)
  light.style.setProperty('--y', `${at.y - r.top}px`)
  light.append(document.createElement('i'), document.createElement('i'))
  light.lastChild.addEventListener('animationend', () => light.remove())
  node.append(light)
}

const middle = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })

// Text swaps behind the passing light: the old words dissolve, the new ones resolve after it.
export function resolveIn(_, { duration = 680, delay = 140 } = {}) {
  return { duration: calm.matches ? 0 : duration, delay: calm.matches ? 0 : delay, easing: (t) => 1 - (1 - t) ** 3,
    css: (t, u) => `mask: linear-gradient(100deg, #000 ${t * 150 - 50}%, transparent ${t * 150}%); filter: blur(${u * 5}px); text-shadow: ${u * 7}px 0 rgb(70 190 255 / ${u}), ${u * -7}px 0 rgb(255 70 130 / ${u});` }
}
export function dissolve(_, { duration = 460 } = {}) {
  return { duration: calm.matches ? 0 : duration,
    css: (t, u) => `mask: linear-gradient(100deg, transparent ${u * 150 - 50}%, #000 ${u * 150}%); filter: blur(${u * 7}px);` }
}
