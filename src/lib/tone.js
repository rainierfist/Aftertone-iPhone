// The Tone: a drop of black liquid metal that floats by the CD player. Music pulls it into
// spikes, they reach for the pointer wherever it is in the window, a search sends a wave around it, silence lets it settle into a pearl, and liking a song
// turns it into a heart for a moment.
import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { paints } from './color.js'

const SPIKES = 40

const SHAPE = `
uniform float uTime, uLoud, uAwake, uSearch, uHeart, uPoke;
uniform vec3 uHit;
uniform vec4 uSpikes[${SPIKES}];
attribute float aHeart;
float wobble(vec3 d) {
  return sin(d.x * 2.6 + uTime * 0.9) * sin(d.y * 2.2 - uTime * 0.7) * sin(d.z * 2.9 + uTime * 0.6);
}
float radius(vec3 d) {
  float r = 1.0 + wobble(d) * (0.05 + 0.06 * uAwake);
  float pull = 0.0;
  for (int i = 0; i < ${SPIKES}; i++) {
    float near = max(dot(d, uSpikes[i].xyz), 0.0);
    float tip = pow(near, 90.0) * 0.72 + pow(near, 26.0) * 0.28;
    pull += tip * uSpikes[i].w;
  }
  float ring = exp(-pow((dot(d, normalize(vec3(sin(uTime * 3.4), cos(uTime * 2.3), cos(uTime * 3.4)))) - 0.25) * 5.0, 2.0));
  r += pull + ring * 0.2 * uSearch;
  r -= exp(-(1.0 - dot(d, uHit)) * 9.0) * 0.34 * uPoke;
  return r;
}`

const VERTEX = `${SHAPE}
varying vec3 vNormal, vView;
varying float vTall;
vec3 place(vec3 d, float heart) { return d * mix(radius(d), heart, uHeart); }
void main() {
  vec3 d = normalize(position);
  vec3 side = normalize(cross(d, abs(d.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 up = cross(side, d);
  float e = 0.012;
  vec3 p = place(d, aHeart);
  vec3 a = place(normalize(d + side * e), aHeart) - p;
  vec3 b = place(normalize(d + up * e), aHeart) - p;
  vec3 liquid = normalize(cross(b, a));
  liquid *= sign(dot(liquid, d));
  vec3 n = normalize(mix(liquid, normal, uHeart));
  vNormal = normalize(normalMatrix * n);
  vec4 v = modelViewMatrix * vec4(p, 1.0);
  vView = -v.xyz;
  vTall = clamp(length(p) - 1.0, 0.0, 1.0);
  gl_Position = projectionMatrix * v;
}`

const FRAGMENT = `
uniform float uTime, uLoud, uAwake, uHeart;
uniform vec3 uA, uB, uC;
varying vec3 vNormal, vView;
varying float vTall;
void main() {
  vec3 n = normalize(vNormal), v = normalize(vView);
  float facing = clamp(dot(n, v), 0.0, 1.0);
  float rim = pow(1.0 - facing, 2.3);
  vec3 r = reflect(-v, n);
  // A studio of soft lights, reflected in black chrome.
  float top = smoothstep(0.52, 0.86, r.y) * smoothstep(1.3, 0.0, abs(r.x + 0.25));
  float strip = smoothstep(0.10, 0.0, abs(r.x - 0.62)) * smoothstep(-0.65, 0.1, r.y);
  float left = smoothstep(0.16, 0.0, abs(r.x + 0.74)) * smoothstep(0.75, -0.1, r.y);
  float floorGlow = smoothstep(-0.2, -0.95, r.y);
  // Thin-film colour slides across the surface with the angle.
  float film = 0.5 + 0.5 * sin(facing * 7.0 + r.y * 2.4 + r.x * 1.7 - uTime * 0.55);
  vec3 tone = mix(mix(uA, uB, smoothstep(0.0, 0.55, film)), uC, smoothstep(0.55, 1.0, film));
  vec3 c = vec3(0.010, 0.008, 0.012);
  c += tone * rim * (1.15 + uLoud * 0.9);
  c += tone * (0.10 + 0.16 * uAwake) * pow(film, 3.0);
  c += vec3(1.0, 0.97, 0.94) * top * 0.85 + mix(vec3(1.0), uC, 0.45) * strip * 0.9 + uA * left * 0.8;
  c += uB * floorGlow * (0.28 + uLoud * 0.5);
  c += tone * vTall * 0.5;
  c = mix(c, uB * (0.30 + 0.5 * facing) + tone * rim + vec3(1.0) * (top * 0.8 + strip * 0.6), uHeart * 0.75);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`

