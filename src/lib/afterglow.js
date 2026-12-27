import { calm } from './motion.js'

export function tabWave({ currentTarget: button }) {
  if (calm.matches) return
  button.parentElement.querySelector('.tabWave')?.remove()
  if (matchMedia('(max-width: 760px)').matches) {
    const light = document.createElement('i')
    light.className = 'tabWave mobileTabWave'
    light.setAttribute('aria-hidden', 'true')
    button.append(light)
    const sweep = light.animate([
      { opacity: 0, transform: 'translateY(15px) scale(.82)' },
      { opacity: 1, transform: 'translateY(0) scale(1)', offset: .31 },
      { opacity: 0, transform: 'translateY(-13px) scale(1.08)' },
    ], { duration: 430, easing: 'ease-out' })
    sweep.finished.then(() => light.remove(), () => light.remove())
  } else {
    const box = button.getBoundingClientRect()
    afterglow(button, { clientX: box.left + box.width / 2, clientY: box.bottom + 5 })
    button.lastElementChild.classList.add('tabWave')
  }
  const icon = button.querySelector('svg')
  icon?.getAnimations().filter(a => a.id === 'tab-press').forEach(a => a.cancel())
  icon?.animate([
    { transform: 'scale(1)' }, { transform: 'scale(.94)', offset: .2 },
    { transform: 'translateY(-1px) scale(1.04)', offset: .57 }, { transform: 'none' }
  ], { id: 'tab-press', duration: 320, easing: 'ease-out' })
}

export function phonePress(event) {
  if (calm.matches || !matchMedia('(max-width: 760px)').matches) return
  const button = event.target.closest?.('button:not(:disabled)')
  if (!button || button.closest('footer nav')) return
  for (const animation of button.getAnimations()) {
    if (animation.id === 'phone-press') animation.cancel()
  }
  button.animate([{ scale: '.95' }, { scale: '1' }], {
    id: 'phone-press', duration: 220, easing: 'cubic-bezier(.15,.75,.3,1)',
  })
}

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
    css: (t, u) => `mask: linear-gradient(100deg, #000 ${t * 150 - 50}%, transparent ${t * 150}%);` }
}
export function dissolve(_, { duration = 460 } = {}) {
  return { duration: calm.matches ? 0 : duration,
    css: (t, u) => `mask: linear-gradient(100deg, transparent ${u * 150 - 50}%, #000 ${u * 150}%);` }
}
