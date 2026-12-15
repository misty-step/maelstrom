import { cues, renderCue, SAMPLE_RATE, varies, type Cue } from './audio-synth'

// Send the tactile controls first. Each transfer hands off the backing memory
// and lets an early gesture play without waiting for the longer musical cues.
for (const key of Object.keys(cues) as Cue[]) {
  for (const variant of varies(key) ? [2, 1, 3, 4, 0] : [2]) {
    const pcm = renderCue(key, SAMPLE_RATE, variant)
    self.postMessage({ id: key + variant, pcm }, { transfer: [pcm.buffer] })
  }
}
self.close()
