import { tick } from 'svelte'
import { travel, calm, turning } from './motion.js'
import { desktop } from './api.svelte.js'

// `pages` are the pages in the window: Home, which stays for good, the one on show, and for a moment the one it
// replaces. That one has `left`: what it showed and where it stood. A page returned to is drawn `again`: whole at once.
export const nav = $state({ view: { name: 'home' }, pages: [{ id: 0, left: null }], shown: 0, back: [], forward: [], side: null, stage: false, panel: 'deck', dark: false, menu: null, versions: false, offer: null, typing: false, phone: false, moving: false, asleep: false })

const narrow = matchMedia('(max-width: 760px)')
nav.phone = narrow.matches
narrow.addEventListener('change', () => (nav.phone = narrow.matches))

// A minimised window lets go of everything that is only there to be looked at.
if (desktop) {
  let nap
  document.addEventListener('visibilitychange', () => {
    clearTimeout(nap)
    if (document.hidden) nap = setTimeout(() => (nav.asleep = true), 4000)
    else nav.asleep = false
  })
}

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
async function show(view, { x = 0, y = 0, scroll = 0, still = false, again = false } = {}) {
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
  if (nav.shown) nav.pages.push({ id, left: null, again })
  if (still) settle()
  turning.ready = !still
  if (!still) hold(480)
  await tick()
  if (id !== turn) return
  main.scrollTop = scroll
  if (still) return
  old.left.top = main.scrollTop - stood
  // Both pages move the same way, as one.
  const leaving = find(old.id).animate([{ opacity: seen, translate: '0px 0px' }, { opacity: 0, translate: `${-x / 2}px 0px` }], { duration: 200, easing: 'cubic-bezier(.4,0,.8,.6)', fill: 'forwards' })
  const coming = find(nav.shown).animate([{ opacity: 0, translate: `${x}px ${y}px` }, { opacity: 1, translate: '0px 0px' }],
    { duration: 380, delay: 60, easing: 'cubic-bezier(.16,.8,.24,1)', fill: 'backwards' })
  leaving.pause()
  coming.pause()
  arriving = coming
  const landed = coming.finished.then(() => true, () => false) // false when the next page change cut in
  const cancel = drawn(() => { leaving.play(); coming.play(); turning.ready = false; turning.done = landed })
  const arrived = await landed
  if (turning.done === landed) turning.done = null
  if (arrived) { arriving = null; settle() } else cancel()
  await tick()
  leaving.cancel()
}
/** Clears away the page that was replaced. */
function settle() {
  nav.pages = nav.pages.filter((p) => p.id === 0 || p.id === nav.shown)
  nav.pages[0].left = null
}

// The arrows lead through places: a page, or the full player over a page with the `player` panel it showed. The page
// under the open player is always the latest place in `back`.
const here = () => ({ ...nav.view, scrollY: document.querySelector('main')?.scrollTop || 0, ...(nav.stage && { player: nav.panel }) })
const same = (a, b) => ['name', 'id', 'q', 'url'].every((k) => a[k] === b[k])

export function go(name, params = {}, from = null) {
  const change = () => {
    settled()
    nav.back.push(here())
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
  const last = nav.back.at(-1)
  const to = last?.name === 'library' && !last.player ? nav.back.pop() : { name: 'library' }
  return show(to, { x: -SIDE, scroll: to.scrollY, again: true })
}

const SIDE = 44 // how far a page comes in from the side its arrow points to

// When a step leads to the player over another page, that page waits until the player has covered it.
let covered = null
function settled() {
  covered?.()
  covered = null
}

export function step(from, to) {
  if (!nav[from].length) return
  settled()
  const { player, ...view } = nav[from].pop()
  nav[to].push(here())
  const turnTo = (x = 0) => same(view, nav.view) || show(view, { x, scroll: view.scrollY, again: true })
  if (!player) {
    turnTo(from === 'back' ? -SIDE : SIDE)
    nav.stage = false
    return
  }
  nav.panel = player
  if (nav.stage) return turnTo()
  nav.stage = true
  const timer = setTimeout(settled, 700)
  covered = () => { clearTimeout(timer); turnTo() }
}

/** The places, for a page that has to start anew, and back to them. */
export const places = () => ({ view: nav.view, back: nav.back.slice(-30), forward: nav.forward.slice(-30), stage: nav.stage, panel: nav.panel })
export function restore(was) {
  Object.assign(nav, was)
  if (was.view.name === 'home') return
  nav.shown = ++turn
  nav.pages.push({ id: turn, left: null, again: true })
}

/** Opens a page; choosing the one already open leads back to its top. */
export function open(name, params = {}) {
  if (nav.view.name !== name || nav.view.id !== params.id) return go(name, params)
  document.querySelector('main').scrollTo({ top: 0, behavior: nav.stage ? 'instant' : 'smooth' })
  if (nav.stage) showStage(false)
}
export const home = () => open('home')
/** Opens a page, or leaves it again for the place it was opened from. */
export function flip(name) {
  if (nav.view.name !== name || nav.stage) return open(name)
  nav.back.length ? step('back', 'forward') : home()
}

// The player moves by itself (see Stage), so the page never has to stand still for a picture of it.
export function showStage(on) {
  if (on === nav.stage) return
  settled()
  if (!on) return step('back', 'forward')
  nav.back.push(here())
  nav.forward = []
  nav.stage = true
}

/** Opens a song's menu beside the button pressed (a second press closes it) or, for a right click, at the pointer. */
export function openMenu(event, track, extra = {}) {
  event.preventDefault()
  const button = event.type === 'click' ? event.currentTarget : null
  if (button && nav.menu?.button === button) return void (nav.menu = null)
  nav.menu = { button, x: event.clientX, y: event.clientY, track, ...extra }
}
