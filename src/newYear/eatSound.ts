import { uiSoundVolume } from '../shared/uiSound'

/**
 * The ration under the tree eaten (owner, 26.11.2026: «добавь звук, как будто едят какое-то печенье. Как в Таркове звук при
 * съедании»): made here, not a file — the pack torn open (a crinkle of noise), then bites and chews of something dry and
 * crumbly, each a crackle over a dull jaw thud, softer as it goes. About a second and a half. The level follows Settings →
 * «Громкость щелчков»; at 0 nothing plays. The sound device rests afterwards.
 */
let context: AudioContext | null = null
let rest: ReturnType<typeof setTimeout> | undefined

function noiseBuffer(audio: AudioContext, seconds: number, shape: (u: number) => number, crackle = 0) {
  const length = Math.max(1, Math.floor(audio.sampleRate * seconds))
  const buffer = audio.createBuffer(1, length, audio.sampleRate)
  const samples = buffer.getChannelData(0)
  let gate = 1
  for (let i = 0; i < length; i += 1) {
    // a dry crumb breaks in tiny bursts: the noise comes and goes every few milliseconds
    if (crackle && i % 64 === 0) gate = Math.random() < crackle ? 1 : 0.18
    samples[i] = (Math.random() * 2 - 1) * shape(i / length) * gate
  }
  return buffer
}

function play(audio: AudioContext, out: AudioNode, buffer: AudioBuffer, at: number, gain: number, filter: { type: BiquadFilterType; frequency: number; q?: number }) {
  const source = audio.createBufferSource()
  source.buffer = buffer
  const band = audio.createBiquadFilter()
  band.type = filter.type
  band.frequency.value = filter.frequency
  band.Q.value = filter.q ?? 0.8
  const level = audio.createGain()
  level.gain.value = gain
  source.connect(band).connect(level).connect(out)
  source.start(at)
}

export function playEatSound() {
  const volume = uiSoundVolume()
  if (volume <= 0 || typeof window === 'undefined' || typeof window.AudioContext !== 'function') return
  try {
    context ??= new AudioContext()
    const audio = context
    if (audio.state === 'suspended') void audio.resume()
    const start = audio.currentTime + 0.01
    const out = audio.createGain()
    out.gain.value = 0.55 * volume
    out.connect(audio.destination)

    // the pack torn open
    play(audio, out, noiseBuffer(audio, 0.2, (u) => Math.pow(1 - u, 1.5) * (0.6 + 0.4 * Math.sin(u * 40)), 0.45), start, 0.55, { type: 'highpass', frequency: 2600 })
    // bites, then chews: a crackle of crumbs over the jaw, each softer than the one before
    const bites = [0.28, 0.58, 0.84, 1.07, 1.28]
    bites.forEach((offset, n) => {
      const at = start + offset + (Math.random() - 0.5) * 0.03
      const strength = n === 0 ? 1 : Math.max(0.3, 0.85 - n * 0.14)
      const crunch = noiseBuffer(audio, 0.085 + Math.random() * 0.03, (u) => Math.pow(1 - u, n === 0 ? 2.2 : 3), n === 0 ? 0.55 : 0.4)
      play(audio, out, crunch, at, 0.9 * strength, { type: 'bandpass', frequency: (n === 0 ? 2900 : 2100) + Math.random() * 500, q: 0.9 })
      play(audio, out, crunch, at, 0.35 * strength, { type: 'highpass', frequency: 5200 })
      const jaw = noiseBuffer(audio, 0.07, (u) => Math.sin(Math.PI * Math.min(1, u * 3)) * Math.pow(1 - u, 2))
      play(audio, out, jaw, at + 0.005, 1.1 * strength, { type: 'lowpass', frequency: 190, q: 0.7 })
    })

    clearTimeout(rest)
    rest = setTimeout(() => { void context?.suspend().catch(() => {}) }, 3500)
  } catch { /* no sound device: the ration is still eaten */ }
}
