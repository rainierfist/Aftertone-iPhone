// The equalizer's picture: the playing disc rises like a sun behind a sea of liquid glass. The sea stands higher where a
// tone is turned up, from the bass on the left to the treble on the right, and the music lights it from beneath. Four
// glass drops float on it. Measured in the picture's height, from its foot.
export const REST = 0.5 // where the sea lies when nothing is changed
export const REACH = 0.245 / 12 // how far one dB lifts it
/** A drop's radius in a picture this high, both in points. */
export const drop = (high) => Math.max(21, high * 0.043)
const STEPS = 64

/** The smooth line through the values, at `x` from 0 to 1; each stands in the middle of its share. */
export function curve(v, x) {
  const n = v.length
  const at = (i) => v[i < 0 ? -1 - i : i >= n ? 2 * n - 1 - i : i]
  const p = x * n - 0.5
  const i = Math.floor(p)
  const t = p - i
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
}

const FRAG = `#version 300 es
precision highp float;
uniform vec2 line[${STEPS + 2}]; // from left to right: how far the sea is lifted, and how loud the music is there
uniform vec2 res;
uniform vec3 one, two, three;
uniform float t, awake, beat, sweep, spin, worn, drop;
uniform vec2 held; // the tone being moved or heard, from 0 to 1, and how firmly
uniform sampler2D art;
out vec4 ink;
const float PI = 3.14159265;
float wide, px;

vec3 paint(float x) { return x < 0.5 ? mix(one, two, x * 2.0) : mix(two, three, x * 2.0 - 1.0); }
vec3 film(float a) { return 0.5 + 0.5 * cos(6.2832 * (vec3(0.0, 0.34, 0.67) + a)); }
vec2 along(float x) { // the line at x
  float s = clamp(x, 0.0, 1.0) * ${STEPS - 1}.0;
  int i = int(floor(s + 0.5));
  float f = s - float(i);
  return 0.5 * (0.5 - f) * (0.5 - f) * line[i] + (0.75 - f * f) * line[i + 1] + 0.5 * (0.5 + f) * (0.5 + f) * line[min(i + 2, ${STEPS + 1})];
}
float sea(float x, float k) { // how high the wave stands; k counts the waves behind the first
  vec2 l = along(x);
  float s = x * wide;
  float calm = 0.0035 + 0.003 * awake + 0.011 * l.y * awake;
  return ${REST} + l.x * (1.0 - 0.3 * k) + k * 0.034
    + calm * (sin(s * 7.0 + t * 1.1 + k * 2.1) + 0.6 * sin(s * 13.0 - t * 1.7 + k * 4.0) + 0.35 * sin(s * 29.0 + t * 2.9 + k));
}
vec2 heart() { return vec2(wide * 0.5, mix(0.37, 0.6, awake)); }
float girth() { return min(0.285, wide * 0.33) * (1.0 + beat * 0.02); }
vec4 disc(vec2 p, float blur) { // the record, with its colours and how solid it is
  vec2 d = (p - heart()) / girth();
  float r = length(d);
  if (r > 1.0 + blur) return vec4(0.0);
  float edge = px / girth();
  vec2 u = mat2(cos(spin), -sin(spin), sin(spin), cos(spin)) * d;
  vec3 c = mix(mix(two, one, 0.5 - 0.5 * d.y) * 0.5, texture(art, vec2(u.x, -u.y) * 0.5 + 0.5, blur * 6.0).rgb, worn);
  float a = atan(d.y, d.x);
  float gleam = pow(abs(cos(a - 0.9)), 14.0) + 0.6 * pow(abs(cos(a + 0.55)), 26.0);
  c += film(a * 0.5 + r * 0.9) * gleam * (0.16 + 0.2 * beat) + gleam * 0.05;
  c = mix(c, vec3(0.88), smoothstep(0.955 - edge, 0.955 + edge, r) * 0.75);
  c = mix(vec3(0.80), c, smoothstep(0.19 - edge, 0.19 + edge, r));
  c = mix(vec3(0.05), c, smoothstep(0.075 - edge, 0.075 + edge, r));
  c *= mix(0.42, 1.0, awake);
  return vec4(c, smoothstep(1.0 + blur, 1.0 - blur - 1.6 * edge, r));
}
float room(vec3 r) { // a dark studio with a window, a strip light and a low lamp
  return smoothstep(0.62, 0.95, dot(r, normalize(vec3(-0.5, 0.75, 0.42)))) * 1.1
    + smoothstep(0.10, 0.0, abs(r.y * 0.9 - r.x * 0.35 + 0.34)) * smoothstep(-0.2, 0.5, r.x) * 0.6
    + smoothstep(0.8, 1.0, dot(r, normalize(vec3(0.45, -0.8, 0.3)))) * 0.6;
}
void main() {
  wide = res.x / res.y;
  px = 1.0 / res.y;
  vec2 p = gl_FragCoord.xy / res.y;
  float x = p.x / wide;
  vec3 tint = paint(x);

  // The sky: dark, warm around the record.
  float far = length(p - heart()) - girth();
  vec3 c = tint * 0.035 + two * 0.05 * smoothstep(1.0, 0.4, p.y);
  c += mix(two, one, 0.4) * (exp(-max(far, 0.0) * 7.0) * (0.26 + 0.4 * beat) + exp(-max(far, 0.0) * 2.2) * 0.10) * awake;
  vec4 sun = disc(p, 0.0);
  c = mix(c, sun.rgb, sun.a);
  float solid = mix(0.55, 1.0, max(sun.a, smoothstep(0.5, 0.0, far) * 0.6));

  // Two waves behind.
  for (float k = 2.0; k > 0.5; k -= 1.0) {
    float d = sea(x, k) - p.y;
    float in_ = smoothstep(-px, px, d);
    vec3 body = tint * (0.20 + 0.10 * awake) * exp(-d * 3.0) + c * 0.42;
    c = mix(c, body, in_ * (0.62 + 0.1 * k));
    c += mix(tint, film(x * 1.6 + k * 0.3 + t * 0.03), 0.5) * exp(-max(d, 0.0) * 75.0) * in_ * (0.16 + 0.24 * awake) / k;
    solid = max(solid, in_ * 0.86);
  }

  // The sea in front.
  vec2 l = along(x);
  float top = sea(x, 0.0), e = 0.004;
  float slope = (sea(x + e, 0.0) - sea(x - e, 0.0)) / (2.0 * e * wide);
  float d = top - p.y, in_ = smoothstep(-px, px, d);
  float beam = exp(-pow((x - held.x) * 6.5, 2.0)) * held.y;
  if (d > -2.0 * px) {
    float deep = max(d, 0.0);
    // What lies behind is seen bent through the glass; the record is mirrored in it, torn by the ripples.
    float lie = p.y * (230.0 - 150.0 * deep) + sin(p.x * 13.0 + t * 0.7) * 2.2 + sin(p.x * 29.0 - t * 0.9) * 1.1; // the ripples lie flat and close together
    float wob = (sin(lie + t * 2.1) * 0.65 + sin(lie * 0.53 - t * 1.5 + p.x * 8.0) * 0.5) * (0.003 + deep * 0.034);
    vec4 bent = disc(p + vec2(slope * 0.05 + wob * 0.3, 0.015), 0.03);
    vec4 mirror = disc(vec2(p.x + wob + slope * 0.04, 2.0 * ${REST} + 2.0 * l.x - p.y + 0.02), 0.08 + deep * 0.5);
    float torn = smoothstep(-1.1, 1.2, sin(lie * 0.53 - t * 1.5 + p.x * 8.0) + 0.5 * sin(lie * 1.3 + t * 2.1 - p.x * 23.0));
    vec3 w = tint * (0.05 + 0.17 * exp(-deep * 5.0) * (0.45 + 0.55 * awake));
    w += bent.rgb * bent.a * mix(tint, vec3(0.6), 0.25) * 0.6 * exp(-deep * 7.0);
    w += mirror.rgb * mirror.a * (0.14 + 0.72 * torn) * exp(-deep * 4.2) * (0.35 + 0.65 * awake);
    // The music, as light that rises from below as far as its tone is loud.
    float loud = l.y * awake;
    float up = p.y / max(top, 0.05);
    w += tint * smoothstep(0.02, 0.35, loud) * (0.12 + 0.75 * loud) * pow(clamp(up, 0.0, 1.0), 2.2) * (0.8 + 0.5 * beat);
    // Light gathered by the ripples.
    float net = pow(abs(sin(p.x * 23.0 + sin(p.y * 31.0 + t * 0.9) * 1.4 + t * 0.5) * sin(p.y * 37.0 - t * 0.8 + sin(p.x * 17.0) * 1.7)), 5.0);
    w += mix(tint, vec3(1.0), 0.35) * net * exp(-deep * 7.0) * (0.05 + 0.22 * awake + 0.4 * loud);
    w += (tint + 0.15) * beam * (0.16 + 0.34 * up * up);
    // The lip where the glass turns over, and a softer one beneath it.
    vec3 lip = mix(vec3(1.0), film(x * 1.4 + slope * 0.5 + t * 0.03), 0.6);
    w += lip * (exp(-deep * 46.0) * 0.30 + exp(-pow((deep - 0.026) * 90.0, 2.0)) * 0.13) * (0.4 + 0.6 * awake);
    w += smoothstep(0.02, -0.5, slope) * exp(-deep * 20.0) * 0.16;
    w *= mix(0.55, 1.0, smoothstep(0.0, 0.34, p.y)); // dark at the foot, where the names stand
    c = mix(c, w, in_);
    solid = max(solid, in_ * 0.94);
    c += lip * smoothstep(px * 2.2, 0.0, abs(d)) * (0.35 + 0.5 * awake);
  }
  c += (film(x + 0.1) + 0.2) * exp(-pow((x - sweep * 1.5 + 0.25) * 7.0, 2.0)) * step(0.001, sweep) * (1.0 - sweep) * mix(0.18, 0.75, in_);

  // Where the sea lies at rest.
  float dots = smoothstep(px * 2.0, px * 0.6, length(vec2((fract(p.x * 46.0) - 0.5) / 46.0, p.y - ${REST})));
  c += dots * 0.32;

  // The drops.
  for (int i = 0; i < 4; i++) {
    float at = (float(i) + 0.5) / 4.0;
    float mine = exp(-pow((at - held.x) * 9.0, 2.0)) * held.y;
    float size = drop * (1.0 + 0.16 * mine);
    vec2 o = vec2(at * wide, sea(at, 0.0));
    vec2 q = (p - o) / size;
    float r = length(q);
    vec3 hue = paint(at);
    float loud = along(at).y * awake;
    c += (hue + 0.12) * exp(-max(r - 1.0, 0.0) * 2.6) * (0.05 + 0.34 * mine + 0.30 * loud) * step(1.0, r);
    c *= 1.0 - 0.35 * smoothstep(1.5, 1.0, length(q + vec2(0.0, 0.22))) * step(1.0, r) * in_;
    if (r < 1.04) {
      vec3 N = vec3(q / max(r, 1.0), sqrt(max(0.0, 1.0 - r * r)));
      float edge = pow(1.0 - N.z, 1.7);
      vec2 through = o - q * size * 1.5; // a ball of glass turns what is behind it upside down
      vec4 seen = disc(through, 0.0);
      vec3 g = mix(hue * 0.16, seen.rgb * 0.8, seen.a * 0.75);
      g = mix(g, hue * 0.42 + g * 0.35, smoothstep(0.25, -0.25, q.y + 0.10 * sin(q.x * 3.0 + t * 2.0)));
      g += hue * (0.18 + 1.0 * loud + 0.5 * mine) * smoothstep(0.9, 0.0, length(q - vec2(0.0, -0.35)));
      g += mix(hue, film(r * 0.7 + atan(q.y, q.x) * 0.16 + t * 0.05), 0.65) * edge * (0.65 + 0.5 * awake);
      vec3 back = vec3(2.0 * N.z * N.xy, 2.0 * N.z * N.z - 1.0);
      g += room(back) * 0.85;
      float soft = smoothstep(1.0, 1.0 - 1.5 * px / size, r);
      c = mix(c, g, soft);
      solid = max(solid, soft);
    }
  }
  c = c / (1.0 + max(max(c.r, max(c.g, c.b)) - 0.85, 0.0)); // bright spots keep their colour
  ink = vec4(c, clamp(solid, 0.0, 1.0));
}`

