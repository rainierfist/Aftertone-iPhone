// A row of cards moves with the mouse, glides on when it is let go, and gives a little at its ends, so that one
// that shows everything already answers too. Touch and trackpad scroll by themselves. `snap` lets it come to rest with
// a card at its start, or in the middle where the row has room for that.
import { calm } from './motion.js'

const pulls = new WeakMap() // what moves a row, by the row
const ends = (row) => row.scrollWidth - row.clientWidth
const within = (n, most) => Math.max(0, Math.min(most, n))
/** Where a row stands with this card in front. */
export const placeOf = (row, i) => within(row.children[i].offsetLeft - row.children[0].offsetLeft, ends(row))
/** The card that stands in front at `left`. */
export function frontOf(row, left = row.scrollLeft) {
  let best = 0
  for (let i = 1; i < row.children.length; i++) if (Math.abs(placeOf(row, i) - left) < Math.abs(placeOf(row, best) - left)) best = i
  return best
}
/** Draws a row along until this card is in front. It ends there to the pixel. */
export const pullTo = (row, i) => pulls.get(row)?.pull(placeOf(row, within(i, row.children.length - 1)))
/** Goes `n` cards on. Pressed again while the row still moves, it counts from where that leads. */
export const stepBy = (row, n) => pullTo(row, frontOf(row, pulls.get(row)?.goal ?? row.scrollLeft) + n)
/** Turns a row on by what it shows, less one card that stays in sight. */
export function page(row, way) {
  const step = row.children.length > 1 ? row.children[1].offsetLeft - row.children[0].offsetLeft : row.clientWidth
  stepBy(row, way * Math.max(1, Math.floor(row.clientWidth / step) - 1))
}

