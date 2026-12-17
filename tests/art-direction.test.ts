import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compileFile } from '../src/designFile'
import { sheetPrompt, sheetCards, SHEET_COUNT, SHEET_CENTS } from '../src/gamemasterArt'
import { composition } from '../src/gamemasterScenes'
import { retakeDirections, selectRetakes } from '../src/artEditor'
import { advanceWork, type StudioEnv, type Work } from '../src/commission'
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

function familyEdition(mask: number) {
  const effects = ['bottle', 'summon', 'beast'].filter((_, i) => mask & (1 << i))
  const skipResource = mask & 1 ? 0 : 1
  const { world, issues } = compileFile({
    id: 'reefs',
    seed: 51,
    ideas: ['Underwater music'],
    plan: {
      ...plan,
      tokens: plan.tokens.slice(skipResource),
      tokenScenes: plan.tokenScenes.slice(skipResource),
      event: 'cards',
      reward: 'cards',
      hook: 'Will you sing alone or wait for the chorus?',
      families: [{ name: 'Verse', when: 'solo', condition: 'always', story: 'One voice carries.' }],
    },
    rows: SCHOOLS.flatMap((_, i) =>
      rows(i).map((row, k) => {
        const parts = row.split('|')
        parts[4] = ['m1:heal', 'm1:drain', ...effects.map((e) => 'die:' + e)][k] ?? 'Flying'
        return parts.join('|')
      }),
    ),
  })
  assert.deepEqual(issues, [])
  assert.ok(world)
  return world
}

test('Each combination of printed tokens shares the same six sheets and gives spare tiles to repaints', () => {
  assert.equal(SHEET_COUNT * SHEET_CENTS, 84)
  for (let mask = 0; mask < 8; mask++) {
    const w = familyEdition(mask)
    w.extras!.reverse()
    const tokens = [126, 127, 128].filter((_, i) => mask & (1 << i))
    const extras = [25, 50, 75, 100, 125, ...tokens]
    const all = Array.from({ length: SHEET_COUNT }, (_, i) => sheetCards(w, i)).flat()
    assert.equal(all.length, 125 + tokens.length)
    assert.equal(new Set(all.map((c) => c.illustration)).size, all.length)
    assert.deepEqual(
      sheetCards(w, 5).map((c) => c.bell),
      extras,
    )
    const slots = selectRetakes(w, [1, 1, 25, 126, ...w.cards.map((c) => c.bell)])
    assert.equal(slots.length, 24 - extras.length)
    const notes = retakeDirections(
      slots,
      slots.map((n) => [n, 'Use a fresh angle ' + n]),
    )
    for (const retakes of [[], slots.slice(0, 2), slots]) {
      const assigned = sheetCards(w, 5, retakes)
      assert.deepEqual(
        assigned.map((c) => c.bell),
        [...extras, ...retakes],
      )
      const cells = panels(sheetPrompt(w, 5, retakes, notes))
      assert.equal(cells.length, 24)
      assert.equal(new Set(cells.map((s) => s.split(': ')[0])).size, 24)
      assert.equal(cells.filter((s) => s.includes('Restage this action')).length, retakes.length)
      for (const [i, c] of assigned.entries()) {
        assert.ok(cells[i].includes(c.name + ' — ' + c.subject))
        if (i >= extras.length) assert.ok(cells[i].endsWith(notes[c.bell!]))
      }
      for (const [i, title] of plan.tokens.entries()) {
        const present = tokens.includes(126 + i)
        assert.equal(
          cells.some((s) => s.includes(title + ' — ' + plan.tokenScenes[i])),
          present,
        )
        assert.equal(
          cells.some((s) => s.includes(title)),
          present,
        )
      }
    }
  }
})

