// What runs behind the words in motion: an endless flight along threads of light. They wear the colours of the light
// sweeps, come out of the depth plaited into each other, and lie on an outline that is never done changing: round, then
// pinched into an ∞, where they cross, then round again. Light runs down every thread at a pace of its own, and harder
// on the beat. Only the threads are drawn, so the picture behind stays, and the middle is kept quiet for the words.
import { calm } from './motion.js'
import { energy, player } from './player.svelte.js'

const MANY = 56, PARTS = 120
const VERT = `#version 300 es
precision highp float;
uniform vec2 res, mid; uniform float fly, t, swell, px; uniform vec3 hue[3];
out vec3 tint; out float side;
const float TAU = 6.28318;
float some(float n) { return fract(sin(n * 91.345) * 47453.5453); }
vec2 way(float s) { return vec2(sin(s * 0.23) * 0.85 + sin(s * 0.11 + 1.0) * 0.7, cos(s * 0.19) * 0.5); }
vec2 at(float id, float z) {
  float s = z + fly, round_ = smoothstep(0.2, 0.8, 0.5 + 0.5 * sin(s * 0.3));
  float a = TAU * (floor(id * 0.5) * 2.0 + 0.5) / float(${MANY}) + (mod(id, 2.0) < 0.5 ? 1.0 : -1.0) * s * 0.16;
  vec2 p = mix(vec2(1.5 * cos(a), 1.25 * sin(a) * cos(a)), vec2(1.12 * cos(a), 0.92 * sin(a)), round_);
  p *= (0.93 + 0.14 * some(id)) * (1.0 + 0.05 * sin(a * 3.0 + s * 0.7)) * (1.0 + swell * 0.05);
  float r = 0.45 * sin(s * 0.13) + t * 0.03;
  p = mat2(cos(r), sin(r), -sin(r), cos(r)) * p;
  return (p + (way(s) - way(fly)) * smoothstep(0.0, 6.0, z)) / z;
}
void main() {
  float id = float(gl_InstanceID), u = float(gl_VertexID / 2) / float(${PARTS}), z = 0.3 + pow(u, 2.1) * 17.0;
  side = gl_VertexID % 2 == 0 ? -1.0 : 1.0;
  vec2 k = vec2(res.y / res.x, 1.0) * 1.5, here = at(id, z), next = at(id, z * 1.02 + 0.01);
  vec2 run = (next - here) * res.y, across = normalize(vec2(-run.y, run.x) + 1e-6);
  float wide = (1.5 + 2.6 / z) * px * (0.7 + 0.6 * some(id + 7.0));
  gl_Position = vec4(mid + here * k + across * side * wide * 2.6 / res * 2.0, 0.0, 1.0);
  // Light runs down the thread: a bright head, and a tail that fades behind it.
  float on = fract((z + fly + t * (1.4 + 2.2 * some(id + 3.0))) * (0.07 + 0.06 * some(id + 5.0)) + some(id));
  float light = 0.11 + (0.8 + swell * 0.9) * pow(1.0 - on, 5.0) * smoothstep(0.0, 0.02, on);
  light *= exp(-z * 0.13) * smoothstep(17.0, 9.0, z) * smoothstep(0.3, 0.9, z);
  float c = fract(id / float(${MANY}) + (z + fly) * 0.015) * 3.0;
  vec3 color = mix(hue[int(c) % 3], hue[(int(c) + 1) % 3], smoothstep(0.2, 0.8, fract(c)));
  tint = mix(color, vec3(1.0), 0.35 * pow(1.0 - on, 18.0)) * light;
}`
const FRAG = `#version 300 es
precision highp float;
uniform vec2 res, mid, room;
in vec3 tint; in float side; out vec4 o;
void main() {
  float glow = exp(-side * side * 26.0) + 0.3 * exp(-side * side * 5.0) * (1.0 - side * side);
  vec2 from = (gl_FragCoord.xy / res * 2.0 - 1.0 - mid) / room;
  vec3 c = tint * glow * mix(0.24, 1.0, smoothstep(0.5, 1.25, length(from)));
  o = vec4(c, max(c.r, max(c.g, c.b)));
}`

