<script>
  // The room behind everything: the playing artwork melted into slow liquid that swells with the music.
  import { nav } from '../lib/nav.svelte.js'
  import { player, current, energy } from '../lib/player.svelte.js'
  import { sized } from '../lib/format.js'
  import { tint } from '../lib/color.js'
  import { calm } from '../lib/motion.js'

  const FRAG = `precision mediump float;
uniform sampler2D a, b; uniform float t, k, loud; uniform vec2 res;
vec2 swirl(vec2 p, float s) {
  for (int i = 0; i < 4; i++) {
    float f = float(i) + 1.0;
    p.x += 0.34 / f * sin(f * 2.1 * p.y + t * 0.31 * s + f);
    p.y += 0.34 / f * cos(f * 1.8 * p.x - t * 0.27 * s + f * 1.7);
  }
  return p;
}
void main() {
  vec2 uv = gl_FragCoord.xy / res;
  vec2 p = (uv - 0.5) * vec2(res.x / res.y, 1.0);
  vec2 q = swirl(p * (1.25 - loud * 0.10), 1.0);
  vec2 m = 0.5 + 0.42 * sin(q * 1.35);
  vec3 c = mix(texture2D(a, m).rgb, texture2D(b, m).rgb, k);
  float g = dot(c, vec3(0.3, 0.6, 0.1));
  c = max(mix(vec3(g), c, 1.45), 0.0);
  c = c / (1.0 + g * 1.5);                                   // bright covers must not wash out the text
  float fall = smoothstep(1.25, 0.1, length(p - vec2(0.35, 0.18)));
  c *= mix(0.13, 0.62 + loud * 0.2, fall);
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  gl_FragColor = vec4(c + grain * 0.006, 1.0);
}`

  function paint(canvas) {
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' })
    if (!gl) return
    const program = gl.createProgram()
    for (const [type, text] of [[gl.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type)
      gl.shaderSource(s, text)
      gl.compileShader(s)
      gl.attachShader(program, s)
    }
    gl.linkProgram(program)
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    const u = Object.fromEntries(['a', 'b', 't', 'k', 'loud', 'res'].map((n) => [n, gl.getUniformLocation(program, n)]))
    gl.uniform1i(u.b, 1)

    const small = Object.assign(document.createElement('canvas'), { width: 32, height: 32 })
    const pen = small.getContext('2d')
    const load = (texture) => {
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, small)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    }
    const flat = () => {
      const g = pen.createLinearGradient(0, 0, 32, 32)
      g.addColorStop(0, `oklch(0.6 ${tint.c} ${tint.h})`)
      g.addColorStop(1, `oklch(0.2 ${tint.c * 0.4} ${tint.h + 40})`)
      pen.fillStyle = g
      pen.fillRect(0, 0, 32, 32)
    }
    let [old, now] = [gl.createTexture(), gl.createTexture()]
    flat()
    load(old)
    load(now)
    const previous = document.createElement("canvas")
    previous.width = previous.height = 32
    const mix = previous.getContext("2d")
    mix.drawImage(small,0,0)
    let target = pen.getImageData(0,0,32,32)

    let frame, last = 0, t = 40, fade = 1, swell = 0, gone = false
    function draw(ms) {
      frame = null
      if (gone) return
      if (ms - last < 30) return wake() // a slow liquid needs no more than 30 frames a second
      const dt = Math.min(0.1, (ms - last) / 1000)
      last = ms
      const moving = player.playing && !calm.matches
      t += dt * (moving ? 0.8 + swell * 1.6 : 0.12)
      swell += (energy() - swell) * (1 - Math.exp(-6 * dt))
      fade = Math.min(1, fade + dt / 0.46)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, old)
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, now)
      gl.uniform1f(u.t, t); gl.uniform1f(u.k, fade * fade * (3 - 2 * fade)); gl.uniform1f(u.loud, calm.matches ? 0 : swell)
      gl.uniform2f(u.res, canvas.width, canvas.height)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      if (moving || fade < 1 || swell > 0.01) wake()
    }
    const wake = () => { if (!frame && !gone && !document.hidden) frame = requestAnimationFrame(draw) }
    const size = new ResizeObserver(() => {
      canvas.width = Math.max(1, Math.round(canvas.clientWidth / 4))
      canvas.height = Math.max(1, Math.round(canvas.clientHeight / 4))
      wake()
    })
    size.observe(canvas)
    document.addEventListener('visibilitychange', wake)

    const stain = () => { pen.filter = 'none'; pen.globalCompositeOperation = 'color'; pen.globalAlpha = 0.72; pen.fillStyle = `oklch(0.62 ${tint.c} ${tint.h})`; pen.fillRect(0, 0, 32, 32); pen.globalCompositeOperation = 'source-over'; pen.globalAlpha = 1 }
    let asked = 0, timer
    let coat = $state(0)
    const recoat = () => coat++
    addEventListener('worn', recoat)
    const art = $derived((current() ?? nav.offer)?.art)
    $effect(() => {
      const url = art
      coat
      const id = ++asked
      const show = () => {
        if (id !== asked || gone) return
        // Preserve the actual intermediate colour when another tab interrupts a fade.
        const dest = pen.getImageData(0,0,32,32)
        pen.putImageData(target,0,0)
        mix.globalAlpha = fade * fade * (3 - 2 * fade)
        mix.drawImage(small,0,0)
        pen.drawImage(previous,0,0)
        load(old)
        target = dest
        pen.putImageData(dest,0,0)
        load(now)
        fade = 0
        wake()
      }
      clearTimeout(timer)
      if (!url) return void (timer = setTimeout(() => { flat(); show() }, 120))
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => { if (id !== asked || gone) return; pen.filter = 'blur(1px)'; pen.drawImage(img, 0, 0, 32, 32); try { pen.getImageData(0, 0, 1, 1); stain() } catch { flat() } show() }
      img.onerror = () => { if (id !== asked || gone) return; flat(); show() }
      timer = setTimeout(() => (img.src = sized(url, 250)), 120) // song and colour often change together
    })
    $effect(() => { player.playing; wake() })
    return () => {
      gone = true
      size.disconnect()
      clearTimeout(timer)
      removeEventListener('worn', recoat)
      document.removeEventListener('visibilitychange', wake)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }
</script>

<canvas {@attach paint} aria-hidden="true"></canvas>

<style>
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; z-index: -1; }
</style>
