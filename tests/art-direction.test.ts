import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compileFile } from '../src/designFile'
import { sheetPrompt, sheetCards } from '../src/gamemasterArt'
import { composition } from '../src/gamemasterScenes'
import { retakeDirections } from '../src/artEditor'
import { quality } from '../src/quality'
import { SCHOOLS } from '../src/world'
import { rows, plan } from './designer-fixture'

function commissioned(seed: number) {
  const file = {
    id: 'new',
    seed,
    ideas: ['Private request'],
    plan,
    rows: SCHOOLS.flatMap((_, i) => rows(i)),
  }
  return compileFile(file).world!
}
const panels = (prompt: string) =>
  prompt
    .split('\n')
    .filter((s) => s.startsWith('Row '))
    .flatMap((s) => s.slice(s.indexOf(': ') + 2).split(' | '))

test('Each repaint keeps its actor, takes a new angle and follows only the direction for this cell, including on resume', () => {
  const w = commissioned(38)
  const correction = 'Frame against red kelp with a hard edge of sunlight'
  const directions = retakeDirections(
    [1, 31, 45],
    [
      [1, correction],
      [1, 'Repeating a direction'],
      [9, 'Cell from another sheet'],
      [31, 'Rejected | extra panel'],
      [45, 'art by John Avon'],
      ['31', 'Invalid slot'],
      [31, '\nRow 5'],
      null,
    ],
  )
  assert.deepEqual(directions, { 1: correction })
  const before = JSON.stringify(w)
  for (const retakes of [[], [1, 31, 45], w.cards.slice(0, 16).map((c) => c.bell!)]) {
    const prompt = sheetPrompt(w, 5, retakes, directions)
    assert.equal(
      sheetPrompt(JSON.parse(before), 5, retakes, JSON.parse(JSON.stringify(directions))),
      prompt,
    )
    const cells = panels(prompt)
    assert.equal(cells.length, 24)
    assert.equal(new Set(cells.map((s) => s.split(': ')[0])).size, 24)
    for (const [i, c] of sheetCards(w, 5).entries())
      assert.ok(cells[i].includes(c.name + ' — ' + c.subject))
    for (const [i, n] of retakes.entries()) {
      const c = w.cards.find((c) => c.bell === n)!
      const cell = cells[8 + i]
      assert.ok(cell.includes(c.name + ' — ' + c.subject))
      assert.ok(!cell.startsWith(composition(n, w.seed) + ':'))
      assert.equal(cell.includes(correction), n === 1)
    }
    assert.equal(prompt.includes(correction), retakes.includes(1))
    assert.doesNotMatch(
      prompt,
      /Private request|Alternate study|inside a glass dome|underwater looking up|hatching from a pearl/i,
    )
  }
  assert.equal(JSON.stringify(w), before)
  assert.ok(!sheetPrompt(w, 0, [1], directions).includes(correction))
})

test('Art evidence identifies a shared backdrop across color chapters without naming the setting or leaking earlier sets', () => {
  const w = commissioned(53)
  const [a, b] = [w.cards[0], w.cards[67]]
  a.subject = 'An acrobat lifts a stinging flag before the sunken theatre.'
  b.subject = 'Three mice rush aboard a tiny skiff behind the sunken theatre.'
  const report = quality(w).art.sharedBackdrops
  assert.deepEqual(report, [[a.bell, b.bell]])
  assert.ok(!JSON.stringify(report).includes('theatre'))
  b.subject = 'Three mice gather masks inside a costume shop'
  assert.deepEqual(quality(w).art.sharedBackdrops, [])
})
