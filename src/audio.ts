let context: AudioContext | undefined
let enabled = true
try {
  if (typeof window !== 'undefined') enabled = globalThis.localStorage?.getItem('wild-sound') !== 'off'
} catch {}
export function soundOn() {
  return enabled
}
export function toggleAudio() {
  enabled = !enabled
  try {
    localStorage.setItem('wild-sound', enabled ? 'on' : 'off')
  } catch {}
  if (enabled) chime('reveal')
  else void context?.suspend().catch(() => {})
  return enabled
}
export function awaken() {
  if (!enabled || !globalThis.AudioContext) return
  try {
    context ??= new AudioContext()
    if (context.state === 'suspended') void context.resume().catch(() => {})
  } catch {}
}
const chords = {
  soft: [392, 587],
  pick: [523, 784, 1047],
  turn: [220, 330],
  reveal: [196, 294, 392, 494, 587, 784],
  cast: [330, 494, 660],
  clash: [130, 98, 65],
  win: [262, 392, 523, 659, 784, 1047],
  loss: [392, 330, 220],
}
export function chime(key: keyof typeof chords = 'soft') {
  awaken()
  const a = context
  if (!a || !enabled || a.state !== 'running') return
  const long = key === 'reveal' || key === 'win' || key === 'loss',
    hit = key === 'clash'
  chords[key].forEach((note, i) => {
    const t = a.currentTime + i * (long ? 0.115 : 0.044)
    for (const h of [1, 2.002, 3.01]) {
      const osc = a.createOscillator(),
        gain = a.createGain()
      osc.type = hit ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(note * h, t)
      if (hit) osc.frequency.exponentialRampToValueAtTime(note * h * 0.38, t + 0.17)
      gain.gain.setValueAtTime(0.00001, t)
      gain.gain.exponentialRampToValueAtTime(
        (hit ? 0.11 : key === 'soft' ? 0.022 : 0.053) / (h * h),
        t + 0.009,
      )
      gain.gain.exponentialRampToValueAtTime(0.00001, t + (long ? 1.9 : hit ? 0.38 : 0.67) / Math.sqrt(h))
      osc.connect(gain).connect(a.destination)
      osc.start(t)
      osc.stop(t + 2)
    }
  })
}
