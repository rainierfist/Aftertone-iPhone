// How the music sounds: the equalizer, and the quality songs are fetched in. Windows works the bells out with the
// browser's own audio filters, the iPhone in ios/Equalizer.swift; both follow the same formulas.
import { desktop } from './api.svelte.js'
import { iphone, native } from './iphone.js'
import { library, save } from './library.svelte.js'

/** The phone version a PC serves plays through Safari, which would fall silent behind the lock screen. */
export const tunable = desktop || iphone

export const BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
export const LIMIT = 12 // dB either way
const FLAT = BANDS.map(() => 0)
const WIDTH = 1.1 // how narrow a bell is; at this width neighbours pulled alike make one smooth hill
export const SHAPES = {
  // Fuller bass that ends before the voice begins, no mud beneath it, the voice itself lifted along, air on top.
  Signature: [5.5, 5.5, 1.5, -2.5, 1, 1.5, 2, 2.5, 4.5, 7],
  Deep: [7, 6, 4, 1.5, -1, -1.5, -0.5, 1, 1.5, 1],
  Vocal: [-4, -3, -1.5, 0.5, 2.5, 4, 4, 3, 1, 0],
}
/** What the listener moves: four parts of the music, each a few bells wide. Side by side they add up to all ten, so
    moving all four alike only changes the loudness. `lift` evens them out when one is heard alone. */
export const TONES = [
  { name: 'Bass', says: 'kick, bass', of: [1, 1, 0.7, 0.2, 0, 0, 0, 0, 0, 0], lift: 3 },
  { name: 'Mids', says: 'guitar, keys', of: [0, 0, 0.3, 0.8, 1, 0.35, 0, 0, 0, 0], lift: 9 },
  { name: 'Voice', says: 'the singer', of: [0, 0, 0, 0, 0, 0.65, 1, 0.8, 0, 0], lift: 5 },
  { name: 'Treble', says: 'cymbals, air', of: [0, 0, 0, 0, 0, 0, 0, 0.2, 1, 1], lift: 4 },
]
/** How far a tone is turned up, in dB: what the bells at its heart do. */
export function toneOf(bands, i) {
  const heart = bands.filter((_, k) => TONES[i].of[k] === 1)
  return heart.reduce((a, b) => a + b, 0) / heart.length
}
const alike = (a, b) => a.every((v, i) => v === b[i])
/** Which shape the bells are in; '' when it is the listener's own. */
export const shapeOf = (bands) => Object.keys(SHAPES).find((k) => alike(SHAPES[k], bands)) ?? ''

/** What all bells together do to a tone, in dB. */
function response(bands, hertz, rate = 48000) {
  const w = (2 * Math.PI * hertz) / rate
  const [c, s, c2, s2] = [Math.cos(w), Math.sin(w), Math.cos(2 * w), Math.sin(2 * w)]
  const power = (b0, b1, b2) => (b0 + b1 * c + b2 * c2) ** 2 + (b1 * s + b2 * s2) ** 2
  return bands.reduce((sum, gain, i) => {
    if (!gain) return sum
    const at = (2 * Math.PI * BANDS[i]) / rate
    const [a, alpha, turn] = [10 ** (gain / 40), Math.sin(at) / (2 * WIDTH), -2 * Math.cos(at)]
    return sum + 10 * Math.log10(power(1 + alpha * a, turn, 1 - alpha * a) / power(1 + alpha / a, turn, 1 - alpha / a))
  }, 0)
}
/** By how much the whole song steps back, in dB: half of what its loudest band gains. Full room would push the voice
    away; the few peaks left over are caught by the limiter. */
export function quiet(bands) {
  let most = 0
  for (let hertz = 20; hertz < 20000; hertz *= 1.09) most = Math.max(most, response(bands, hertz))
  return -Math.ceil(most * 5) / 10
}

// --- Windows: the song runs through the filters from the moment they are first needed.
let element, context, room, bells, limiter, meter
/** Names the element that plays the songs. */
export function plug(audio) {
  audio.crossOrigin = 'anonymous' // or the filters would only be given silence
  element = audio
}
function wire() {
  context = new AudioContext({ latencyHint: 'balanced' })
  room = context.createGain()
  bells = BANDS.map((hertz) => new BiquadFilterNode(context, { type: 'peaking', frequency: hertz, Q: WIDTH, gain: 0 }))
  limiter = new DynamicsCompressorNode(context, { threshold: -2, knee: 0, ratio: 1, attack: 0.002, release: 0.2 })
  meter = new AnalyserNode(context, { fftSize: 4096, smoothingTimeConstant: 0.4 })
  ;[context.createMediaElementSource(element), room, ...bells, limiter, meter, context.destination].reduce((from, to) => from.connect(to))
}
/** Called as a song starts: only then may a window make sound. */
export function sounding() {
  if (!element) return
  if (library.eq.on && !context) tune()
  context?.resume()
}