/** Draws on `canvas` while `shown()`. `zone()` is where the words stand, { x, y, w, h }; the flight goes to its middle. */
export function threads(canvas, shown, zone) {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' })
  if (!gl) return { wake() {}, stop() {} }
  const program = gl.createProgram()
  for (const [type, text] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type)
    gl.shaderSource(s, text)
    gl.compileShader(s)
    gl.attachShader(program, s)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) console.error('The words have no light:', ...gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)))
  gl.useProgram(program)
  gl.bindVertexArray(gl.createVertexArray())
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE)
  const u = Object.fromEntries(['res', 'mid', 'room', 'fly', 't', 'swell', 'px', 'hue'].map((n) => [n, gl.getUniformLocation(program, n)]))

  // The colours change with the song, and come over slowly.
  const marks = ['--g1', '--g2', '--g3'].map((name) => { const i = document.createElement('i'); i.hidden = true; i.style.color = `var(${name})`; canvas.after(i); return i })
  const dot = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  const read = () => marks.flatMap((i) => { dot.fillStyle = getComputedStyle(i).color; dot.fillRect(0, 0, 1, 1); return [...dot.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((v) => (v / 255) ** 1.25) })
  let hue = read(), want = hue, looked = 0
  let frame, last = 0, t = Math.random() * 60, fly = Math.random() * 300, swell = 0, pace = 0, gone = false
  function draw(ms) {
    frame = null
    if (gone) return
    const dt = Math.min(0.1, (ms - last) / 1000), hit = calm.matches ? 0 : energy(), going = player.playing && !player.loading && !calm.matches
    last = ms
    if (ms - looked > 500) { looked = ms; want = read() }
    hue = hue.map((v, i) => v + (want[i] - v) * (1 - Math.exp(-3 * dt)))
    swell += (hit - swell) * (1 - Math.exp(-(hit > swell ? 14 : 3.2) * dt))
    pace += ((going ? 1 : 0) - pace) * (1 - Math.exp(-2.6 * dt)) // it comes to rest with the song
    t += dt * pace
    fly += dt * pace * (0.9 + swell * 1.5)
    const [w, h] = [canvas.width, canvas.height], W = canvas.clientWidth || 1, H = canvas.clientHeight || 1, z = zone() ?? { x: 0, y: 0, w: W, h: H }
    gl.viewport(0, 0, w, h)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniform2f(u.res, w, h)
    gl.uniform2f(u.mid, ((z.x + z.w / 2) / W) * 2 - 1, 1 - ((z.y + z.h / 2) / H) * 2)
    gl.uniform2f(u.room, z.w / W, z.h / H)
    gl.uniform1f(u.fly, fly); gl.uniform1f(u.t, t); gl.uniform1f(u.swell, swell); gl.uniform1f(u.px, w / W)
    gl.uniform3fv(u.hue, hue)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (PARTS + 1) * 2, MANY)
    if (going || pace > 0.01) wake()
  }
  // While nobody sees it, its picture gives its memory back.
  let rest
  const wake = () => {
    clearTimeout(rest)
    if (gone) return
    if (!shown()) return void (rest = setTimeout(() => ([canvas.width, canvas.height] = [1, 1]), 900))
    if (canvas.width < 2) fit()
    if (!frame && !document.hidden) frame = requestAnimationFrame(draw)
  }
  const fit = () => {
    const k = Math.min(devicePixelRatio, 1.5, 1600 / (canvas.clientWidth || 1))
    canvas.width = Math.round(canvas.clientWidth * k) || 1
    canvas.height = Math.round(canvas.clientHeight * k) || 1
  }
  const size = new ResizeObserver(() => { fit(); wake() })
  size.observe(canvas)
  document.addEventListener('visibilitychange', wake)
  return {
    wake,
    stop() {
      gone = true
      clearTimeout(rest)
      cancelAnimationFrame(frame)
      size.disconnect()
      document.removeEventListener('visibilitychange', wake)
      marks.forEach((i) => i.remove())
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
