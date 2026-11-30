import { uiSoundVolume } from '../shared/uiSound'

/**
 * The remote's buttons click like a real switch, not like the app's buttons (owner, 26.11.2026: «с таким небольшим щелчком.
 * Чик-чик… соответствует звуку кнопки механической»; then: «тише в 2 раза и измени его. Должен быть механический щелчок»):
 * made here, not a file — the metal leaf inside snapping over (a tick of a few milliseconds ringing briefly high up, twice
 * on the way down: the leaf, then the stop), the plastic housing answering short and low. Down is the fuller click, up the
 * lighter one. Half the level it had; it follows Settings → «Громкость щелчков»; at 0 nothing plays. The sound device rests
 * between clicks.
 */
let context: AudioContext | null = null
let rest: ReturnType<typeof setTimeout> | undefined

function tick(audio: AudioContext, out: AudioNode, at: number, ring: number, level: number) {
  // an impulse with a breath of noise, through a narrow resonance: the leaf's ring
  const length = Math.floor(audio.sampleRate * 0.012)
  const buffer = audio.createBuffer(1, length, audio.sampleRate)
  const samples = buffer.getChannelData(0)
  samples[0] = 1
  samples[1] = -0.7
  for (let i = 2; i < length; i += 1) samples[i] = (Math.random() * 2 - 1) * Math.exp(-i / (audio.sampleRate * 0.0009))
  const source = audio.createBufferSource()
  source.buffer = buffer
  const leaf = audio.createBiquadFilter()
  leaf.type = 'bandpass'
  leaf.frequency.value = ring
  leaf.Q.value = 9
  const housing = audio.createBiquadFilter()
  housing.type = 'bandpass'
  housing.frequency.value = ring * 0.42
  housing.Q.value = 4
  const leafLevel = audio.createGain()
  leafLevel.gain.value = level * 2.4
  const housingLevel = audio.createGain()
  housingLevel.gain.value = level * 1.3
  source.connect(leaf).connect(leafLevel).connect(out)
  source.connect(housing).connect(housingLevel).connect(out)
  source.start(at)
}

export function playSwitchClick(kind: 'down' | 'up') {
  const volume = uiSoundVolume()
  if (volume <= 0 || typeof window === 'undefined' || typeof window.AudioContext !== 'function') return
  try {
    context ??= new AudioContext()
    const audio = context
    if (audio.state === 'suspended') void audio.resume()
    const at = audio.currentTime + 0.003
    const out = audio.createGain()
    out.gain.value = 0.42 * volume
    out.connect(audio.destination)
    if (kind === 'down') {
      tick(audio, out, at, 4700, 1)
      tick(audio, out, at + 0.0065, 3900, 0.55)
    } else {
      tick(audio, out, at, 6100, 0.62)
    }
    // the body, short and low
    const body = audio.createOscillator()
    body.type = 'sine'
    body.frequency.setValueAtTime(kind === 'down' ? 150 : 190, at)
    body.frequency.exponentialRampToValueAtTime(90, at + 0.018)
    const bodyLevel = audio.createGain()
    bodyLevel.gain.setValueAtTime(kind === 'down' ? 0.28 : 0.12, at)
    bodyLevel.gain.exponentialRampToValueAtTime(0.0005, at + 0.024)
    body.connect(bodyLevel).connect(out)
    body.start(at)
    body.stop(at + 0.03)

    clearTimeout(rest)
    rest = setTimeout(() => { void context?.suspend().catch(() => {}) }, 3000)
  } catch { /* no sound device: the press is still seen */ }
}
