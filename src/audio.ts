import { SAMPLE_RATE, varies, type Cue } from './audio-synth'
export { renderCue, type Cue } from './audio-synth'

let ctx: AudioContext | undefined,
  master: GainNode | undefined,
  enabled = true
const buffers = new Map<string, AudioBuffer>()
const active = new Set<AudioBufferSourceNode>()
const pending = new Map<string, { pan: number; at: number }>()
let started = false,
  attempts = 0

// AudioBuffer can be populated before the first gesture. Neither an audio
// context nor expensive waveform generation is needed for this step.
function prepareSounds() {
  if (
    started ||
    attempts >= 2 ||
    !enabled ||
    !globalThis.AudioContext ||
    !globalThis.Worker ||
    !globalThis.AudioBuffer
  )
    return
  try {
    attempts++
    const worker = new Worker(new URL('./audio-worker.ts', import.meta.url), { type: 'module' })
    started = true
    worker.onmessage = ({ data }: MessageEvent<{ id: string; pcm: Float32Array }>) => {
      const { id, pcm } = data
      const buffer = new AudioBuffer({ length: pcm.length, numberOfChannels: 1, sampleRate: SAMPLE_RATE })
      buffer.getChannelData(0).set(pcm)
      buffers.set(id, buffer)
      const waiting = pending.get(id)
      if (waiting) {
        pending.delete(id)
        // Don't replay stale taps if the initial worker download was slow.
        if (ctx && waiting.at >= ctx.currentTime - 0.12) play(buffer, waiting.pan, waiting.at)
      }
    }
    // Allow one retry on the next gesture if startup raced a slow connection.
    worker.onerror = () => {
      pending.clear()
      started = false
    }
  } catch {
    // Restrictive browser settings may disable workers. Keep controls responsive.
  }
}

try {
  if (typeof window !== 'undefined') enabled = window.localStorage.getItem('wild-sound') !== 'off'
} catch {}
export function soundOn() {
  return enabled
}
export function awaken() {
  if (!enabled || !globalThis.AudioContext) return
  if (!started) prepareSounds()
  try {
    if (!ctx) {
      ctx = new AudioContext({ latencyHint: 'interactive' })
      master = ctx.createGain()
      master.gain.value = 0.73
      master.connect(ctx.destination)
    }
    if (ctx.state === 'suspended' || String(ctx.state) === 'interrupted')
      void ctx.resume().catch(() => {})
  } catch {}
}
export function toggleAudio() {
  enabled = !enabled
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem('wild-sound', enabled ? 'on' : 'off')
  } catch {}
  if (enabled) {
    awaken()
    chime('open')
  } else {
    for (const sound of active)
      try {
        sound.stop()
      } catch {}
    pending.clear()
    active.clear()
    void ctx?.suspend().catch(() => {})
  }
  return enabled
}
let lastHover = -Infinity,
  roll = 0
export function chime(key: Cue = 'soft', pan = 0, delay = 0) {
  if (!enabled) return
  const a = ctx
  if (!a || !master || a.state === 'closed') return
  if (key === 'hover') {
    if (a.currentTime - lastHover < 0.04 || a.state !== 'running') return
    lastHover = a.currentTime
  }
  const variant = varies(key) ? ++roll % 5 : 2
  const id = key + variant
  const buffer = buffers.get(id) ?? buffers.get(key + 2)
  const at = a.currentTime + delay
  if (buffer) play(buffer, pan, at)
  else if (started) pending.set(id, { pan, at })
}

function play(buffer: AudioBuffer, pan: number, at: number) {
  const a = ctx
  if (!enabled || !a || !master || a.state === 'closed') return
  try {
    const source = a.createBufferSource()
    source.buffer = buffer
    if (pan && a.createStereoPanner) {
      const stereo = a.createStereoPanner()
      stereo.pan.value = Math.max(-0.45, Math.min(0.45, pan))
      source.connect(stereo).connect(master)
    } else source.connect(master)
    if (active.size >= 12) {
      const oldest = active.values().next().value!
      active.delete(oldest)
      oldest.stop()
    }
    active.add(source)
    source.onended = () => active.delete(source)
    source.start(Math.max(a.currentTime, at))
  } catch {}
}

