// Detect short energy attacks rather than treating sustained loudness as a beat.
// The desktop waveform decoder supplies mono PCM at 8 kHz.
export const BEAT_STEP = 0.02

export function detectBeats(pcm) {
  const size = 160
  const attacks = new Float32Array(Math.floor(pcm.length / size))
  let bass = 0, prior = 0, floor = 0, last = -Infinity
  for (let frame = 0; frame < attacks.length; frame++) {
    let power = 0
    for (let at = frame * size; at < (frame + 1) * size; at++) {
      const sample = pcm[at]
      bass += 0.13 * (sample - bass)
      power += (bass * bass * 4 + sample * sample) / 5
    }
    const level = Math.log(0.008 + Math.sqrt(power / size))
    const rise = frame ? Math.max(0, level - prior) : 0
    const threshold = Math.max(0.16, floor * 2.4)
    if (level > -3.8 && rise > threshold && frame - last >= 8) {
      attacks[frame] = Math.min(1, 0.32 + (rise - threshold) * 1.6)
      last = frame
    }
    floor += (Math.min(rise, 0.7) - floor) * 0.055
    prior = level
  }
  return attacks
}

export function beatAt(attacks, time) {
  if (!attacks?.length || time < 0) return 0
  const frame = Math.floor(time / BEAT_STEP)
  let impulse = 0
  for (let i = Math.max(0, frame - 11); i <= frame; i++) {
    impulse = Math.max(impulse, (attacks[i] || 0) * Math.exp(-(time - i * BEAT_STEP) / 0.075))
  }
  return impulse
}