// The colours it should drift to for the current song.
const goal = [0, 1, 2].map(() => new THREE.Color())
export function tones() {
  paints().forEach((c, i) => goal[i].setRGB(...c, THREE.SRGBColorSpace))
  return goal
}

// Three gives every triangle corners of its own. Shared, they are a sixth as many, and each one is costly to place.
function ball(detail) {
  const geometry = new THREE.IcosahedronGeometry(1, detail)
  geometry.deleteAttribute('uv')
  return mergeVertices(geometry)
}

// The drop's body and, for every point of it, how far out the heart's surface lies. Slow to work out, so both
// CD players share one.
let shared
function body() {
  if (shared) return shared
  const geometry = ball(48)
  const at = geometry.attributes.position
  const heart = new Float32Array(at.count)
  const d = new THREE.Vector3()
  for (let i = 0; i < at.count; i++) {
    d.fromBufferAttribute(at, i).normalize()
    let [low, high] = [0, 2]
    for (let k = 0; k < 18; k++) {
      const m = (low + high) / 2
      const [x, y, z] = [d.x * m, d.y * m + 0.12, d.z * m]
      const inside = (x * x + 2.25 * z * z + y * y - 1) ** 3 - x * x * y ** 3 - 0.1125 * z * z * y ** 3 < 0
      if (inside) low = m
      else high = m
    }
    heart[i] = low
  }
  geometry.setAttribute('aHeart', new THREE.BufferAttribute(heart, 1))
  return (shared = geometry)
}