// Delegation includes controls mounted inside native dialogs and card galleries.
// Sound can start after the first gesture, even on touch-only devices.
export function listenForAudio() {
  prepareSounds()
  const control = (target: EventTarget | null) =>
    target instanceof Element
      ? target.closest('button:not(:disabled),summary,input,textarea,select,a[href],[role=button]')
      : null
  const location = (x: number) => (window.innerWidth ? (x / window.innerWidth - 0.5) * 0.88 : 0)
  function hover(e: PointerEvent) {
    if (e.pointerType !== 'mouse' || e.buttons || !ctx) return
    const el = control(e.target)
    if (el && !(e.relatedTarget instanceof Node && el.contains(e.relatedTarget)))
      chime('hover', location(e.clientX))
  }
  function focus(e: FocusEvent) {
    if (control(e.target)?.matches(':focus-visible')) chime('hover')
  }
  function contact(e: MouseEvent) {
    if (!control(e.target)) return
    awaken()
    chime('click', e.detail ? location(e.clientX) : 0)
  }
  function onInput(e: Event) {
    if (control(e.target)) chime('type')
  }
  document.addEventListener('pointerdown', awaken, true)
  document.addEventListener('keydown', awaken, true)
  document.addEventListener('pointerover', hover, true)
  document.addEventListener('focusin', focus, true)
  document.addEventListener('click', contact, true)
  document.addEventListener('input', onInput, true)
  return () => {
    document.removeEventListener('pointerdown', awaken, true)
    document.removeEventListener('keydown', awaken, true)
    document.removeEventListener('pointerover', hover, true)
    document.removeEventListener('focusin', focus, true)
    document.removeEventListener('click', contact, true)
    document.removeEventListener('input', onInput, true)
  }
}

import { scoreFor } from './score'

// A short call and answer with long rests. Keep the voice below action cues.
// Schedule only one bar at a time so hidden pages cannot accrue a backlog.
export function scoreTable(title: string, rule: string, duel: boolean) {
  if (typeof window === 'undefined' || !title || !enabled) return
  const score = scoreFor(title, rule)
  const beat = 60 / (score.tempo + (duel ? 15 : 0))
  let bus: GainNode | undefined,
    timer = 0,
    bar = 0
  function silence() {
    window.clearTimeout(timer)
    if (bus && ctx) {
      const old = bus
      old.gain.setTargetAtTime(0, ctx.currentTime, 0.035)
      window.setTimeout(() => old.disconnect(), 220)
    }
    bus = undefined
  }
  function playBar() {
    window.clearTimeout(timer)
    if (document.hidden || !enabled) return
    const a = ctx
    if (!a || a.state !== 'running' || !master) {
      timer = window.setTimeout(playBar, 650)
      return
    }
    if (!bus) {
      bus = a.createGain()
      bus.gain.value = 0.55
      bus.connect(master)
    }
    const voice = bus
    const sound = (hz: number, at: number, length: number, peak: number, rise: number) => {
      const t = a.currentTime + 0.05 + at * beat,
        note = a.createOscillator(),
        amp = a.createGain()
      note.frequency.value = hz
      amp.gain.setValueAtTime(0.0001, t)
      amp.gain.exponentialRampToValueAtTime(peak, t + rise)
      amp.gain.exponentialRampToValueAtTime(0.0001, t + length * beat)
      note.connect(amp).connect(voice)
      note.start(t)
      note.stop(t + length * beat + 0.05)
    }
    const n = bar++ % 8
    if (n % 4 !== 3) {
      const root = score.root * 2 ** ([0, 7, score.echo, 0, 0, -5, 0, 0][n] / 12)
      sound(root, 0, 5, 0.051, 0.62)
      sound(root * 1.501, 0.18, 4.3, 0.021, 0.83)
      for (const i of [0, 1, 2]) {
        const t = (n % 2 ? 1 : 0) + i * (n % 2 ? 1 : 1.5)
        const hz = score.root * 2 ** (score.melody[(n * 3 + i) % 6] / 12) * (n > 3 ? 4 : 2)
        sound(hz, t, 2.9, 0.027, 0.034)
        sound(hz * score.overtone, t, 1.34, 0.008, 0.015)
      }
    }
    timer = window.setTimeout(playBar, 4000 * beat)
  }
  const visibility = () => {
    if (document.hidden) silence()
    else playBar()
  }
  document.addEventListener('visibilitychange', visibility)
  playBar()
  return () => {
    document.removeEventListener('visibilitychange', visibility)
    silence()
  }
}
