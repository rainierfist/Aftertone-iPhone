import { tick } from 'svelte'
import { travel, calm } from './motion.js'

let motion, revision = 0
async function reveal(direction, offset = 0) {
  const id = ++revision
  hold(420)
  motion?.cancel()
  await tick()
  const main = document.querySelector('main')
  if (!main || revision !== id) return
  main.scrollTop = offset
  if (calm.matches) return
  const page = main.querySelector('[data-mobile-page]:not([hidden])')
  if (!page) return
  const shift = nav.view.name === 'home' ? 0 : direction * 10
  motion = page.animate([
    { opacity: 0.82, translate: shift ? shift + 'px 0' : 'none' },
    { opacity: 1, translate: shift ? '0px 0' : 'none' }
  ], { duration: nav.phone ? 190 : 260, easing: 'cubic-bezier(.2,.75,.3,1)' })
  if (!nav.phone) return
  const mine = motion
  mine.pause()
  drawn(() => mine === motion && mine.play())
}
function rememberView() {
  return nav.phone ? { ...nav.view, scrollY: document.querySelector('main')?.scrollTop || 0 } : nav.view
}

export const nav = $state({ view: { name: 'home' }, back: [], forward: [], side: null, stage: false, menu: null, versions: false, offer: null, phone: false, moving: false })

const narrow = matchMedia('(max-width: 760px)')
nav.phone = narrow.matches
narrow.addEventListener('change', () => (nav.phone = narrow.matches))

// A phone first draws what a change needs and only then moves, so a slow frame delays the motion instead of swallowing
// it. Until the motion ends the 3D stands still and leaves every frame to it.
let rest
export function hold(ms) {
  if (!nav.phone || calm.matches) return
  nav.moving = true
  clearTimeout(rest)
  rest = setTimeout(() => (nav.moving = false), ms)
}
export const drawn = (then) => {
  let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(then)))
  return () => cancelAnimationFrame(frame)
}

export function go(name, params = {}, from = null) {
  const change = () => {
    nav.back.push(rememberView())
    nav.forward = []
    nav.view = { name, ...params }
    if (!from || nav.phone) reveal(0)
    nav.stage = false
  }
  if (from && !nav.phone) travel(change, from)
  else change()
}

// The full player lies over a page and counts as a step of its own: back leaves it, forward returns to it.
const PLAYER = 'player'
export function step(from, to) {
  if (from === 'back' && nav.stage) { nav.stage = false; nav.forward.push(PLAYER); return }
  if (!nav[from].length) return
  if (nav[from].at(-1) === PLAYER) { nav[from].pop(); nav.stage = true; return }
  travel(() => {
    const view = nav[from].pop()
    nav[to].push(rememberView())
    nav.view = view
    reveal(from === 'back' ? -1 : 1, view.scrollY)
    nav.stage = false
  })
}

export function home() {
  if (nav.view.name !== 'home') return go('home')
  document.querySelector('main').scrollTo({ top: 0, behavior: nav.stage ? 'instant' : 'smooth' })
  if (nav.stage) showStage(false)
}

// The player moves by itself (see Stage), so the page never has to stand still for a picture of it.
export function showStage(on) {
  nav.stage = on
  nav.forward = nav.forward.filter((v) => v !== PLAYER)
}

export function openMenu(event, track, extra = {}) {
  event.preventDefault()
  event.stopPropagation()
  nav.menu = { x: event.clientX, y: event.clientY, track, ...extra }
}