let watchers = 0
let asked = 0
let alone = -1 // the tone that is heard by itself for a moment
/** Hands the listener's choices to where the music plays. */
export function tune() {
  const gains = alone >= 0 ? TONES[alone].of.map((v) => (v > 0.6 ? TONES[alone].lift : -20)) : library.eq.on ? $state.snapshot(library.eq.bands) : FLAT
  if (iphone) {
    // A pulled band changes with every frame; the phone hears of the latest only.
    cancelAnimationFrame(asked)
    asked = requestAnimationFrame(() => native('sound', { gains, quiet: quiet(gains), watch: watchers > 0, quality: $state.snapshot(library.quality) }).catch(() => {}))
  } else if (element && (context || library.eq.on || alone >= 0)) {
    if (!context) wire()
    context.resume()
    const glide = (param, to) => param.setTargetAtTime(to, context.currentTime, 0.04)
    bells.forEach((bell, i) => glide(bell.gain, gains[i]))
    glide(room.gain, 10 ** (quiet(gains) / 20))
    limiter.ratio.value = quiet(gains) ? 20 : 1 // with nothing louder it leaves the sound alone
  }
}

export function turn(on) {
  library.eq.on = on
  tune()
  save('eq')
}
export function shape(bands) {
  library.eq.bands = [...bands]
  turn(true)
}
const within = (gain) => Math.max(-LIMIT, Math.min(LIMIT, Math.round(gain * 10) / 10))
/** Brings a tone to `gain`, starting from the shape `from`, whose finer lines are kept. */
export function pull(i, gain, from = library.eq.on ? library.eq.bands : FLAT) {
  const by = within(gain) - toneOf(from, i)
  library.eq.bands = from.map((v, k) => within(v + by * TONES[i].of[k]))
  library.eq.own = $state.snapshot(library.eq.bands)
  turn(true)
}
/** Lets one tone be heard by itself, so it is clear what it is; -1 brings the music back. */
export function solo(i) {
  if (alone === i) return
  alone = i
  tune()
}

// --- The music as the equalizer shows it: ten bands from 0 to 1, against the loudest of late.
let said = [] // iPhone: what it heard, a moment before it sounds, as [when, ...dB]
if (iphone) window.aftertoneLevels = (serial, heard) => { said = [...(said.serial === serial ? said : []), ...heard].slice(-60); said.serial = serial }
let top = -30
let spectrum
/** Reads the bands at `time` in the song; false when there is nothing to hear them with. */
export function levels(out, time) {
  let now
  if (iphone) {
    let i = said.length - 1
    while (i > 0 && said[i][0] > time) i--
    if (i < 0 || Math.abs(said[i][0] - time) > 1) return false
    now = said[i].slice(1)
  } else {
    if (!context || context.state !== 'running') return false
    spectrum ??= new Float32Array(meter.frequencyBinCount)
    meter.getFloatFrequencyData(spectrum)
    const bin = context.sampleRate / meter.fftSize
    now = BANDS.map((hertz) => {
      let sum = 1e-12
      for (let k = Math.max(1, Math.round((hertz * 0.71) / bin)); k <= Math.min(spectrum.length - 1, Math.round((hertz * 1.41) / bin)); k++) sum += 10 ** (spectrum[k] / 10)
      return 10 * Math.log10(sum) - 20 * Math.log10(Math.max(element.volume, 1e-4)) // as loud as the song is, not the speakers
    })
  }
  top = Math.max(top - 0.03, -60, ...now)
  now.forEach((v, i) => (out[i] = Math.max(0, Math.min(1, (v - top + 34) / 34))))
  return true
}
/** While something shows them. */
export function watch() {
  watchers++
  tune()
  return () => { watchers--; tune() }
}

// --- Quality. `lossless` is a ceiling: a song without a lossless copy plays in the best there is.
export const LEVELS = { lossless: 'Lossless', high: 'High', saver: 'Data saver' }
export const level = () => library.quality.pc
/** "FLAC, 24-bit / 96 kHz", or for other sound "Opus, 141 kbps". */
export function made(media) {
  if (!media?.codec) return ''
  const rate = media.rate ? `${+(media.rate / 1000).toFixed(1)} kHz` : ''
  const detail = media.lossless ? [media.bits ? `${media.bits}-bit` : '', rate].filter(Boolean).join(' / ') : media.kbps ? `${media.kbps} kbps` : ''
  return [media.codec, detail].filter(Boolean).join(', ')
}