/** Draws on `canvas`; the returned `draw` takes { lift, light, paints, t, awake, beat, sweep, held, spin, worn, drop }, and
    `art` the picture on the record. Null without WebGL 2. */
export function sea(canvas) {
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
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([40, 36, 38, 255]))
  const at = Object.fromEntries(['line', 'res', 'one', 'two', 'three', 't', 'awake', 'beat', 'sweep', 'held', 'spin', 'worn', 'drop'].map((n) => [n, gl.getUniformLocation(program, n)]))
  const line = new Float32Array((STEPS + 2) * 2)
  function art(image) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE)
  }
  function draw({ lift, light, paints, held, ...rest }) {
    for (let k = 0; k < STEPS + 2; k++) {
      const x = Math.min(1, Math.max(0, (k - 1) / (STEPS - 1)))
      line[k * 2] = curve(lift, x) * REACH
      line[k * 2 + 1] = Math.max(0, curve(light, x))
    }
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2fv(at.line, line)
    gl.uniform2f(at.res, canvas.width, canvas.height)
    ;['one', 'two', 'three'].forEach((n, i) => gl.uniform3fv(at[n], paints[i]))
    gl.uniform2f(at.held, held[0], held[1])
    for (const [n, v] of Object.entries(rest)) gl.uniform1f(at[n], v)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  return { draw, art, end: () => gl.getExtension('WEBGL_lose_context')?.loseContext() }
}
