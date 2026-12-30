// The equalizer's ring: liquid glass around the disc, its rim pulled out where a band is louder and in where it is
// quieter, lit from within by the music. The lowest tone stands at the foot, the highest at the crown, and both sides
// are the same. Everything is measured in halves of the drawing, so the rim at rest is a circle of radius REST.
export const REST = 0.63
export const REACH = 0.2 / 12 // how far one dB pulls
export const HUB = 0.385 // the disc's radius
const STEPS = 64

const mirrored = (v, i) => v[i < 0 ? -1 - i : i > 9 ? 19 - i : i]
/** The smooth line through ten values, at `x` from 0 (lowest) to 1 (highest). */
export function curve(v, x) {
  const p = x * 10 - 0.5
  const i = Math.floor(p)
  const t = p - i
  const [a, b, c, d] = [mirrored(v, i - 1), mirrored(v, i), mirrored(v, i + 1), mirrored(v, i + 2)]
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
}
/** Where band `i` stands on the right side: the angle from the foot. */
export const angle = (i) => ((i + 0.5) / 10) * Math.PI
/** A small outline of a shape, for a drawing 100 wide. */
export function outline(bands) {
  const points = Array.from({ length: 72 }, (_, k) => {
    const a = (k / 72) * 2 * Math.PI
    const r = 32 + curve(bands, (a > Math.PI ? 2 * Math.PI - a : a) / Math.PI) * 1.9
    return `${(50 + Math.sin(a) * r).toFixed(1)} ${(50 + Math.cos(a) * r).toFixed(1)}`
  })
  return `M${points.join('L')}Z`
}

const FRAG = `#version 300 es
precision highp float;
uniform vec2 line[${STEPS + 2}]; // the rim's radius and the light within, from the foot to the crown
uniform vec2 res;
uniform vec3 one, two, three;
uniform float t, awake, beat, sweep;
uniform vec2 held; // the band being pulled and how firmly
out vec4 ink;
const float PI = 3.14159265;
float env(vec3 r) { // a dark studio with a window, a strip light and a low lamp
  float window = smoothstep(0.66, 0.97, dot(r, normalize(vec3(-0.5, 0.75, 0.42))));
  float strip = smoothstep(0.10, 0.0, abs(r.y * 0.9 - r.x * 0.35 + 0.34)) * smoothstep(-0.2, 0.5, r.x);
  float low = smoothstep(0.8, 1.0, dot(r, normalize(vec3(0.45, -0.8, 0.3))));
  return window * 0.8 + strip * 0.7 + low * 0.5;
}
void main() {
  vec2 p = (gl_FragCoord.xy * 2.0 - res) / min(res.x, res.y);
  float px = 2.0 / min(res.x, res.y);
  float rho = max(length(p), 1e-3);
  float a = atan(abs(p.x), -p.y);
  float x = a / PI * ${STEPS - 1}.0;
  int i = int(floor(x + 0.5));
  float f = x - float(i);
  vec2 l = line[i], m = line[i + 1], n = line[min(i + 2, ${STEPS + 1})];
  vec2 v = 0.5 * (0.5 - f) * (0.5 - f) * l + (0.75 - f * f) * m + 0.5 * (0.5 + f) * (0.5 + f) * n;
  float slope = (-(0.5 - f) * l.x - 2.0 * f * m.x + (0.5 + f) * n.x) * ${STEPS - 1}.0 / PI;
  float turn = atan(p.y, p.x);
  float R = v.x + awake * 0.005 * (sin(turn * 3.0 + t * 1.1) + sin(turn * 5.0 - t * 0.83)) + beat * 0.014;
  float lean = slope / rho;
  float d = (rho - R) / sqrt(1.0 + lean * lean);
  vec2 er = p / rho, ea = sign(p.x + 1e-6) * vec2(-er.y, er.x);
  vec2 outward = normalize(er - lean * ea);

  // A rounded lip outside, a softer one around the disc, flat between them.
  float inside = smoothstep(px, -px, d) * smoothstep(${HUB} - px, ${HUB} + px, rho);
  float lip = clamp(1.0 + d / 0.105, 0.0, 1.0), hub = clamp(1.0 - (rho - ${HUB}) / 0.07, 0.0, 1.0);
  vec2 tilt = outward * lip * lip * 0.98 - er * hub * hub * 0.9;
  vec3 N = vec3(tilt, sqrt(max(0.0, 1.0 - dot(tilt, tilt))));
  vec3 back = vec3(2.0 * N.z * N.xy, 2.0 * N.z * N.z - 1.0);
  float edge = pow(1.0 - N.z, 1.4);
  vec3 film = 0.5 + 0.5 * cos(6.2832 * (vec3(0.0, 0.34, 0.67) + lip * 0.75 + turn * 0.32 + t * 0.035 + N.x * 0.35));
  vec3 paint = a < PI * 0.5 ? mix(one, two, a / PI * 2.0) : mix(two, three, a / PI * 2.0 - 1.0);

  // The music rises from the disc toward the rim, as far as its band is loud.
  float u = (rho - ${HUB}) / max(R - ${HUB}, 0.05);
  float high = v.y;
  float glow = smoothstep(high + 0.16, high - 0.3, u) * smoothstep(0.02, 0.3, high) * awake;
  float crest = exp(-pow((u - high) * 9.0, 2.0)) * smoothstep(0.04, 0.3, high) * awake;
  float beam = exp(-pow((a - held.x) * 5.5, 2.0)) * held.y;
  float wave = exp(-pow((rho - 0.3 - sweep * 0.85) * 8.0, 2.0)) * (1.0 - sweep) * step(0.001, sweep);

  vec3 c = paint * (0.10 + 0.10 * awake);
  c += paint * (glow * (0.62 + 0.5 * beat) + crest * 0.75);
  c += mix(paint, film, 0.72) * edge * (0.55 + 0.6 * awake);
  c += env(back) * mix(vec3(1.0), film, 0.25) * (0.5 + 0.5 * awake);
  c += (paint + 0.25) * beam * 0.5 + (film + 0.3) * wave * 0.9;
  float solid = clamp(0.46 + edge * 0.4 + glow * 0.3 + env(back) * 0.4 + beam * 0.2, 0.0, 0.96) * inside;
  vec3 light = c * inside * mix(0.86, 1.0, solid);

  // The rim itself, a hair of rainbow, and its light on the dark around it.
  float hair = smoothstep(px * 2.4, 0.0, abs(d + px)) * step(${HUB}, rho);
  light += mix(vec3(1.0), film, 0.55) * hair * (0.34 + 0.5 * awake + beam);
  float away = max(d, 0.0);
  light += mix(paint, film, 0.3) * exp(-away * 13.0) * (1.0 - inside) * step(${HUB}, rho) * awake * (0.10 + 0.30 * beat + 0.16 * high + 0.5 * beam);
  // Where the rim rests: a line of dots.
  float dots = smoothstep(px * 1.6, 0.0, length(vec2(rho - ${REST}, (fract(turn / PI * 60.0) - 0.5) * PI / 60.0 * rho)) - px * 0.9);
  light += dots * (inside > 0.5 ? 0.30 : 0.36) * vec3(1.0);
  ink = vec4(light, max(solid, clamp(hair * 0.5, 0.0, 1.0)));
}`