test('A resumed sixth sheet proofs and stores only assigned crops, keeping a lone high-numbered token', async () => {
  // Every tile has a distinct brightness. The final sixteen are only padding.
  const rgb = Uint8Array.from(
    { length: 60 * 40 * 3 },
    (_, j) => 11 * (Math.floor(j / 1800) * 6 + (Math.floor(j / 30) % 6)),
  )
  const env = {
    BELL_STUDIO_KEY: 'unused',
    DB: {
      prepare: () => ({
        bind: () => ({
          run: async () => ({ meta: { changes: 0 } }),
          first: async (key?: string) => (key === 'image' ? new ArrayBuffer(1) : { id: 'saved' }),
        }),
      }),
    },
    IMAGES: {
      input: () => ({
        transform: () => ({ output: async () => ({ response: () => new Response(rgb) }) }),
      }),
    },
  } as unknown as StudioEnv
  const work: Work = { step: 6, proof: familyEdition(4), painting: true, retakes: [1, 1, 25, 128, 31] }
  for (const [tile, card] of work.proof!.cards.entries())
    card.sheet = { id: 'prior' + Math.floor(tile / 24), tile: tile % 24 }
  const broken = structuredClone(work)
  const bad = {
    ...env,
    IMAGES: {
      input: () => ({
        transform: () => ({ output: async () => ({ response: () => new Response('invalid') }) }),
      }),
    } as unknown as ImagesBinding,
  }
  await assert.rejects(advanceWork(bad, 'ROOM', broken, []), /Invalid proof samples/)
  assert.ok(broken.proof!.extras!.every((c) => !c.sheet))
  const world = await advanceWork(env, 'ROOM', work, [])
  assert.ok(world)
  assert.equal(work.samples!.length, 8)
  const assigned = [...world.cards, ...world.extras!].filter((c) => c.sheet?.id === 'saved')
  assert.deepEqual(
    assigned.sort((a, b) => a.sheet!.tile - b.sheet!.tile).map((c) => [c.bell, c.sheet!.tile]),
    [25, 50, 75, 100, 125, 128, 1, 31].map((n, i) => [n, i]),
  )
})

test('Only family editions may omit tokens and every edition still needs five distinct lands', () => {
  const legacy = commissioned(29)
  legacy.extras!.pop()
  assert.throws(() => sheetCards(legacy, 5), /Incomplete edition/)
  const w = familyEdition(7)
  w.extras!.shift()
  assert.throws(() => sheetPrompt(w, 0), /Incomplete edition/)
  const invalid = familyEdition(4)
  invalid.extras!.at(-1)!.bell = 129
  assert.throws(() => sheetPrompt(invalid, 5), /Incomplete edition/)
})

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

test('Five distinct hands each illustrate every color with 24 different views, then a sixth paints extras and retakes', () => {
  const sets = new Set<string>()
  for (const seed of [0, 1, 19, 2345, 0xffffffff]) {
    const w = commissioned(seed)
    const briefs = w.design!.illustrators!
    assert.equal(new Set(briefs).size, 6)
    sets.add(briefs.join())
    const assigned = new Set<number>()
    for (let sheet = 0; sheet < 6; sheet++) {
      const prompt = sheetPrompt(w, sheet, [37])
      for (const [i, brief] of briefs.entries()) assert.equal(prompt.includes(brief), i === sheet)
      const cards = sheetCards(w, sheet)
      assert.deepEqual(
        sheetCards(JSON.parse(JSON.stringify(w)), sheet).map((c) => c.id),
        cards.map((c) => c.id),
      )
      if (sheet === 5) continue
      assert.equal(cards.length, 24)
      assert.equal(new Set(cards.map((c) => composition(c.bell!, seed))).size, 24)
      for (const school of SCHOOLS)
        assert.ok([4, 5].includes(cards.filter((c) => c.school === school).length))
      for (const card of cards) assigned.add(card.bell!)
    }
    assert.equal(assigned.size, 120)
    w.design!.illustrators!.pop()
    assert.throws(() => sheetPrompt(w, 0), /Missing assigned illustrator/)
    delete w.design!.illustrators
    for (let i = 0; i < 5; i++) assert.deepEqual(sheetCards(w, i), w.cards.slice(24 * i, 24 * i + 24))
  }
  assert.ok(sets.size > 1)
})
