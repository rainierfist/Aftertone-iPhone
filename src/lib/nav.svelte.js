import { travel } from './motion.js'

export const nav = $state({ view: { name: 'home' }, back: [], forward: [], side: null, stage: false, menu: null, versions: false, offer: null, phone: false })

const narrow = matchMedia('(max-width: 760px)')
nav.phone = narrow.matches
narrow.addEventListener('change', () => (nav.phone = narrow.matches))

export function go(name, params = {}, from = null) {
  travel(() => {
    nav.back.push(nav.view)
    nav.forward = []
    nav.view = { name, ...params }
    nav.stage = false
  }, from)
}

// The full player lies over a page and counts as a step of its own: back leaves it, forward returns to it.
const PLAYER = 'player'
export function step(from, to) {
  if (from === 'back' && nav.stage) return travel(() => { nav.stage = false; nav.forward.push(PLAYER) })
  if (!nav[from].length) return
  travel(() => {
    const view = nav[from].pop()
    if (view === PLAYER) return (nav.stage = true)
    nav[to].push(nav.view)
    nav.view = view
    nav.stage = false
  })
}

export function home() {
  if (nav.view.name !== 'home') return go('home')
  if (nav.stage) showStage(false)
  document.querySelector('main').scrollTo({ top: 0, behavior: 'smooth' })
}

export const showStage = (on) => travel(() => {
  nav.stage = on
  nav.forward = nav.forward.filter((v) => v !== PLAYER)
})

export function openMenu(event, track, extra = {}) {
  event.preventDefault()
  event.stopPropagation()
  nav.menu = { x: event.clientX, y: event.clientY, track, ...extra }
}
