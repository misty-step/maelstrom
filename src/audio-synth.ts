// Small physical textures made from filtered noise and damped resonators.
// The same PCM generator drives playback and the headless metering tests.
export const SAMPLE_RATE = 24000
export const cues = {
  hover: [0.088, 0.028],
  click: [0.126, 0.085],
  open: [0.31, 0.084],
  close: [0.22, 0.072],
  type: [0.06, 0.033],
  soft: [0.18, 0.074],
  pick: [0.46, 0.16],
  turn: [0.5, 0.115],
  reveal: [1.45, 0.172],
  cast: [0.83, 0.177],
  clash: [0.45, 0.21],
  win: [1.8, 0.205],
  loss: [1.49, 0.16],
  deal: [0.55, 0.135],
  land: [0.52, 0.16],
  surge: [0.48, 0.138],
  rush: [0.38, 0.15],
  heal: [0.72, 0.131],
  hour: [0.77, 0.14],
  brace: [0.42, 0.164],
  shield: [0.86, 0.17],
  hurt: [0.4, 0.17],
  fall: [0.72, 0.141],
  draw: [0.26, 0.106],
  error: [0.37, 0.104],
} as const
export type Cue = keyof typeof cues
export function varies(key: Cue) {
  return key === 'hover' || key === 'click' || key === 'type' || key === 'draw'
}
const notes: Partial<Record<Cue, number[]>> = {
  reveal: [220, 330, 440, 554.37, 659.25, 880],
  win: [293.66, 440, 587, 740, 880, 1175],
  loss: [392, 329.63, 293.66, 220],
  turn: [330, 440],
  pick: [587, 880],
  shield: [880, 1318.5, 1760],
  cast: [293.66, 440, 880],
  land: [196, 392],
  surge: [392, 587, 784],
  heal: [440, 554, 659, 880],
  hour: [1046, 1318, 2093],
  error: [277, 220],
  fall: [220, 146.83],
  open: [440],
  close: [329.63],
  soft: [587],
}
const tau = Math.PI * 2
export function renderCue(key: Cue, sampleRate = SAMPLE_RATE, variant = 0) {
  const [duration, level] = cues[key]
  const samples = new Float32Array(Math.ceil(sampleRate * duration))
  const variation = 1 + ((variant % 5) - 2) * 0.019
  let seed = 5921 + variant * 121,
    peak = 0.0001
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
  function stroke(start: number, length: number, gain: number, softness: number, sharpness: number) {
    let lo = 0,
      mid = 0,
      silk = 0
    const from = Math.round(start * sampleRate),
      size = Math.round(length * sampleRate)
    for (let i = 0; i < size && from + i < samples.length; i++) {
      const x = i / size,
        s = noise()
      lo += softness * (s - lo)
      mid += sharpness * (s - mid)
      silk += 0.43 * (mid - lo - silk)
      const rub = Math.sin(Math.PI * Math.sqrt(x)) ** 2
      const fibre = 0.7 + 0.17 * Math.sin(14 * x + 0.4) + 0.14 * Math.sin(48 * x)
      samples[from + i] += silk * gain * rub * fibre * 0.35
    }
  }
  function ring(start: number, freq: number, decay: number, gain: number, glide = 0, attack = 0.002) {
    const from = Math.round(start * sampleRate),
      size = Math.min(samples.length - from, Math.ceil(sampleRate * decay * 7))
    let phase = 0
    for (let i = 0; i < size; i++) {
      const t = i / sampleRate
      phase += (tau * (freq + glide * Math.exp(-t / 0.043))) / sampleRate
      samples[from + i] += gain * Math.min(1, t / attack) * Math.exp(-t / decay) * Math.sin(phase)
    }
  }
  function tap(at: number, hz: number, gain: number) {
    ring(at, hz * variation, 0.013, gain, 32, 0.0008)
    ring(at + 0.001, hz * 2.41 * variation, 0.007, gain * 0.42, 170, 0.0006)
    stroke(at, 0.023, gain, 0.16, 0.92)
  }
  switch (key) {
    case 'hover':
      stroke(0, 0.075, 1, 0.09, 0.51)
      tap(0.008, 544, 0.17)
      break
    case 'type':
      tap(0, 643, 0.3)
      stroke(0.01, 0.034, 0.45, 0.17, 0.56)
      break
    case 'click':
      tap(0, 355, 0.68)
      tap(0.025, 612, 0.24)
      stroke(0.003, 0.083, 0.47, 0.044, 0.43)
      break
    case 'deal':
      for (let i = 0; i < 5; i++) {
        stroke(0.071 * i, 0.137, 0.57, 0.055, 0.3)
        tap(0.071 * i + 0.049, [294, 330, 392, 440, 494][i], 0.15)
      }
      break
    case 'draw':
      stroke(0, 0.235, 0.95, 0.025, 0.26)
      tap(0.137, 389, 0.145)
      break
    case 'fall':
      stroke(0, 0.42, 1, 0.012, 0.14)
      tap(0.089, 125, 0.55)
      break
    case 'rush':
      stroke(0, 0.315, 0.97, 0.028, 0.32)
      stroke(0.075, 0.196, 0.74, 0.09, 0.67)
      ring(0.105, 83, 0.059, 0.35, 71, 0.04)
      break
    case 'brace':
      tap(0, 244, 0.55)
      tap(0.067, 386, 0.51)
      ring(0.068, 122, 0.078, 0.39, 51)
      ring(0.074, 619, 0.086, 0.16)
      break
    case 'surge':
      stroke(0, 0.29, 0.65, 0.039, 0.26)
      ring(0, 587, 0.13, 0.16, -294, 0.018)
      break
    case 'hour':
      tap(0, 854, 0.18)
      tap(0.13, 1673, 0.14)
      stroke(0.03, 0.34, 0.26, 0.48, 0.9)
      break
    case 'clash':
    case 'hurt':
      stroke(0, 0.24, 1, 0.023, 0.43)
      ring(0.017, key === 'clash' ? 72 : 87, 0.071, 0.64, 165)
      tap(0.029, 201, 0.43)
      if (key === 'clash') tap(0.078, 563, 0.34)
      break
    case 'shield':
      stroke(0, 0.15, 0.8, 0.3, 0.94)
      tap(0.009, 1720, 0.21)
      break
    case 'land':
      tap(0, 133, 0.56)
      stroke(0.006, 0.23, 0.91, 0.046, 0.23)
      break
    case 'pick':
      tap(0, 309, 0.54)
      stroke(0.009, 0.171, 0.95, 0.083, 0.6)
      break
    case 'cast':
    case 'reveal':
      stroke(0, 0.5, 0.83, 0.01, 0.17)
      stroke(0.086, 0.45, 0.42, 0.033, 0.44)
      ring(0.057, 110, 0.204, 0.12, 54, 0.054)
      break
    case 'open':
    case 'close':
      stroke(0, 0.19, 0.73, 0.025, 0.35)
      tap(key === 'open' ? 0.024 : 0.088, 296, 0.15)
      break
    default:
      stroke(0, 0.089, 0.35, 0.062, 0.46)
  }
  const tones = notes[key] ?? []
  const long = key === 'win' || key === 'reveal' || key === 'loss'
  tones.forEach((hz, i) => {
    const at = (long ? 0.035 : 0.012) + i * (long ? 0.121 : 0.052)
    const gain = key === 'pick' || key === 'land' || key === 'fall' ? 0.135 : long ? 0.2 : 0.159
    const decay = long ? 0.26 : Math.min(0.15, duration / 4)
    ring(at, hz, decay, gain, 0, long ? 0.024 : 0.009)
    ring(at + 0.004, hz * 2.003, decay * 0.66, gain * 0.24, 0, 0.006)
    ring(at + 0.009, hz * 3.014, decay * 0.37, gain * 0.12)
  })
  for (let i = 0; i < samples.length; i++) {
    samples[i] *= Math.min(1, (samples.length - 1 - i) / (0.025 * sampleRate))
    peak = Math.max(peak, Math.abs(samples[i]))
  }
  for (let i = 0; i < samples.length; i++) samples[i] *= level / peak
  return samples
}
