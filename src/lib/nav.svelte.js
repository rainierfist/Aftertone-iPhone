import { tick } from 'svelte'
import { travel, calm } from './motion.js'

function rememberView() {
  return nav.phone ? { ...nav.view, scrollY: document.querySelector('main')?.scrollTop || 0 } : nav.view
}

// `pages` are the pages in the window: Home, which stays for good, the one on show, and for a moment the one it
// replaces. That one has `left`: what it showed and where it stood.
export const nav = $state({ view: { name: 'home' }, pages: [{ id: 0, left: null }], shown: 0, back: [], forward: [], side: null, stage: false, menu: null, versions: false, offer: null, phone: false, moving: false })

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

// One page gives way to the next: the old one stands where it was until the new one is drawn, then they cross over.
let turn = 0
let arriving = null
// The page being left keeps its colours while everything else takes those of the next.
const INKS = ['bg', 'raise', 'solid', 'hover', 'line', 'text', 'dim', 'accent', 'on-accent', 'ink', 'ink-1', 'ink-2'].map((n) => `--${n}`)
const inks = () => { const now = getComputedStyle(document.documentElement); return INKS.map((n) => `${n}:${now.getPropertyValue(n)}`).join(';') }
async function show(view, { x = 0, y = 0, scroll = 0, still = false } = {}) {
  const id = ++turn
  const main = document.querySelector('main')
  const find = (page) => main.querySelector(`[data-page="${page}"]`)
  const old = nav.pages.find((p) => p.id === nav.shown)
  const seen = arriving ? getComputedStyle(find(old.id)).opacity : 1
  arriving?.cancel()
  settle()
  still ||= nav.stage || calm.matches || !find(old.id) // under the full player nobody sees the page change
  const stood = main.scrollTop
  if (!still) old.left = { view: nav.view, top: scroll - stood, inks: inks() }
  nav.view = view
  nav.shown = view.name === 'home' ? 0 : id
  if (nav.shown) nav.pages.push({ id, left: null })
  if (still) settle()
  if (!still) hold(480)
  await tick()
  if (id !== turn) return
  main.scrollTop = scroll
  if (still) return
  old.left.top = main.scrollTop - stood
  const leaving = find(old.id).animate([{ opacity: seen }, { opacity: 0 }], { duration: 170, easing: 'ease-out', fill: 'forwards' })
  const coming = find(nav.shown).animate([{ opacity: 0, translate: `${x}px ${y}px` }, { opacity: 1, translate: '0px 0px' }],
    { duration: 340, delay: 50, easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'backwards' })
  leaving.pause()
  coming.pause()
  arriving = coming
  const cancel = drawn(() => { leaving.play(); coming.play() })
  const arrived = await coming.finished.then(() => true, () => false) // false when the next page change cut in
  if (arrived) { arriving = null; settle() } else cancel()
  await tick()
  leaving.cancel()
}
/** Clears away the page that was replaced. */
function settle() {
  nav.pages = nav.pages.filter((p) => p.id === 0 || p.id === nav.shown)
  nav.pages[0].left = null
}

export function go(name, params = {}, from = null) {
  const change = () => {
    nav.back.push(rememberView())
    nav.forward = []
    const done = show({ name, ...params }, { y: name === 'home' ? 0 : 12, still: !!from && !nav.phone })
    nav.stage = false
    return done
  }
  if (from && !nav.phone) travel(change, from)
  else change()
}

/** Leaves a page about to be deleted for the library, and forgets it in both directions. Resolves once it is gone. */
export function dismiss(gone) {
  const kept = (v) => v.name !== gone.name || v.id !== gone.id
  nav.back = nav.back.filter(kept)
  nav.forward = nav.forward.filter(kept)
  const to = nav.back.at(-1)?.name === 'library' ? nav.back.pop() : { name: 'library' }
  return show(to, { x: -14, scroll: to.scrollY })
}

// The full player lies over a page and counts as a step of its own: back leaves it, forward returns to it.
const PLAYER = 'player'
export function step(from, to) {
  if (from === 'back' && nav.stage) { nav.stage = false; nav.forward.push(PLAYER); return }
  if (!nav[from].length) return
  if (nav[from].at(-1) === PLAYER) { nav[from].pop(); nav.stage = true; return }
  const view = nav[from].pop()
  nav[to].push(rememberView())
  show(view, { x: view.name === 'home' ? 0 : from === 'back' ? -14 : 14, scroll: view.scrollY })
  nav.stage = false
}

/** Opens a page; choosing the one already open leads back to its top. */
export function open(name, params = {}) {
  if (nav.view.name !== name || nav.view.id !== params.id) return go(name, params)
  document.querySelector('main').scrollTo({ top: 0, behavior: nav.stage ? 'instant' : 'smooth' })
  if (nav.stage) showStage(false)
}
export const home = () => open('home')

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
