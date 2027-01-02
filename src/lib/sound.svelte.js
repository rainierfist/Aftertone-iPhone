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
  ['Sub', 'the deep rumble, felt on headphones'],
  ['Kick', 'the thump of the drum'],
  ['Punch', 'the bass guitar, on small speakers too'],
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

/** Loud songs come out of a compressed stream up to about 2 dB, seldom 3, above what a speaker is given at most, and
    what is above is cut off, which crackles. So every song is played this much quieter, in dB. */
const ROOM = 2
// The deep bands hold most of the power of a song. What they gain would leave no room for the rest, so it is laid over
// the song by itself and its peaks are rounded off at CAP. That also gives it overtones, which small speakers can play.
const DEEP = 3, CAP = 1
/** How much of a song's power lies in each band, as in most songs. */
const SHARE = [0.08, 0.25, 0.2, 0.14, 0.11, 0.08, 0.05, 0.05, 0.03, 0.01]
/** By how much the whole song steps back, in dB: as much as it grows louder, not by what one band gains, or a change
    would only be heard as a quieter song. Half of what a lower volume leaves free is used first; all of it, and the top
    of the volume's slider would change nothing. The few peaks left over are caught by the limiter. */
export function quiet(bands, loud = 1) {
  const power = SHARE.reduce((sum, share, i) => sum + share * 10 ** (Math.min(bands[i], i < DEEP ? 7 : LIMIT) / 10), 0)
  return -Math.max(0, Math.round(100 * Math.log10(power * loud)) / 10)
}

// --- Windows: the song runs through the filters from the moment they are first needed.
let element, context, room, bells, deep, limiter, meter
let loud = 1 // how loud the volume chosen is
/** Names the element that plays the songs. */
export function plug(audio) {
  audio.crossOrigin = 'anonymous' // or the filters would only be given silence
  element = audio
}
/** What a player is set to for the volume chosen; squared, which is closer to how loudness is heard. */
export function loudness(volume) {
  loud = volume ** 2
  if (context) tune()
  return loud * 10 ** (-ROOM / 20)
}
function wire() {
  context = new AudioContext({ latencyHint: 'balanced' })
  room = context.createGain()
  bells = BANDS.map((hertz) => new BiquadFilterNode(context, { type: 'peaking', frequency: hertz, Q: WIDTH, gain: 0 }))
  deep = BANDS.slice(0, DEEP).map((hertz) => ({ band: new BiquadFilterNode(context, { type: 'bandpass', frequency: hertz, Q: WIDTH }), much: new GainNode(context, { gain: 0 }) }))
  const sum = new GainNode(context, { gain: 1 / (8 * CAP) }), round = new WaveShaperNode(context, { curve: Float32Array.from({ length: 4097 }, (_, i) => CAP * Math.tanh((i / 2048 - 1) * 8)) })
  limiter = new DynamicsCompressorNode(context, { threshold: -2, knee: 0, ratio: 1, attack: 0.002, release: 0.2 })
  meter = new AnalyserNode(context, { fftSize: 4096, smoothingTimeConstant: 0.4 })
  ;[context.createMediaElementSource(element), room, ...bells, limiter, meter, context.destination].reduce((from, to) => from.connect(to))
  for (const { band, much } of deep) bells[DEEP - 1].connect(band).connect(much).connect(sum)
  sum.connect(round).connect(limiter)
}
/** Called as a song starts: only then may a window make sound. */
export function sounding() {
  if (!element) return
  if (toned() && !context) tune()
  context?.resume()
}

let watchers = 0
let asked = 0
let alone = null // the part that is heard by itself for a moment
/** Hands the listener's choices to where the music plays. */
export function tune() {
  const gains = alone ? BANDS.map((_, i) => (i >= alone.from && i <= alone.to ? alone.lift : -20)) : [...heard()]
  if (iphone) {
    // A pulled band changes with every frame; the phone hears of the latest only.
    cancelAnimationFrame(asked)
    asked = requestAnimationFrame(() => native('sound', { gains, quiet: quiet(gains) - ROOM, watch: watchers > 0, quality: $state.snapshot(library.quality) }).catch(() => {}))
  } else if (element && (context || toned() || alone)) {
    if (!context) wire()
    context.resume()
    const glide = (param, to) => param.setTargetAtTime(to, context.currentTime, 0.04)
    bells.forEach((bell, i) => glide(bell.gain, i < DEEP ? Math.min(0, gains[i]) : gains[i]))
    // A bell that lifts is the song and a band of it on top, which here go separate ways.
    deep.forEach(({ band, much }, i) => { const a = 10 ** (Math.max(0, gains[i]) / 40); glide(band.Q, WIDTH * a); glide(much.gain, a * a - 1) })
    glide(room.gain, 10 ** (quiet(gains, loud) / 20))
    limiter.ratio.value = gains.some((v) => v > 0) ? 20 : 1 // with nothing louder it leaves the sound alone
  }
}

// What is tried out is heard at once, and kept only when it is saved.
export const trial = $state({ on: false, bands: null })
/** Whether the sound is shaped at all. */
export const toned = () => trial.on || library.eq.on
/** The bands as they are heard. */
export const heard = () => (trial.on ? trial.bands : library.eq.on ? library.eq.bands : FLAT)
/** Lets what is tried out be heard again, after something else. */
export function retry() {
  trial.on = true
  tune()
}
export function undo() {
  Object.assign(trial, { on: false, bands: null })
  tune()
}
export function keep() {
  library.eq.own = [...trial.bands]
  trial.bands = null
  shape(library.eq.own)
}

export function turn(on) {
  trial.on = false
  library.eq.on = on
  tune()
  save('eq')
}
export function shape(bands) {
  library.eq.bands = [...bands]
  turn(true)
}
const within = (gain) => Math.max(-LIMIT, Math.min(LIMIT, Math.round(gain * 10) / 10))
/** Brings one band to `gain`, in dB, to try it out. */
export function pull(i, gain) {
  trial.bands = heard().map((v, k) => (k === i ? within(gain) : v))
  retry()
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
