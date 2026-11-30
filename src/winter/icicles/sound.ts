import { winterAudio } from '../winterSound'

/**
 * The sounds of ice, made here, not files: the snap of an icicle breaking off (a thin crack of noise high up, a short
 * knock of the ice body and a glassy ring), its shattering (a burst of noise and a scatter of high glassy tinkles, more and louder for a
 * harder hit) and the tinkle of a piece bouncing. The level follows Settings → «Громкость щелчков»; at 0 nothing plays, nor with
 * «Звуки темы» off (winterSound.ts).
 */
let lastTinkle = 0

/** The ice 30% quieter than the clicks' level (owner, 27.11.2026: «Звук разбития сосулек сделай на 30% тише»). */
const ICE_LEVEL = 0.7

function audio() {
  const sound = winterAudio()
  return sound && { ctx: sound.ctx, volume: sound.volume * ICE_LEVEL }
}

function noiseBurst(ctx: AudioContext, seconds: number, decay: number) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds))
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < length; i += 1) samples[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay)
  const source = ctx.createBufferSource()
  source.buffer = buffer
  return source
}

function ping(ctx: AudioContext, out: AudioNode, at: number, frequency: number, level: number, length: number) {
  const tone = ctx.createOscillator()
  tone.type = 'sine'
  tone.frequency.setValueAtTime(frequency, at)
  tone.frequency.exponentialRampToValueAtTime(frequency * 0.985, at + length)
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(level, at + 0.002)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  tone.connect(gain).connect(out)
  tone.start(at)
  tone.stop(at + length + 0.02)
}

/** A short knock of the ice body: a low tone that drops a little as it dies away. */
function knock(ctx: AudioContext, out: AudioNode, at: number, frequency: number, level: number, length: number) {
  const tone = ctx.createOscillator()
  tone.type = 'triangle'
  tone.frequency.setValueAtTime(frequency, at)
  tone.frequency.exponentialRampToValueAtTime(frequency * 0.72, at + length)
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(level, at + 0.003)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  tone.connect(gain).connect(out)
  tone.start(at)
  tone.stop(at + length + 0.02)
}

/**
 * The icicle snapping off the eave (owner, 26.11.2026: «Звук при нажатии на сосульку сделай чуть-чуть другой»): a thin, bright
 * snap, a short knock of the ice body and a glassy ring of two partials that do not make a chord, as a struck icicle rings.
 * `melted`: one the thaw let go by itself — a softer, duller snap and no ring.
 */
export function playCrack(size = 1, melted = false) {
  const sound = audio()
  if (!sound) return
  const { ctx, volume } = sound
  const at = ctx.currentTime + 0.003
  const out = ctx.createGain()
  out.gain.value = (melted ? 0.32 : 0.55) * volume * Math.min(1, 0.6 + size * 0.4)
  out.connect(ctx.destination)
  const snap = noiseBurst(ctx, melted ? 0.03 : 0.024, melted ? 4 : 7)
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = melted ? 2400 : 5200
  band.Q.value = melted ? 1.1 : 2.2
  snap.connect(band).connect(out)
  snap.start(at)
  // the second, smaller crack a moment later: ice rarely breaks in one
  const snap2 = noiseBurst(ctx, 0.016, 8)
  const band2 = ctx.createBiquadFilter()
  band2.type = 'highpass'
  band2.frequency.value = melted ? 1800 : 3200
  const quiet = ctx.createGain()
  quiet.gain.value = 0.4
  snap2.connect(band2).connect(quiet).connect(out)
  snap2.start(at + 0.03)
  knock(ctx, out, at, (melted ? 380 : 540) + Math.random() * 60, melted ? 0.1 : 0.16, 0.07)
  if (melted) return
  const ring = 2250 + Math.random() * 250
  ping(ctx, out, at + 0.004, ring, 0.075, 0.16)
  ping(ctx, out, at + 0.006, ring * 1.655, 0.045, 0.11)
}

/** The icicle shattering on a block: `strength` 0–1. */
export function playShatter(strength: number) {
  const sound = audio()
  if (!sound) return
  const { ctx, volume } = sound
  const level = Math.min(1, 0.25 + strength * 0.75)
  const at = ctx.currentTime + 0.002
  const out = ctx.createGain()
  out.gain.value = 0.5 * volume * level
  out.connect(ctx.destination)
  const crash = noiseBurst(ctx, 0.07 + strength * 0.06, 3.5)
  const high = ctx.createBiquadFilter()
  high.type = 'highpass'
  high.frequency.value = 1700
  crash.connect(high).connect(out)
  crash.start(at)
  const count = Math.round(5 + strength * 12)
  for (let n = 0; n < count; n += 1) {
    const delay = Math.pow(Math.random(), 1.6) * (0.06 + strength * 0.22)
    ping(ctx, out, at + delay, 2600 + Math.random() * 5200, 0.05 + Math.random() * 0.09, 0.03 + Math.random() * 0.11)
  }
}

/** A piece of ice bouncing: quiet, and not more than a few a second. */
export function playTinkle(strength: number) {
  const now = performance.now()
  if (now - lastTinkle < 70) return
  lastTinkle = now
  const sound = audio()
  if (!sound) return
  const { ctx, volume } = sound
  const at = ctx.currentTime + 0.002
  const out = ctx.createGain()
  out.gain.value = 0.3 * volume * Math.min(1, 0.2 + strength)
  out.connect(ctx.destination)
  ping(ctx, out, at, 3800 + Math.random() * 4200, 0.06, 0.035 + Math.random() * 0.05)
}
