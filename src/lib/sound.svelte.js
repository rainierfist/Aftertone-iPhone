// How the music sounds: the equalizer, and the quality songs are fetched in. Windows works the bells out with the
// browser's own audio filters, the iPhone in ios/Equalizer.swift; both follow the same formulas.
import { desktop } from './api.svelte.js'
import { iphone, native } from './iphone.js'
import { library, save } from './library.svelte.js'

/** The phone version a PC serves plays through Safari, which would fall silent behind the lock screen. */
export const tunable = desktop || iphone

export const BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
export const LIMIT = 12 // dB either way
export const FLAT = BANDS.map(() => 0)
const WIDTH = 1.1 // how narrow a bell is; at this width neighbours pulled alike make one smooth hill
/** Fuller bass that ends before the voice begins, no mud beneath it, the voice itself lifted along, air on top. */
export const SIGNATURE = [5.5, 5.5, 1.5, -2.5, 1, 1.5, 2, 2.5, 4.5, 7]
export const isSignature = (bands) => SIGNATURE.every((v, i) => v === bands[i])
/** What each band is in a song, so nobody needs to know the numbers. */
export const SAYS = [
  ['Sub', 'the deep rumble you feel'],
  ['Kick', 'the thump of the drum'],
  ['Punch', 'the bass guitar'],
  ['Warm', 'warmth, muddy if too much'],
  ['Body', 'guitars, piano and snare'],
  ['Vocal', "the singer's tone"],
  ['Lyric', 'the words, up front'],
  ['Clear', 'clear edges on every word'],
  ['Crisp', 'cymbals and hi-hats'],
  ['Air', 'sparkle on top'],
]
/** The parts of the music the bands belong to, from the first to the last. `lift` evens them out when one is heard alone. */
export const PARTS = [
  { name: 'Bass', from: 0, to: 2, lift: 3 },
  { name: 'Mids', from: 3, to: 4, lift: 9 },
  { name: 'Voice', from: 5, to: 7, lift: 5 },
  { name: 'Treble', from: 8, to: 9, lift: 4 },
]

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
/** Loud songs come out of a compressed stream up to about 2 dB, seldom 3, above what a speaker is given at most, and
    what is above is cut off, which crackles. So every song is played this much quieter, in dB. */
const ROOM = 2
/** What a player is set to for the volume chosen; squared, which is closer to how loudness is heard. */
export const loudness = (volume) => volume ** 2 * 10 ** (-ROOM / 20)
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
let alone = null // the part that is heard by itself for a moment
/** Hands the listener's choices to where the music plays. */
export function tune() {
  const gains = alone ? BANDS.map((_, i) => (i >= alone.from && i <= alone.to ? alone.lift : -20)) : library.eq.on ? $state.snapshot(library.eq.bands) : FLAT
  if (iphone) {
    // A pulled band changes with every frame; the phone hears of the latest only.
    cancelAnimationFrame(asked)
    asked = requestAnimationFrame(() => native('sound', { gains, quiet: quiet(gains) - ROOM, watch: watchers > 0, quality: $state.snapshot(library.quality) }).catch(() => {}))
  } else if (element && (context || library.eq.on || alone)) {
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
/** Brings one band to `gain`, in dB. */
export function pull(i, gain) {
  const from = library.eq.on ? library.eq.bands : FLAT
  library.eq.bands = from.map((v, k) => (k === i ? within(gain) : v))
  library.eq.own = $state.snapshot(library.eq.bands)
  turn(true)
}
/** Lets one of the parts be heard by itself, so it is clear what it is; null brings the music back. */
export function solo(part) {
  if (alone === part) return
  alone = part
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
