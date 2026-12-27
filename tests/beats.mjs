import assert from 'node:assert/strict'
import { beatAt, detectBeats } from '../src/lib/beats.js'

const seconds = 3
const rate = 8000
const arrivals = [0.5, 1, 1.5, 2, 2.5]
const pcm = Float32Array.from({ length: seconds * rate }, (_, i) => {
  const t = i / rate
  const base = 0.1 * Math.sin(2 * Math.PI * 220 * t)
  const hit = arrivals.find(at => t >= at && t < at + 0.09)
  return base + (hit === undefined ? 0 : 0.65 * Math.exp(-(t - hit) / 0.04) * Math.sin(2 * Math.PI * 70 * t))
})
const beats = detectBeats(pcm)
assert.equal(beats.filter(x => x > 0).length, arrivals.length)
for (const at of arrivals) {
  assert.ok(beatAt(beats, at + 0.02) > 0.2, `Missed onset at ${at}`)
  assert.equal(beatAt(beats, at + 0.3), 0, 'Spike did not settle')
}
assert.ok(detectBeats(new Float32Array(rate)).every(x => x === 0))
// An iPhone hands its beats over one by one, each at its own moment of the song.
const handed = []
for (const at of arrivals) handed[Math.floor(at / 0.02)] = 1
assert.ok(beatAt(handed, 1.02) > 0.7)
assert.equal(beatAt(handed, 1.3), 0)
console.log('Beat attacks, decay between hits, and silence passed')
