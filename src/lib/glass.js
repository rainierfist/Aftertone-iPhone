// Liquid glass: bends whatever is behind an element at its rounded rim, like a thick lens.
// Chromium can run an SVG displacement filter on the backdrop. Safari cannot, so there the
// stylesheet's frosted version stays.
const lens = /Chrome\//.test(navigator.userAgent) && !matchMedia('(prefers-reduced-transparency: reduce)').matches
const NS = 'http://www.w3.org/2000/svg'
let count = 0
let defs

export function glass(node) {
  node.classList.add('glass')
  if (!lens) return
  if (!defs) {
    defs = document.createElementNS(NS, 'svg')
    defs.setAttribute('style', 'position:absolute;width:0;height:0')
    defs.setAttribute('aria-hidden', 'true')
    document.body.append(defs)
  }
  const id = `glass${++count}`
  const filter = document.createElementNS(NS, 'filter')
  defs.append(filter)
  let frame, was = ''

  function shape() {
    const w = Math.round(node.offsetWidth)
    const h = Math.round(node.offsetHeight)
    if (!w || !h || was === `${w}x${h}`) return
    was = `${w}x${h}`
    const radius = Math.min(parseFloat(getComputedStyle(node).borderRadius) || 0, w / 2, h / 2)
    const rim = Math.min(26, h / 2.4)
    const [W, H] = [Math.ceil(w / 2), Math.ceil(h / 2)] // half size is plenty for a smooth map
    const map = Object.assign(document.createElement('canvas'), { width: W, height: H })
    const g = map.getContext('2d')
    const px = g.createImageData(W, H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [cx, cy] = [x * 2 + 1 - w / 2, y * 2 + 1 - h / 2]
      const [qx, qy] = [Math.abs(cx) - w / 2 + radius, Math.abs(cy) - h / 2 + radius]
      const [ax, ay] = [Math.max(qx, 0), Math.max(qy, 0)]
      const inside = radius - Math.hypot(ax, ay) - Math.min(Math.max(qx, qy), 0)
      // Outward direction of the nearest edge.
      let [nx, ny] = ax || ay ? [ax, ay] : qx > qy ? [1, 0] : [0, 1]
      const len = Math.hypot(nx, ny) || 1
      nx = (nx / len) * Math.sign(cx)
      ny = (ny / len) * Math.sign(cy)
      const t = Math.min(1, Math.max(0, 1 - inside / rim))
      const bend = t * t * (3 - 2 * t) // flat face, steep shoulder
      const i = (y * W + x) * 4
      px.data[i] = 128 - nx * bend * 127
      px.data[i + 1] = 128 - ny * bend * 127
      px.data[i + 2] = 128
      px.data[i + 3] = 255
    }
    g.putImageData(px, 0, 0)
    filter.innerHTML = `<feImage href="${map.toDataURL()}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>
      <feGaussianBlur in="SourceGraphic" stdDeviation="9" result="soft"/>
      <feDisplacementMap in="soft" in2="map" scale="${rim * 2.6}" xChannelSelector="R" yChannelSelector="G" result="bent"/>
      <feColorMatrix in="bent" type="saturate" values="1.7"/>`
    for (const [k, v] of Object.entries({ id: `${id}-${was}`, x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })) filter.setAttribute(k, v)
    node.style.backdropFilter = `url(#${id}-${was})`
  }
  const size = new ResizeObserver(() => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(shape)
  })
  size.observe(node)

  // The rim catches light from where the pointer is.
  const light = (e) => {
    const r = node.getBoundingClientRect()
    node.style.setProperty('--gx', `${e.clientX - r.left}px`)
    node.style.setProperty('--gy', `${e.clientY - r.top}px`)
  }
  node.addEventListener('pointermove', light)
  return () => {
    size.disconnect()
    cancelAnimationFrame(frame)
    node.removeEventListener('pointermove', light)
    filter.remove()
  }
}