export function makeTone() {
  const group = new THREE.Group()
  const uniforms = {
    uTime: { value: 0 }, uLoud: { value: 0 }, uAwake: { value: 0 }, uSearch: { value: 0 }, uHeart: { value: 0 }, uPoke: { value: 0 },
    uHit: { value: new THREE.Vector3(0, 0, 1) },
    uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() },
    // Evenly spread over the drop; w is how far each one is pulled out right now.
    uSpikes: { value: Array.from({ length: SPIKES }, (_, i) => {
      const y = 1 - (2 * (i + 0.5)) / SPIKES
      const a = i * 2.39996
      const s = Math.sqrt(1 - y * y)
      return new THREE.Vector4(Math.cos(a) * s, y, Math.sin(a) * s, 0)
    }) },
  }
  const geometry = body()
  const material = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms })
  const drop = new THREE.Mesh(geometry, material)
  drop.castShadow = true
  drop.frustumCulled = false
  group.add(drop)

  // Beads that break away on loud moments and fall back in.
  const small = ball(10)
  small.setAttribute('aHeart', new THREE.BufferAttribute(new Float32Array(small.attributes.position.count).fill(1), 1))
  const calmUniforms = { ...uniforms, uSpikes: { value: uniforms.uSpikes.value.map((s) => new THREE.Vector4(s.x, s.y, s.z, 0)) }, uHeart: { value: 0 }, uSearch: { value: 0 }, uPoke: { value: 0 } }
  const beadMaterial = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: calmUniforms })
  const beads = [0, 1, 2, 3, 4].map((i) => {
    const m = new THREE.Mesh(small, beadMaterial)
    m.userData = { a: i * 1.35, tilt: 0.5 + i * 0.7, out: 0, size: 0.085 + (i % 3) * 0.035 }
    group.add(m)
    return m
  })

  const near = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt))
  const base = uniforms.uSpikes.value.map((s) => new THREE.Vector3(s.x, s.y, s.z))
  const aim = new THREE.Vector3(0, 0, 1), dir = new THREE.Vector3(), turn = new THREE.Quaternion()
  let heartUntil = 0, spin = 0, poke = 0, swing = 0, reach = 0
  return {
    group,
    drop,
    colours(a, b, c) { uniforms.uA.value.copy(a); uniforms.uB.value.copy(b); uniforms.uC.value.copy(c) },
    love: () => (heartUntil = performance.now() + 1500),
    /** Presses a dent where it was touched; it wobbles back. */
    poke(point) {
      uniforms.uHit.value.copy(drop.worldToLocal(point.clone())).normalize()
      poke = 1
      swing = 0
    },
    /** `toward` points from the drop to the pointer, in world space. Returns whether anything still moves. */
    update(now, dt, { loud, playing, searching, alert, toward, still }) {
      const u = uniforms
      const awake = playing || searching || alert ? 1 : 0
      u.uAwake.value = near(u.uAwake.value, awake, awake ? 4 : 1.4, dt)
      u.uLoud.value = near(u.uLoud.value, still ? 0 : loud, loud > u.uLoud.value ? 48 : 12, dt)
      u.uSearch.value = near(u.uSearch.value, searching && !still ? 1 : 0, 5, dt)
      u.uHeart.value = near(u.uHeart.value, now < heartUntil ? 1 : 0, 9, dt)
      if (!still) u.uTime.value += dt * (0.25 + u.uAwake.value * 0.9 + u.uLoud.value * 1.6)
      swing += dt * 15
      poke *= Math.exp(-3.2 * dt)
      u.uPoke.value = poke * Math.cos(swing)

      const l = u.uLoud.value
      reach = near(reach, alert && !still ? 1 : 0, alert ? 7 : 2, dt)
      dir.copy(toward).applyQuaternion(drop.getWorldQuaternion(turn).invert()).normalize()
      aim.lerp(dir, 1 - Math.exp(-17 * dt)).normalize()
      u.uSpikes.value.forEach((s, i) => {
        const axis = base[i]
        const phase = u.uTime.value * 2.3 + axis.x * 4 - axis.y * 3 + axis.z * 2
        const crest = Math.pow(0.5 + 0.5 * Math.sin(phase), 2)
        const height = 0.25 + 0.75 * Math.abs(Math.sin(i * 2.39996))
        const flow = (0.035 + 0.22 * crest) * height
        const accent = l * (0.18 + 1.95 * height * (0.36 + 0.64 * crest))
        const beat = playing && !still ? flow + accent : 0
        // Spikes on the pointer's side bend toward it and stretch; the beat still drives them all.
        const facing = Math.max(0, axis.dot(aim)) ** 2 * reach
        const bend = playing && !still ? Math.sin(phase - 0.6) * (0.09 + 0.08 * crest) : 0
        dir.set(axis.x - axis.z * bend, axis.y, axis.z + axis.x * bend).addScaledVector(aim, facing * 0.38).normalize()
        s.x = dir.x; s.y = dir.y; s.z = dir.z
        const to = beat * (1 + facing * 0.5) + facing * (0.74 + 0.14 * Math.sin(now / 170 + i * 1.9))
        s.w = near(s.w, to, to > s.w ? 42 : 16, dt)
      })

      const heart = u.uHeart.value
      spin += dt * (0.18 + l * 0.9) * (still ? 0 : 0.2 + u.uAwake.value) * (1 - heart)
      if (heart > 0.02) spin = near(spin, Math.round(spin / (Math.PI * 2)) * Math.PI * 2, 7, dt)
      drop.rotation.set(0, spin, 0)
      const beat = 1 + heart * 0.12 * Math.abs(Math.sin(now / 130))
      drop.scale.setScalar((0.86 + u.uAwake.value * 0.08 + l * 0.18) * beat)
      drop.position.y = still ? 0 : Math.sin(now / 1100) * 0.05 * u.uAwake.value

      for (const b of beads) {
        const o = b.userData
        o.out = near(o.out, playing && !still && !heart ? Math.min(1, 0.12 + l * 1.3) : 0, 9, dt)
        o.a += dt * (0.7 + l * 1.8)
        const r = 0.5 + o.out * 0.95
        b.position.set(Math.cos(o.a) * r, Math.sin(o.a * 0.8 + o.tilt * 3) * r * Math.sin(o.tilt) * 0.8, Math.sin(o.a) * r * 0.8)
        b.scale.setScalar(o.size * Math.min(1, o.out * 1.8) + 0.001)
      }
      return u.uAwake.value > 0.02 || heart > 0.01 || poke > 0.01 || l > 0.01 || reach > 0.01
    },
    dispose() { geometry.dispose(); small.dispose(); material.dispose(); beadMaterial.dispose() },
  }
}