/** Draws on `canvas`; the returned `draw` takes { gains, light, paints, t, awake, beat, sweep, held }. Null without WebGL 2. */
export function ring(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'low-power' })
  if (!gl) return null
  const program = gl.createProgram()
  for (const [type, text] of [[gl.VERTEX_SHADER, '#version 300 es\nin vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type)
    gl.shaderSource(s, text)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s))
    gl.attachShader(program, s)
  }
  gl.linkProgram(program)
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const at = Object.fromEntries(['line', 'res', 'one', 'two', 'three', 't', 'awake', 'beat', 'sweep', 'held'].map((n) => [n, gl.getUniformLocation(program, n)]))
  const line = new Float32Array((STEPS + 2) * 2)
  function draw({ gains, light, paints, t, awake, beat, sweep, held }) {
    for (let k = 0; k < STEPS + 2; k++) {
      const x = Math.abs(k - 1) / (STEPS - 1)
      const inside = x > 1 ? 2 - x : x
      line[k * 2] = REST + curve(gains, inside) * REACH
      line[k * 2 + 1] = Math.max(0, curve(light, inside))
    }
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2fv(at.line, line)
    gl.uniform2f(at.res, canvas.width, canvas.height)
    gl.uniform3fv(at.one, paints[0]); gl.uniform3fv(at.two, paints[1]); gl.uniform3fv(at.three, paints[2])
    gl.uniform1f(at.t, t); gl.uniform1f(at.awake, awake); gl.uniform1f(at.beat, beat); gl.uniform1f(at.sweep, sweep)
    gl.uniform2f(at.held, held[0], held[1])
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  return { draw, end: () => gl.getExtension('WEBGL_lose_context')?.loseContext() }
}
