import test from 'node:test'
import assert from 'node:assert/strict'
import { previewIntent, previewPosition } from '../src/preview'

test('Crossing a pack skips flyovers and keeps one preview open between settled cards', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const shown: (number | null)[] = []
  const preview = previewIntent<number>((slot) => shown.push(slot))
  const tick = (ms: number) => t.mock.timers.tick(ms)
  for (let i = 0; i < 15; i++) {
    preview.enter(i)
    tick(20)
    preview.leave(i)
  }
  tick(200)
  assert.deepEqual(shown, [])
  preview.enter(1)
  tick(160)
  preview.leave(1)
  tick(20)
  preview.enter(2)
  tick(50)
  preview.leave(2)
  tick(35)
  preview.enter(2)
  tick(200)
  assert.deepEqual(shown, [1, 2])
  preview.leave(2)
  tick(100)
  assert.deepEqual(shown, [1, 2, null])
})

test('Focus is immediate. Closing, scrolling or unmounting a pack cancels stale previews.', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const seen: (string | null)[] = []
  const preview = previewIntent<string>((slot) => seen.push(slot))
  preview.enter('before')
  preview.enter('keyboard', true)
  assert.deepEqual(seen, ['keyboard'])
  preview.remove('before')
  preview.dismiss()
  preview.enter('pending')
  preview.remove('pending')
  t.mock.timers.tick(300)
  assert.deepEqual(seen, ['keyboard', null])
  preview.enter('next', true)
  preview.remove('next')
  assert.deepEqual(seen, ['keyboard', null, 'next', null])
})

test('Rules sit beside the stationary card when possible and remain inside the viewport', () => {
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [390, 844],
    [844, 390],
    [320, 568],
  ]) {
    for (const left of [0, 100, width / 2 - 70, width - 140]) {
      for (const top of [0, 205, height - 205]) {
        const r = { left, top, right: left + 140, bottom: top + 196 }
        const p = previewPosition(r, width, height)
        const w = Math.min(304, width - 24)
        const h = Math.min(344, height - 24)
        assert.ok(p.left >= 12 && p.left + w <= width - 12)
        assert.ok(p.top >= 12 && p.top + h <= height - 12)
        if (width >= 844) assert.ok(p.left >= r.right + 12 || p.left + w <= left - 12)
      }
    }
  }
})