export function dragRow(row, { snap = false } = {}) {
  let drag, moved = false, stopped = false, frame = 0
  const own = { pull, goal: null }
  const still = () => { cancelAnimationFrame(frame); if (frame) row.style.scrollSnapType = ''; frame = 0; own.goal = null }
  // A spring that takes up the speed it was let go with, in px a second.
  function pull(to, speed = 0) {
    still()
    if (calm.matches) return void (row.scrollLeft = to)
    own.goal = to
    row.style.scrollSnapType = 'none'
    let left = row.scrollLeft, then = performance.now()
    const go = (now) => {
      for (let ms = Math.min(50, now - then); ms > 0; ms -= 4) {
        const s = Math.min(4, ms) / 1000
        speed += (95 * (to - left) - 18.5 * speed) * s
        left += speed * s
      }
      then = now
      const there = Math.abs(to - left) < 0.4 && Math.abs(speed) < 8
      row.scrollLeft = there ? to : left
      if (!there) return void (frame = requestAnimationFrame(go))
      still()
    }
    frame = requestAnimationFrame(go)
  }
  function down(e) {
    moved = stopped = false
    if (e.pointerType !== 'mouse' || e.button !== 0) return
    stopped = !!frame
    still()
    drag = { id: e.pointerId, from: e.clientX, left: row.scrollLeft, x: e.clientX, at: e.timeStamp, speed: 0 }
  }
  function move(e) {
    if (drag?.id !== e.pointerId || !(e.buttons & 1)) return
    if (!moved && Math.abs(e.clientX - drag.from) < 5) return
    if (!moved) {
      row.setPointerCapture(e.pointerId)
      row.classList.add('dragging')
      moved = true
      drag.from = e.clientX // it is taken up where it is, without a jump
    }
    const ms = e.timeStamp - drag.at
    if (ms > 0) Object.assign(drag, { speed: drag.speed * 0.4 + ((drag.x - e.clientX) / ms) * 0.6, x: e.clientX, at: e.timeStamp })
    const to = drag.left + drag.from - e.clientX, over = to - within(to, ends(row))
    row.style.scrollSnapType = 'none'
    row.scrollLeft = to
    row.style.translate = over ? `${(-90 * over) / (Math.abs(over) + 160)}px` : ''
  }
  function up(e) {
    if (drag?.id !== e.pointerId) return
    let speed = Math.max(-4, Math.min(4, drag.speed)) // px in a millisecond
    const held = e.timeStamp - drag.at > 60 // it lay still under the hand before it was let go
    if (held) speed = 0
    drag = null
    row.classList.remove('dragging')
    if (row.style.translate) {
      row.animate({ translate: [row.style.translate, '0px'] }, { duration: 480, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' })
      row.style.translate = ''
    } else if (moved && snap) {
      const at = frontOf(row), far = frontOf(row, row.scrollLeft + speed * 260)
      pull(placeOf(row, far === at && Math.abs(speed) > 0.3 ? within(at + Math.sign(speed), row.children.length - 1) : far), speed * 1000)
    } else if (moved && speed) {
      let left = row.scrollLeft, then = performance.now()
      const glide = (now) => {
        const ms = Math.max(0, now - then)
        then = now
        row.scrollLeft = left += speed * ms
        speed *= Math.exp(-ms / 320)
        frame = Math.abs(speed) > 0.04 && left > 0 && left < ends(row) ? requestAnimationFrame(glide) : 0
      }
      frame = requestAnimationFrame(glide)
    }
    if (!frame) row.style.scrollSnapType = ''
  }
  // Letting go of a row, or stopping it, is not a press on the card under the mouse.
  function click(e) {
    if ((moved || stopped) && e.detail) {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    moved = stopped = false
  }
  // A trackpad leaves a row anywhere. Under a finger the page itself sees to it.
  let wheeled
  function wheel(e) {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
    still()
    clearTimeout(wheeled)
    if (snap) wheeled = setTimeout(() => pullTo(row, frontOf(row)), 140)
  }
  pulls.set(row, own)
  const handlers = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, lostpointercapture: up, click, dragstart: (e) => e.preventDefault() }
  for (const [type, fn] of Object.entries(handlers)) row.addEventListener(type, fn, true)
  row.addEventListener('wheel', wheel, { passive: true })
  return () => {
    still()
    clearTimeout(wheeled)
    for (const [type, fn] of Object.entries(handlers)) row.removeEventListener(type, fn, true)
    row.removeEventListener('wheel', wheel)
  }
}

/** A row that moves as if its cards hung on one string. The one under the hand stays with it, and the others follow,
    each a little after the one before. They lean into the movement, and light runs over them as they turn. Once the
    row rests everything is back in its place, and nothing of this is left.
    What is drawn of it stands in app.css, under `.flow`. */
export const flowRow = (options) => (row) => {
  const stop = dragRow(row, options)
  if (calm.matches) return stop
  row.classList.add('flow')
  const cards = new Map() // how far each hangs behind, its speed, and how many cards it is from the hand
  let frame = 0, then = 0, last = row.scrollLeft, way = 1, hand = null
  const place = () => row.scrollLeft - (parseFloat(row.style.translate) || 0)
  function step(now) {
    const s = Math.min(0.05, Math.max(0.001, (now - then) / 1000)), at = place(), by = at - last
    then = now
    last = at
    if (by) way = Math.sign(by)
    const [from, to] = [row.scrollLeft - 60, row.scrollLeft + row.clientWidth + 60]
    const seen = [...row.children].filter((c) => c.offsetLeft + c.offsetWidth > from && c.offsetLeft < to)
    const first = hand && seen.includes(hand) ? seen.indexOf(hand) : way > 0 ? 0 : seen.length - 1
    let awake = Math.abs(by) > 0.05
    for (const card of cards.keys()) if (!seen.includes(card)) { clear(card); cards.delete(card) }
    seen.forEach((card, i) => {
      const n = Math.abs(i - first)
      const c = cards.get(card) ?? cards.set(card, { x: 0, v: 0, n }).get(card)
      c.n += (n - c.n) * (1 - Math.exp(-s * 9))
      c.x += by
      const k = 320 / (1 + Math.min(c.n, 5) * 0.24), slow = 2 * 0.56 * Math.sqrt(k)
      for (let left = s; left > 0; left -= 0.004) {
        const d = Math.min(0.004, left)
        c.v += (-k * c.x - slow * c.v) * d
        c.x += c.v * d
      }
      if (Math.abs(c.x) > 0.8 || Math.abs(c.v) > 12) awake = true
      const pull = Math.tanh(c.x / 95)
      card.style.setProperty('--lag', `${(Math.min(38, 9 * c.n) * pull).toFixed(2)}px`)
      card.style.setProperty('--lean', `${(19 * pull).toFixed(2)}deg`)
      card.style.setProperty('--slip', pull.toFixed(3))
      card.style.setProperty('--wet', Math.min(1, Math.abs(pull) * 2.4).toFixed(3))
    })
    if (awake) return void (frame = requestAnimationFrame(step))
    for (const card of cards.keys()) clear(card)
    cards.clear()
    row.classList.remove('flowing')
    frame = 0
  }
  const clear = (card) => ['--lag', '--lean', '--slip', '--wet'].forEach((p) => card.style.removeProperty(p))
  function wake() {
    if (frame || !row.clientWidth) return
    row.classList.add('flowing')
    then = performance.now() - 16
    frame = requestAnimationFrame(step)
  }
  // A row that was put somewhere else while nobody saw it has not moved.
  const seen = new IntersectionObserver(() => { if (!frame) last = place() })
  seen.observe(row)
  const take = (e) => (hand = [...row.children].find((c) => c.contains(e.target)) ?? null)
  const drop = () => (hand = null)
  row.addEventListener('scroll', wake, { passive: true })
  row.addEventListener('pointermove', wake, { passive: true }) // at its ends a row gives without scrolling
  row.addEventListener('pointerdown', take, { passive: true, capture: true })
  addEventListener('pointerup', drop, { passive: true })
  row.addEventListener('touchend', drop, { passive: true })
  return () => {
    stop()
    cancelAnimationFrame(frame)
    seen.disconnect()
    removeEventListener('pointerup', drop)
    for (const [type, fn] of [['scroll', wake], ['pointermove', wake], ['touchend', drop]]) row.removeEventListener(type, fn)
    row.removeEventListener('pointerdown', take, true)
  }
}
