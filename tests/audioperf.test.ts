import assert from 'node:assert/strict'
import test from 'node:test'
import { once } from 'node:events'
import { Worker as Thread } from 'node:worker_threads'
import { awaken, chime, listenForAudio, toggleAudio } from '../src/audio'
import { type Cue, cues, renderCue, SAMPLE_RATE } from '../src/audio-synth'

test('Audio preparation runs off-thread once and input only schedules the prepared waveforms', async (t) => {
  // Run the actual module worker with a bridge to Node's transferable message port.
  let thread!: Thread
  let workers = 0
  const sent = new Map<string, Float32Array>()
  class Worker {
    onmessage!: (event: { data: { id: string; pcm: Float32Array } }) => void
    constructor(url: URL) {
      workers++
      thread = new Thread(
        `
        const { parentPort, workerData } = require('node:worker_threads')
        globalThis.self = {
          postMessage: (data, options) => parentPort.postMessage(data, options.transfer),
          close: () => parentPort.close()
        }
        import('tsx/esm/api').then(({ tsImport }) => tsImport(workerData, workerData))
      `,
        { eval: true, execArgv: [], workerData: url.href },
      )
      thread.on('message', (data) => {
        sent.set(data.id, data.pcm)
        this.onmessage({ data })
      })
    }
  }
  const starts: number[] = []
  let stops = 0,
    contexts = 0,
    allocations = 0
  const pan = { value: 0 }
  const gain = { value: 0 }
  let now = 1
  // Only the Web Audio output device is substituted in this test.
  class AudioBuffer {
    samples: Float32Array
    constructor({ length }: { length: number }) {
      allocations++
      this.samples = new Float32Array(length)
    }
    getChannelData() {
      return this.samples
    }
  }
  class AudioContext {
    constructor() {
      contexts++
    }
    get currentTime() {
      return now
    }
    state = 'running'
    createGain() {
      return { gain, connect() {} }
    }
    createStereoPanner() {
      return { pan, connect() {} }
    }
    createBufferSource() {
      return {
        connect(node: unknown) {
          return node
        },
        start(at: number) {
          starts.push(at)
        },
        stop() {
          stops++
        },
      }
    }
    async suspend() {}
  }
  Object.assign(globalThis, { Worker, AudioBuffer, AudioContext, document: new EventTarget() })
  t.after(() => {
    for (const key of ['Worker', 'AudioBuffer', 'AudioContext', 'document'])
      Reflect.deleteProperty(globalThis, key)
  })
  const stopListening = listenForAudio()
  assert.equal(contexts, 0)
  const done = once(thread, 'exit')
  awaken()
  chime('click', 0.8)
  chime('turn', 0, 0.3)
  assert.equal(starts.length, 0)
  assert.equal(allocations, 0)
  assert.deepEqual(await done, [0])
  assert.equal(workers, 1)
  assert.equal(gain.value, 0.73)
  assert.equal(pan.value, 0.45)
  assert.deepEqual(starts, [1, 1.3])
  assert.equal(sent.size, 36)
  assert.equal(allocations, 36)

  const keys = Object.keys(cues) as Cue[]
  const before = performance.now()
  for (const [id, pcm] of sent) {
    const key = id.slice(0, -1) as Cue
    assert.deepEqual(pcm, renderCue(key, SAMPLE_RATE, Number(id.at(-1))))
  }
  const renderMs = performance.now() - before
  const after = performance.now()
  for (const key of keys) {
    now += 0.05
    chime(key)
  }
  t.diagnostic(
    'Render and verify 36 variants in ' +
      renderMs.toFixed(2) +
      ' ms. Schedule all 20 cues with test output in ' +
      (performance.now() - after).toFixed(3) +
      ' ms.',
  )
  assert.equal(starts.length, 2 + keys.length)
  assert.equal(allocations, 36)
  assert.equal(starts.length - stops, 12)
  assert.equal(toggleAudio(), false)
  chime('reveal')
  assert.equal(starts.length, stops)
  assert.equal(toggleAudio(), true)
  assert.equal(starts.length, stops + 1)
  assert.equal(workers, 1)
  stopListening()
})
