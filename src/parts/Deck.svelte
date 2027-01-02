<script module>
  // Every engine of its own holds over a hundred megabytes of the graphics card. Only one player is ever in sight, so
  // on a computer they share one, and each has its picture copied onto its own canvas.
  let shared = null, players = 0
</script>

<script>
  // A CD player that plays the current song. The disc and its case carry the album artwork.
  // Buttons work, dragging the disc scrubs, dragging anything else turns the scene, and a tap on
  // the case shows its back. While a song is being found the lid stays open.
  import { untrack } from 'svelte'
  import * as THREE from 'three'
  import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
  import Art from './Art.svelte'
  import { makeTone, tones } from '../lib/tone.js'
  import { isLiked } from '../lib/library.svelte.js'
  import { player, current, energy, seek, toggle, next, previous, hold, release, audio } from '../lib/player.svelte.js'
  import { sized, clock, missing, smaller } from '../lib/format.js'
  import { tint } from '../lib/color.js'
  import { made } from '../lib/sound.svelte.js'
  import { calm } from '../lib/motion.js'
  import { nav } from '../lib/nav.svelte.js'
  // `idle` is the song offered before anything plays: its disc waits in the case.
  let { idle = null, onplay, active = true } = $props()
  let failed = $state(false)
  const track = $derived(current() ?? idle)
  const press = () => (current() ? toggle() : onplay?.())

  function build(host) {
    const touch = matchMedia("(pointer: coarse)").matches
    const engine = () => new THREE.WebGLRenderer({ antialias: true, alpha: true })
    let renderer
    try {
      renderer = touch ? engine() : (shared ??= engine())
    } catch {
      failed = true
      return
    }
    if (!touch) players++
    // A phone gets every pixel its screen has, and gives some back only when its frames come late (see `pace`).
    let ratio = Math.min(devicePixelRatio, touch ? 3 : 2)
    renderer.setPixelRatio(ratio)
    renderer.shadowMap.enabled = true
    const screen = touch ? renderer.domElement : document.createElement('canvas')
    const pen = touch ? null : screen.getContext('2d')
    host.append(screen)
    const shot = new THREE.Vector2()
    let wideness = 1, tallness = 1
    function take() {
      if (pen && (renderer.getSize(shot).x !== wideness || shot.y !== tallness)) renderer.setSize(wideness, tallness, false)
      renderer.render(scene, camera)
      if (!pen) return
      pen.clearRect(0, 0, screen.width, screen.height)
      pen.drawImage(renderer.domElement, 0, 0)
    }

    const scene = new THREE.Scene()
    const pmrem = new THREE.PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    const reflect = () => (scene.environment ??= pmrem.fromScene(room, 0.04).texture)
    scene.environmentIntensity = 0.42
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 40)
    const key = new THREE.DirectionalLight(0xfff6ec, 1.35)
    key.position.set(-2.4, 4, 5)
    key.castShadow = true
    key.shadow.mapSize.setScalar(1024)
    key.shadow.radius = 6
    key.shadow.bias = -0.0006
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 14 })
    const glow = new THREE.PointLight(0xffffff, 6, 7)
    glow.position.set(1.8, -2.2, 1.6)
    scene.add(key, glow, new THREE.HemisphereLight(0xffffff, 0x3a3236, 0.55))

    const canvas = (w, h = w) => Object.assign(document.createElement('canvas'), { width: w, height: h })
    const texture = (c) => Object.assign(new THREE.CanvasTexture(c), { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 })
    const mesh = (geometry, material, parent, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geometry, material)
      m.position.set(x, y, z)
      parent.add(m)
      return m
    }
    const plate = (w, h, r, hole) => {
      const s = new THREE.Shape()
      const [x, y] = [w / 2, h / 2]
      s.moveTo(-x + r, -y).lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0).lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2)
      s.lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI).lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5)
      if (hole) s.holes.push(new THREE.Path().absarc(0, hole.y, hole.r, 0, Math.PI * 2, true))
      return s
    }
    const slab = (shape, depth, bevel) => new THREE.ExtrudeGeometry(shape, { depth, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 48 })

    const world = new THREE.Group()
    scene.add(world)

    // --- The player. Its face looks along +z; the disc well sits in the upper part.
    const WELL = { y: 0.36, r: 1.06 }
    const deck = new THREE.Group()
    world.add(deck)
    const metal = new THREE.MeshStandardMaterial({ color: 0xa9a5a3, metalness: 0.88, roughness: 0.3 })
    const dark = new THREE.MeshStandardMaterial({ color: 0x0b090a, roughness: 0.6, metalness: 0.1, envMapIntensity: 0.5 })
    const body = mesh(slab(plate(2.5, 3.2, 0.34, WELL), 0.24, 0.035), metal, deck, 0, 0, -0.27)
    const base = mesh(slab(plate(2.46, 3.16, 0.32), 0.05, 0.02), dark, deck, 0, 0, -0.34)
    const well = mesh(new THREE.CircleGeometry(WELL.r + 0.02, 72), dark, deck, 0, WELL.y, -0.2)
    mesh(new THREE.TorusGeometry(WELL.r, 0.012, 12, 96), new THREE.MeshStandardMaterial({ color: 0x8f8c8a, metalness: 0.9, roughness: 0.25 }), deck, 0, WELL.y, 0.035)
    const spindle = mesh(new THREE.CylinderGeometry(0.066, 0.075, 0.16, 32), metal, deck, 0, WELL.y, -0.12)
    spindle.rotation.x = Math.PI / 2
    ;[body, base].forEach((m) => (m.castShadow = m.receiveShadow = true))
    well.receiveShadow = true

    // --- The lid, hinged above the well.
    const hinge = new THREE.Group()
    hinge.position.set(0, WELL.y + 1.14, 0.05)
    deck.add(hinge)
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.09, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03, side: THREE.DoubleSide, depthWrite: false })
    const pane = mesh(new THREE.CircleGeometry(1.1, 72), glass, hinge, 0, -1.14, 0.035)
    const lidRim = mesh(new THREE.TorusGeometry(1.1, 0.02, 12, 96), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.38, roughness: 0.08, clearcoat: 1 }), hinge, 0, -1.14, 0.03)
    mesh(new THREE.CapsuleGeometry(0.035, 0.5, 6, 16).rotateZ(Math.PI / 2), metal, hinge)
    const shineArt = canvas(256)
    const sg = shineArt.getContext('2d')
    const streak = sg.createLinearGradient(40, 0, 210, 256)
    for (const [at, a] of [[0.18, 0], [0.24, 0.5], [0.36, 0.5], [0.38, 0], [0.42, 0], [0.43, 0.28], [0.46, 0.28], [0.47, 0]]) streak.addColorStop(at, `rgba(255,255,255,${a})`)
    sg.fillStyle = streak
    sg.fillRect(0, 0, 256, 256)
    const shine = mesh(new THREE.CircleGeometry(1.08, 72), new THREE.MeshBasicMaterial({ map: texture(shineArt), transparent: true, opacity: 0.2, depthWrite: false }), hinge, 0, -1.14, 0.04)
    pane.renderOrder = 3
    shine.renderOrder = 4
    lidRim.renderOrder = 3

    // --- The disc: artwork print, clear hub, mirrored rim, and a rainbow that stays still as it spins.
    const disc = new THREE.Group()
    world.add(disc)
    const spin = new THREE.Group()
    disc.add(spin)
    const print = new THREE.MeshPhysicalMaterial({ color: 0x2c2728, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 0.4 })
    const mirror = new THREE.MeshStandardMaterial({ color: 0xe8e8ee, metalness: 1, roughness: 0.16, side: THREE.DoubleSide })
    const face = mesh(new THREE.RingGeometry(0.2, 0.955, 96), print, spin, 0, 0, 0.004)
    mesh(new THREE.RingGeometry(0.955, 0.985, 96), mirror, spin, 0, 0, 0.003)
    mesh(new THREE.RingGeometry(0.155, 0.2, 64), mirror, spin, 0, 0, 0.003)
    mesh(new THREE.RingGeometry(0.075, 0.155, 48), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, roughness: 0.1, side: THREE.DoubleSide }), spin, 0, 0, 0.003)
    const under = mesh(new THREE.RingGeometry(0.2, 0.985, 96), mirror, spin, 0, 0, -0.004)
    under.castShadow = true
    face.receiveShadow = true
    const rainbowArt = canvas(512)
    const rg = rainbowArt.getContext('2d')
    const cone = rg.createConicGradient(0.7, 256, 256)
    for (const start of [0, 0.5]) for (let i = 0; i <= 10; i++) cone.addColorStop(start + 0.04 + i * 0.022, `hsla(${i * 33}, 95%, 62%, ${Math.sin((i / 10) * Math.PI) * 0.62})`)
    rg.fillStyle = cone
    rg.fillRect(0, 0, 512, 512)
    const rainbow = new THREE.MeshBasicMaterial({ map: texture(rainbowArt), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false })
    const sheen = mesh(new THREE.RingGeometry(0.2, 0.985, 96), rainbow, disc, 0, 0, 0.008)
    sheen.renderOrder = 2

    // --- The jewel case with the full cover.
    const box = new THREE.Group()
    world.add(box)
    const cover = new THREE.MeshPhysicalMaterial({ color: 0x2c2728, roughness: 0.55, clearcoat: 0.55, clearcoatRoughness: 0.08, envMapIntensity: 0.45 })
    const backArt = canvas(1024)
    const backing = new THREE.MeshPhysicalMaterial({ map: texture(backArt), roughness: 0.6, clearcoat: 0.4 })
    const side = new THREE.MeshPhysicalMaterial({ color: 0x1b191a, roughness: 0.25, clearcoat: 0.8 })
    const jewel = mesh(new THREE.BoxGeometry(2.1, 2.1, 0.13), [side, side, side, side, cover, backing], box)
    const spine = mesh(new THREE.BoxGeometry(0.16, 2.1, 0.138), side, box, -1.12, 0, 0)
    jewel.castShadow = spine.castShadow = jewel.receiveShadow = true

    // --- A foil sticker on the case, as shops put on the wrapping: this copy is lossless. Its colours turn with the case.
    const LABEL = { w: 0.86, h: 0.4 }
    const label = new THREE.Group()
    label.position.set(0.53, 0.76, 0.067)
    label.rotation.z = -0.1
    label.visible = false
    box.add(label)
    const filmArt = canvas(512, 256)
    const fg = filmArt.getContext('2d')
    // Slanted bands of colour that meet at the edges, so they can run on endlessly.
    for (let x = -256; x < 512; x++) {
      const at = (x + 512) / 512
      fg.fillStyle = `oklch(${0.86 + 0.09 * Math.sin(at * Math.PI * 6)} ${0.11 + 0.05 * Math.sin(at * Math.PI * 4 + 1)} ${at * 360})`
      fg.beginPath()
      fg.moveTo(x, 0); fg.lineTo(x + 2, 0); fg.lineTo(x + 258, 256); fg.lineTo(x + 256, 256)
      fg.fill()
    }
    const foil = new THREE.MeshPhysicalMaterial({ map: texture(filmArt), metalness: 0.55, roughness: 0.22, envMapIntensity: 1.5, clearcoat: 1, clearcoatRoughness: 0.08, transparent: true, side: THREE.DoubleSide })
    foil.map.wrapS = THREE.RepeatWrapping
    const cut = new THREE.ShapeGeometry(plate(LABEL.w, LABEL.h, 0.09), 12)
    const uv = cut.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / LABEL.w + 0.5, uv.getY(i) / LABEL.h + 0.5)
    mesh(cut, foil, label).castShadow = true
    const inkArt = canvas(860, 400)
    const ink = new THREE.MeshBasicMaterial({ map: texture(inkArt), transparent: true, depthWrite: false })
    mesh(new THREE.PlaneGeometry(LABEL.w, LABEL.h), ink, label, 0, 0, 0.002).renderOrder = 1
    let stuck = 0 // 1 = pressed on, 0 = not there
    let printed = ''
    function letter(media) {
      const words = made(media).replace('-bit', ' bit').toUpperCase().replace('KHZ', 'kHz')
      if (words === printed) return
      printed = words
      const c = inkArt.getContext('2d')
      c.clearRect(0, 0, 860, 400)
      c.fillStyle = c.strokeStyle = '#0c0a0c'
      c.lineWidth = 7
      c.beginPath()
      c.roundRect(24, 24, 812, 352, 68)
      c.stroke()
      c.textAlign = 'center'
      const fit = (text, y, weight, size, wide) => {
        c.font = `${weight} ${size}px "Inter Tight Variable", sans-serif`
        c.font = `${weight} ${size * Math.min(1, wide / c.measureText(text).width)}px "Inter Tight Variable", sans-serif`
        c.fillText(text, 430, y)
      }
      c.letterSpacing = '-6px'
      fit('LOSSLESS', 214, 900, 160, 720)
      c.letterSpacing = '1px'
      fit(words, 306, 700, 66, 700)
      ink.map.needsUpdate = true
    }

    // --- Display and buttons.
    const lcd = canvas(640, 128)
    const lcdMap = texture(lcd)
    mesh(slab(plate(1.98, 0.36, 0.07), 0.01, 0.008), dark, deck, 0, -0.98, 0.0)
    mesh(new THREE.PlaneGeometry(1.86, 0.31), new THREE.MeshBasicMaterial({ map: lcdMap }), deck, 0, -0.98, 0.02)
    const icon = (draw) => {
      const c = canvas(128)
      const g = c.getContext('2d')
      g.fillStyle = '#1b1819'
      draw(g)
      return new THREE.MeshBasicMaterial({ map: texture(c), transparent: true, depthWrite: false })
    }
    const tri = (g, x, w) => { g.beginPath(); g.moveTo(x, 34); g.lineTo(x + w, 64); g.lineTo(x, 94); g.fill() }
    const icons = {
      play: icon((g) => tri(g, 44, 50)),
      pause: icon((g) => { g.fillRect(40, 36, 17, 56); g.fillRect(71, 36, 17, 56) }),
      next: icon((g) => { tri(g, 32, 46); g.fillRect(82, 34, 13, 60) }),
      prev: icon((g) => { g.fillRect(33, 34, 13, 60); tri(g, 96, -46) }),
    }
    const cap = new THREE.MeshStandardMaterial({ color: 0xc9c5c2, metalness: 0.6, roughness: 0.28 })
    const buttons = [[-0.62, 'prev', 0.36, previous], [0, 'play', 0.62, press], [0.62, 'next', 0.36, () => next()]].map(([x, name, w, act]) => {
      const g = new THREE.Group()
      g.position.set(x, -1.355, 0)
      const m = mesh(slab(plate(w, 0.25, 0.12), 0.05, 0.016), cap, g)
      m.castShadow = true
      const mark = mesh(new THREE.PlaneGeometry(0.2, 0.2), icons[name], g, 0, 0, 0.069)
      deck.add(g)
      m.userData.button = { g, act, name, mark, down: 0 }
      return m
    })

    const tone = makeTone()
    world.add(tone.group)
    const toward = new THREE.Vector3(0, 0, 1)
    let alertUntil = 0 // the Tone stays awake a moment after the pointer moves
    const colours = tones().map((c) => c.clone())
    function recolour(dt) {
      const targets = tones()
      colours.forEach((c, i) => c.lerp(targets[i], 1 - Math.exp(-3 * dt)))
      tone.colours(...colours)
      glow.color.copy(colours[1])
      return colours.some((c, i) => Math.abs(c.r - targets[i].r) + Math.abs(c.g - targets[i].g) + Math.abs(c.b - targets[i].b) > 0.01)
    }

    const ground = mesh(new THREE.PlaneGeometry(16, 16), new THREE.ShadowMaterial({ opacity: 0.4 }), world, 0, 0, -0.95)
    ground.receiveShadow = true

    // Where things stand: side by side when there is room, case behind the player when there is not.
    let wide = false
    let reach = [3, 3]
    const from = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() }
    const to = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() }
    function arrange(aspect) {
      wide = aspect > 1.15
      if (wide) {
        deck.position.set(1.22, 0, 0.35)
        deck.scale.setScalar(0.93)
        box.position.set(-1.28, -0.2, -0.1)
        box.scale.setScalar(1.24)
        tone.group.position.set(-1.36, 1.92, -0.1) // in the gap above the case, clear of the cover
        tone.group.scale.setScalar(0.32)
        reach = [5.7, 4.5]
      } else {
        deck.position.set(0.74, -0.82, 0.5)
        deck.scale.setScalar(0.68)
        box.position.set(-0.36, 0.86, -0.35)
        box.scale.setScalar(1.24)
        tone.group.position.set(-0.98, -1.32, 0.6)
        tone.group.scale.setScalar(0.33)
        reach = [3.6, 4.5]
      }
      camera.position.y = wide ? 0.42 : 0
      deck.rotation.set(-0.1, wide ? -0.24 : -0.16, 0)
      camera.aspect = aspect
      camera.updateProjectionMatrix()
      camera.position.z = Math.max(reach[1] / 2, reach[0] / 2 / aspect) / Math.tan((camera.fov * Math.PI) / 360) + 0.5
    }

    function printBack(t) {
      const c = backArt.getContext('2d')
      c.fillStyle = `oklch(0.24 ${tint.c * 0.35} ${tint.h})`
      c.fillRect(0, 0, 1024, 1024)
      c.fillStyle = '#f4efec'
      const write = (text, y, size, weight = 700) => {
        c.font = `${weight} ${size}px "Inter Tight Variable", sans-serif`
        let line = ''
        for (const word of (text || '').split(' ')) {
          if (line && c.measureText(`${line} ${word}`).width > 860) { c.fillText(line, 80, y); y += size * 1.08; line = word }
          else line = line ? `${line} ${word}` : word
        }
        c.fillText(line, 80, y)
        return y + size * 1.2
      }
      let y = write(t.title, 170, 92)
      y = write(t.artist, y, 50, 500)
      if (t.album && t.album !== t.title) write(t.album, y + 6, 36, 400)
      write(clock(t.duration), 940, 36, 500)
      backing.map.needsUpdate = true
    }

    let lcdText = ''
    function display(now) {
      const t = track
      const lit = `oklch(0.84 ${Math.min(0.15, tint.c)} ${tint.h})`
      const words = !t ? 'NO DISC' : !current() ? 'PRESS PLAY' : player.loading && !player.media ? 'READING DISC' : `${t.title} – ${t.artist}`.toUpperCase()
      const state = `${words}|${clock(player.time)}|${player.playing}|${lit}|${Math.floor(now / 80)}`
      if (state === lcdText) return
      lcdText = state
      const c = lcd.getContext('2d')
      c.fillStyle = '#0d0b0c'
      c.fillRect(0, 0, 640, 128)
      c.fillStyle = lit
      c.font = '650 46px "Hanken Grotesk Variable", sans-serif'
      const w = c.measureText(words).width
      if (w > 596) {
        const x = calm.matches ? 0 : ((now / 1000) * 46) % (w + 90)
        c.fillText(words, 22 - x, 54)
        c.fillText(words, 22 - x + w + 90, 54)
      } else c.fillText(words, 22, 54)
      if (t) {
        c.font = '700 40px "Hanken Grotesk Variable", sans-serif'
        c.fillText(clock(player.time), 22, 108)
        // A small meter shaped by the loudness at this moment.
        const loud = energy()
        for (let i = 0; i < 34; i++) {
          const h = 3 + loud * 34 * Math.abs(Math.sin(i * 1.7 + now / 130) * Math.cos(i * 0.6 - now / 310))
          c.globalAlpha = 0.45 + 0.55 * (h / 37)
          c.fillRect(200 + i * 12.4, 110 - h, 8, h)
        }
        c.globalAlpha = 1
      }
      lcdMap.needsUpdate = true
    }

    // --- Changing songs: lid up, disc back to its case, new artwork, new disc in, lid down.
    const loader = new THREE.TextureLoader().setCrossOrigin('anonymous')
    let shown = null
    let waiting = null // dresses the disc once it has reached the case
    let home = 1 // 1 = disc in its case, 0 = in the player
    let lid = 1
    let peek = 0 // before the first song, the disc slides halfway out of its case
    // Out of sight nothing moves. One still picture is drawn whenever the song or the size changes, so the
    // artwork is already on the graphics card when the player is shown, with everything in its place.
    let stale = false
    let unseen = untrack(() => !active) // tracked, it would build the whole scene again on every change
    async function dress(t) {
      const url = sized(t.art, 1000)
      if (shown === `${t.id}|${url}`) return
      const first = shown === null
      shown = `${t.id}|${url}`
      const mine = shown
      let map = url ? await loader.loadAsync(url).catch(() => null) : null
      if (map && missing(map.image)) map = await loader.loadAsync(smaller(url)).catch(() => null)
      if (shown !== mine || gone) return map?.dispose()
      const put = () => {
        const old = cover.map
        if (map) {
          map.colorSpace = THREE.SRGBColorSpace
          map.anisotropy = 8
          const { width: w, height: h } = map.image
          map.repeat.set(Math.min(1, h / w), 1) // square crop for video stills
          map.offset.set((1 - map.repeat.x) / 2, 0)
        }
        cover.map = print.map = map
        cover.color.set(map ? 0xffffff : 0x3a3234)
        print.color.set(map ? 0xffffff : 0x3a3234)
        cover.needsUpdate = print.needsUpdate = true
        if (old !== map) old?.dispose()
        printBack(t)
        flip += first ? 0 : 2 // the case turns once around to its new cover
        if (flip % 2) flip++
      }
      if (first || !active) { put(); home = player.media ? 0 : 1 } else waiting = put
      if (!active) {
        reflect()
        await renderer.compileAsync(scene, camera) // in the background, so the page in front does not stutter
        if (gone) return
        stale = true
      }
      wake()
    }

    // --- Pointer
    let gone = false, frame, last = 0
    let speed = 0, yaw = 0, pitch = 0, vYaw = 0, turnedAt = -1e9, flip = 0, turn = 0
    let leanX = 0, leanY = 0, wantX = 0, wantY = 0, drag = null
    const ray = new THREE.Raycaster()
    const at = new THREE.Vector2()
    const hit = (e) => {
      const r = screen.getBoundingClientRect()
      at.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2)
      ray.setFromCamera(at, camera)
      return ray.intersectObjects([tone.drop, ...buttons, face, body, jewel], false)[0]?.object
    }
    const angle = (e) => {
      const p = disc.getWorldPosition(new THREE.Vector3()).project(camera)
      const r = screen.getBoundingClientRect()
      return Math.atan2(e.clientY - r.top - ((1 - p.y) / 2) * r.height, e.clientX - r.left - ((p.x + 1) / 2) * r.width)
    }
    function down(e) {
      if (!e.isPrimary || drag) return
      // On Home a finger scrolls the page wherever it is not on an object, and always at the screen's sides.
      const side = onplay && e.pointerType !== 'mouse' && Math.min(e.clientX, innerWidth - e.clientX) < 44
      const what = side ? null : hit(e) ?? (touch && !onplay ? body : null)
      if (!what) return
      vYaw = 0
      e.preventDefault()
      host.setPointerCapture(e.pointerId)
      if (what === tone.drop) { alertUntil = performance.now() + 5000; tone.poke(ray.intersectObject(tone.drop)[0].point) }
      const button = what.userData.button
      if (button) button.held = true
      drag = { pointer:e.pointerId, last:e.timeStamp, what, button, x: e.clientX, y: e.clientY, far: 0, t: performance.now(), disc: what === face && player.media && home < 0.05, a: angle(e), to: audio.currentTime }
      wake()
    }
    function move(e) {
      if (drag) {
        if (e.pointerId !== drag.pointer) return
        const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y]
        drag.far += Math.hypot(dx, dy)
        drag.x = e.clientX
        drag.y = e.clientY
        if (drag.disc) {
          const a = angle(e)
          const d = Math.atan2(Math.sin(a - drag.a), Math.cos(a - drag.a))
          drag.a = a
          spin.rotation.z -= d
          drag.to = Math.min(player.duration, Math.max(0, drag.to + (d / (Math.PI * 2)) * 12)) // one turn is 12 seconds
          hold(drag.to)
        } else if (!drag.button) {
          const gain = touch ? 0.013 : 0.009
          yaw = Math.min(1.1, Math.max(-1.1, yaw + dx * gain))
          pitch = Math.min(0.7, Math.max(-0.7, pitch + dy * gain * 0.8))
          const velocity = dx * gain * 1000 / Math.max(6, e.timeStamp - drag.last)
          vYaw += (Math.max(-3, Math.min(3, velocity)) - vYaw) * 0.35
          drag.last = e.timeStamp
          turnedAt = performance.now()
        }
      } else if (e.pointerType === 'mouse') {
        const what = hit(e)
        host.style.cursor = what?.userData.button || what === jewel || what === tone.drop ? 'pointer' : what ? 'grab' : ''
      }
      wake()
    }
    function up(e) {
      if (!drag || drag.pointer !== e.pointerId) return
      if (e.timeStamp - drag.last > 80) vYaw = 0
      const { what, button, far, t } = drag
      const tap = far < 6 && performance.now() - t < 600
      if (button) {
        button.held = false
        if (tap && e.type === 'pointerup' && track && hit(e) === what) button.act()
      } else if (drag.disc && far > 4) seek(drag.to)
      else if (drag.disc) release()
      else if (tap && what === jewel && track) flip++
      drag = null
      wake()
    }
    // The player leans toward the pointer wherever it is in the window.
    // The Tone's spikes reach for it too, and for a finger on a phone.
    const lean = (e) => {
      if (!active || !camera.position.z) return
      const r = screen.getBoundingClientRect()
      const p = tone.group.getWorldPosition(new THREE.Vector3()).project(camera)
      const [dx, dy] = [e.clientX - r.left - ((p.x + 1) / 2) * r.width, e.clientY - r.top - ((1 - p.y) / 2) * r.height]
      toward.set(dx, -dy, 90)
      const near = e.pointerType === 'mouse' ? 45 : 90 // a finger is wider and hides what it touches
      if (dx * dx + dy * dy < near * near) alertUntil = performance.now() + 160
      wake()
      if (e.pointerType !== 'mouse') return
      wantX = Math.max(-1.6, Math.min(1.6, ((e.clientX - r.left - r.width / 2) / innerWidth) * 2.4))
      wantY = Math.max(-1.6, Math.min(1.6, ((e.clientY - host.getBoundingClientRect().top - host.clientHeight / 2) / innerHeight) * 2.4))
      wake()
    }
    const leave = () => { wantX = wantY = 0; wake() }

    // --- Every frame
    const near = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt))
    const ease = (x) => x * x * (3 - 2 * x)
    const step = (a, b, by) => (a < b ? Math.min(b, a + by) : Math.max(b, a - by))
    // Compares the time between frames before and after a step down. When a step does not help, the delay comes
    // from elsewhere (Low Power Mode allows 30 frames a second), so the sharpness is given back for good.
    let count = 0, total = 0, before = touch ? 0 : -1
    function pace(gap) {
      if (before < 0 || gap > 100 || ++count <= 0) return
      total += gap
      if (count < 50) return
      const each = total / count
      count = total = 0
      if (before && each > before - 1) { before = -1; renderer.setPixelRatio((ratio += 0.5)) }
      else if (each > 19 && ratio > 1.5) { before = each; renderer.setPixelRatio((ratio -= 0.5)) }
      else before = 0
    }
    function draw(now) {
      frame = null
      if (!stale && (!active || nav.moving)) return
      stale = false
      reflect()
      const gap = now - last
      const dt = Math.min(0.033, gap / 1000 || 0.016)
      last = now
      const still = calm.matches
      const jump = still || unseen
      unseen = !active
      if (jump) count = -60 // a page that is still arriving does not count
      pace(gap)
      const have = !!shown && !!track
      const searching = player.loading && !player.media

      const wantHome = !have || waiting || !current() ? 1 : 0
      const canMove = lid > 0.8 || jump
      if (home !== wantHome && canMove) home = jump ? wantHome : step(home, wantHome, dt / 0.62)
      if (home === 1 && waiting) { waiting(); waiting = null }
      const wantLid = home > 0.02 || wantHome === 1 || searching ? 1 : 0
      lid = jump ? wantLid : near(lid, wantLid, wantLid ? 9 : 6.5, dt)
      hinge.rotation.x = -ease(Math.min(1, lid)) * 1.75

      const turning = player.playing && !player.loading && home === 0 && !drag?.disc && !still
      speed = near(speed, turning ? 1 : 0, turning ? 1.6 : 2.4, dt)
      spin.rotation.z -= speed * dt * 7.5
      const loud = still ? 0 : energy()
      rainbow.opacity = near(rainbow.opacity, 0.3 + loud * 0.4, 12, dt)
      glow.intensity = near(glow.intensity, 4 + loud * 12, 12, dt)

      for (const m of buttons) {
        const b = m.userData.button
        b.down = near(b.down, b.held ? 1 : 0, 26, dt)
        b.g.position.z = -b.down * 0.045
        if (b.name === 'play') b.mark.material = player.playing ? icons.pause : icons.play
      }

      if (!drag && now - turnedAt > 1400) { yaw = near(yaw, 0, 4, dt); pitch = near(pitch, 0, 4, dt) }
      else if (!drag) { yaw = Math.min(1.1, Math.max(-1.1, yaw + vYaw * dt)); vYaw *= Math.exp(-6 * dt) }
      leanX = near(leanX, still || drag ? leanX : wantX, 4.5, dt)
      leanY = near(leanY, still || drag ? leanY : wantY, 4.5, dt)
      world.rotation.set(pitch + leanY * 0.08, yaw + leanX * 0.16, 0)
      turn = jump ? flip : near(turn, flip, 5, dt)
      box.rotation.set(0, (wide ? 0.3 : 0.2) + turn * Math.PI, wide ? 0 : 0.05)

      // The disc travels between the case and the well on an arc toward the viewer.
      deck.updateMatrix()
      box.updateMatrix()
      from.p.set(0, WELL.y, -0.1).applyMatrix4(deck.matrix)
      to.p.copy(box.position).add(new THREE.Vector3(0.1, 0, -0.1))
      from.q.setFromEuler(deck.rotation)
      to.q.setFromEuler(new THREE.Euler(0, wide ? 0.3 : 0.2, 0))
      peek = jump ? +!current() : near(peek, current() ? 0 : 1, 3, dt)
      to.p.x += peek * (wide ? 0.95 : 0.8)
      const k = ease(home)
      disc.position.lerpVectors(from.p, to.p, k)
      disc.position.z += Math.sin(k * Math.PI) * 1.25
      disc.quaternion.slerpQuaternions(from.q, to.q, k)
      disc.scale.setScalar(deck.scale.x)
      disc.visible = (home < 0.995 || peek > 0.05) && have

      // Pressed on once the copy is known and the new cover has come round.
      const wantStuck = player.media?.lossless && !waiting && Math.abs(turn - flip) < 0.2 ? 1 : 0
      if (wantStuck) letter(player.media)
      stuck = jump ? wantStuck : step(stuck, wantStuck, dt / (wantStuck ? 0.34 : 0.2))
      label.visible = stuck > 0
      label.scale.setScalar(1 + (1 - ease(stuck)) * (wantStuck ? 0.55 : 0.08))
      foil.map.offset.x = world.rotation.y * 0.9 + world.rotation.x * 0.7
      foil.opacity = ink.opacity = Math.min(1, stuck * 1.6)

      const awake = tone.update(now, dt, { loud: touch ? loud * 1.25 : loud, still, // on a small screen the same beat has to reach further
        searching, playing: player.playing && !player.loading, alert: now < alertUntil || drag?.what === tone.drop, toward })
      const changing = recolour(dt)
      display(now)
      take()

      const settled = !awake && !changing && (current() ? peek < 0.01 : peek > 0.99) && !drag && !waiting && speed < 0.002 && home === wantHome && Math.abs(lid - wantLid) < 0.002 && stuck === wantStuck && Math.abs(turn - flip) < 0.001 &&
        Math.abs(leanX - wantX) + Math.abs(leanY - wantY) < 0.004 && Math.abs(yaw) + Math.abs(pitch) < 0.002 && buttons.every((b) => b.userData.button.down < 0.01) && !searching
      if (!settled) wake()
    }
    function wake() {
      if ((stale || (active && !nav.moving)) && !frame && !gone && !document.hidden) frame = requestAnimationFrame(draw)
    }
    let lastWidth = 0, lastHeight = 0
    const size = new ResizeObserver(() => {
      const { width, height } = host.getBoundingClientRect()
      if (!width || !height) return
      if (width === lastWidth && height === lastHeight) { wake(); return }
      lastWidth = width
      lastHeight = height
      // Extend the frustum above the existing composition for the raised lid.
      const extra = Math.ceil(height * .32)
      wideness = Math.round(width)
      tallness = Math.round(height) + extra
      if (pen) {
        Object.assign(screen, { width: Math.floor(wideness * ratio), height: Math.floor(tallness * ratio) })
        Object.assign(screen.style, { width: wideness + 'px', height: tallness + 'px' })
      } else renderer.setSize(width, height + extra)
      screen.style.top = -extra + 'px'
      arrange(width / height)
      camera.setViewOffset(width, height, 0, -extra, width, height + extra)
      stale = true
      wake()
    })
    size.observe(host)
    const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up }
    for (const [n, f] of Object.entries(events)) host.addEventListener(n, f)
    // Or the page would scroll with it. iOS holds back every scroll that begins on such an element until the page has
    // answered, so on Home it leaves the screen's sides free.
    host.firstElementChild.addEventListener('touchstart', (e) => { if (drag) e.preventDefault() }, { passive: false })
    addEventListener('pointermove', lean)
    document.documentElement.addEventListener('pointerleave', leave)
    document.addEventListener('visibilitychange', wake)

    $effect(() => { if (track) dress({ ...track }); wake() })
    // Liking a song turns the Tone into a heart.
    let liked = null
    $effect(() => {
      const now = track && `${track.id}|${isLiked(track)}`
      if (liked && now === `${track.id}|true` && liked === `${track.id}|false`) { tone.love(); wake() }
      liked = now
    })
    addEventListener('worn', wake)
    $effect(() => { player.playing, player.loading, player.media, player.time; wake() })
    // On its way into view it is drawn once, and starts to move when the page has come to rest.
    $effect(() => { if (active) { stale = true; wake() } else unseen = true })
    $effect(() => { if (!nav.moving) wake() })

    return () => {
      gone = true
      cancelAnimationFrame(frame)
      size.disconnect()
      removeEventListener('worn', wake)
      removeEventListener('pointermove', lean)
      document.documentElement.removeEventListener('pointerleave', leave)
      document.removeEventListener('visibilitychange', wake)
      scene.traverse((o) => { o.geometry?.dispose(); [o.material].flat().forEach((m) => { m?.map?.dispose(); m?.dispose() }) })
      Object.values(icons).forEach((m) => { m.map.dispose(); m.dispose() })
      scene.environment?.dispose()
      room.dispose()
      tone.dispose()
      pmrem.dispose()
      screen.remove()
      if (!touch && --players) return
      renderer.dispose()
      renderer.forceContextLoss() // or its memory stays until somebody tidies up
      if (!touch) shared = null
    }
  }
</script>

{#if failed}
  <Art {track} size="100%" />
{:else}
  <div class={['deck', { scrolls: onplay }]} {@attach build} role="img" aria-label={track ? `CD player with ${track.title} by ${track.artist}` : 'CD player, no disc'}><i></i></div>
{/if}

<style>
  .deck { position: relative; width: 100%; height: 100%; touch-action: none; }
  .scrolls { touch-action: pan-y; }
  .deck i { position: absolute; inset: 0; }
  .scrolls i { inset: 0 44px; }
  .deck :global(canvas) { position: absolute; left: 0; display: block; pointer-events: none; mask: linear-gradient(90deg, transparent, #000 2% 95%, transparent), linear-gradient(#000 93%, transparent); mask-composite: intersect; }
</style>
