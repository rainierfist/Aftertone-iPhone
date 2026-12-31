// A row of cards moves with the mouse, glides on when it is let go, and gives a little at its ends, so that one
// that shows everything already answers too. Touch and trackpad scroll by themselves.
export function dragRow(row) {
  let drag, moved = false, stopped = false, frame = 0
  const end = () => row.scrollWidth - row.clientWidth
  const still = () => { cancelAnimationFrame(frame); frame = 0 }
  function down(e) {
    moved = stopped = false
    if (e.pointerType !== 'mouse' || e.button !== 0) return
    stopped = !!frame
    still()
    drag = { id: e.pointerId, from: e.clientX, left: row.scrollLeft, x: e.clientX, at: e.timeStamp, speed: 0 }
  }
  function move(e) {
    if (drag?.id !== e.pointerId || !(e.buttons & 1)) return
    const dx = e.clientX - drag.from
    if (!moved && Math.abs(dx) < 5) return
    if (!moved) {
      row.setPointerCapture(e.pointerId)
      row.classList.add('dragging')
      moved = true
    }
    const ms = e.timeStamp - drag.at
    if (ms > 0) Object.assign(drag, { speed: drag.speed * 0.4 + ((drag.x - e.clientX) / ms) * 0.6, x: e.clientX, at: e.timeStamp })
    const to = drag.left - dx, over = to - Math.max(0, Math.min(end(), to))
    row.scrollLeft = to
    row.style.translate = over ? `${(-90 * over) / (Math.abs(over) + 160)}px` : ''
  }
  function up(e) {
    if (drag?.id !== e.pointerId) return
    let speed = Math.max(-4, Math.min(4, drag.speed)) // px in a millisecond
    const held = e.timeStamp - drag.at > 60 // it lay still under the hand before it was let go
    drag = null
    row.classList.remove('dragging')
    if (row.style.translate) {
      row.animate({ translate: [row.style.translate, '0px'] }, { duration: 480, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' })
      row.style.translate = ''
    } else if (moved && !held) {
      let left = row.scrollLeft, then = performance.now()
      const glide = (now) => {
        const ms = Math.max(0, now - then)
        then = now
        row.scrollLeft = left += speed * ms
        speed *= Math.exp(-ms / 320)
        frame = Math.abs(speed) > 0.04 && left > 0 && left < end() ? requestAnimationFrame(glide) : 0
      }
      frame = requestAnimationFrame(glide)
    }
  }
  // Letting go of a row, or stopping it, is not a press on the card under the mouse.
  function click(e) {
    if ((moved || stopped) && e.detail) {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    moved = stopped = false
  }
  const handlers = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, lostpointercapture: up, click, dragstart: (e) => e.preventDefault() }
  for (const [type, fn] of Object.entries(handlers)) row.addEventListener(type, fn, true)
  row.addEventListener('wheel', still, { passive: true })
  return () => {
    still()
    for (const [type, fn] of Object.entries(handlers)) row.removeEventListener(type, fn, true)
    row.removeEventListener('wheel', still)
  }
}
