import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createRoom, view } from '../src/engine'
import { compileFile } from '../src/designFile'
import { projectMaking } from '../src/procession'
import { Routes, Workshop } from '../src/Studio'
import { bellWorld } from '../src/bellSet'
import { designTurn, openStudio } from '../src/studioAgent'
import { SCHOOLS } from '../src/world'
import { plan, rows } from './designer-fixture'

const schoolRows = () => SCHOOLS.flatMap((_, i) => rows(i))
const artist = () => ({
  ...openStudio(['Secret prompt'], 41),
  plan: structuredClone(plan),
  log: ['Secret note'],
  error: 'Secret feedback',
})

test('The waiting table sees public writing and playable rules, never traces, scenes or raw scripts', () => {
  const designer = artist()
  const opening = projectMaking({ step: 0, designer: openStudio(['Secret']) })
  assert.equal(opening.phase, 'world')
  assert.deepEqual(opening.pages, [])
  const writing = projectMaking({ step: 0, designer })
  assert.equal(writing.phase, 'cards')
  assert.equal(writing.name, plan.name)
  assert.equal(writing.pages.filter((p) => p.id.startsWith('pitch')).length, plan.concepts.length)
  assert.equal(writing.pages.find((p) => p.id === 'decision')!.text, plan.decision)
  assert.match(writing.pages.find((p) => p.id === 'rule')!.text, /draw a card/)
  assert.equal(writing.pages.filter((p) => p.id.startsWith('lane')).length, 10)
  designer.rows = rows(0)
  designer.rows[0] =
    'Deep Pearl Singer|3|Legendary Crab|2/3|Secret script|Secret scene|My song holds the reef.|ET'
  const chapter = projectMaking({ step: 0, designer })
  assert.match(chapter.progress, /24 of 120/)
  assert.equal(chapter.pages[0].title, 'Deep Pearl Singer')
  assert.equal(chapter.pages[0].school, 'Ember')
  assert.doesNotMatch(
    JSON.stringify(chapter),
    /Secret|\bscript\b|\brows\b|\bnano\b|\bid\b":"[0-9a-f-]{36}"/,
  )
  designer.rows[0] = designer.rows[0].replace('Deep Pearl Singer', 'Eldrazi')
  designer.plan.concepts = ['<img src=x>', 'https://example.invalid']
  designer.plan.decision = 'Someone@example.invalid'
  const rejected = projectMaking({ step: 0, designer })
  assert.doesNotMatch(JSON.stringify(rejected), /Eldrazi|img|example.invalid|Secret/)
})

test('Playtest progress counts the games actually completed at the last saved checkpoint', async () => {
  const designer = { ...artist(), rows: schoolRows() }
  assert.equal(projectMaking({ step: 0, designer }).phase, 'testing')
  await designTurn(
    designer,
    async () => ({ tool: 'playtest', note: 'Try these cards again.' }),
    [],
    undefined,
    8,
  )
  const ready = projectMaking({ step: 0, designer: JSON.parse(JSON.stringify(designer)) })
  assert.match(ready.progress, /8 duels across 1 draft/)
  assert.doesNotMatch(JSON.stringify(ready), /Try these cards again/)
})

test('A resumed illustration stage shows only saved artwork, with no samples, prompts or internal session identifiers', () => {
  const designer = { ...artist(), rows: schoolRows() }
  const proof = compileFile(designer).world!
  const sheet = { id: crypto.randomUUID(), tile: 3 }
  proof.cards[3].sheet = sheet
  proof.cards[3].subject = 'Secret art direction'
  proof.cards[5].sheet = { id: '../Secret', tile: -1 }
  const making = projectMaking({ step: 2, proof, designer, samples: ['Secret'] })
  assert.equal(making.phase, 'painting')
  assert.match(making.progress, /^1 card illustrated/)
  assert.deepEqual(making.pages[0].painting, sheet)
  assert.equal(making.pages[0].title, proof.cards[3].name)
  assert.doesNotMatch(JSON.stringify(making), /Secret/)
  const room = createRoom('REEF23', { id: 'singer', name: 'Singer' }, true)
  const html = renderToStaticMarkup(
    createElement(Workshop, {
      game: { version: 1, code: room.code, view: view(room, 'singer'), making },
    }),
  )
  assert.ok(html.includes('/api/paintings/' + sheet.id))
  assert.match(html, /Resume game/)
  assert.doesNotMatch(html, /Secret|<progress|Misty Step|Gemini/)
  assert.match(projectMaking({ step: 6, proof, designer }).progress, /Reviewing/)
  assert.match(projectMaking({ step: 6, proof, designer, retakes: [] }).progress, /lands and tokens/)
})

test('Set notes count new and archive art across cards, lands and tokens separately from credit', () => {
  const world = compileFile({ ...artist(), rows: schoolRows() }).world!
  const notes = (creditReleased = false) =>
    renderToStaticMarkup(createElement(Routes, { world, creditReleased }))
  assert.match(notes(true), /returned your set credit.*<details/)
  assert.match(notes(), /0 new · 128 from the archive/)
  const id = crypto.randomUUID()
  world.cards[0].sheet = { id, tile: 0 }
  world.extras![0].sheet = { id, tile: 1 }
  world.extras![5].sheet = { id, tile: 2 }
  assert.match(notes(), /3 new · 125 from the archive.*<\/summary>/)
  assert.doesNotMatch(notes(), /credit/)
  const published = renderToStaticMarkup(createElement(Routes, { world: bellWorld() }))
  assert.doesNotMatch(published, /Illustrations/)
})

test('Art gallery puts each new sheet first, retaining every earlier painting and the world notes', () => {
  const designer = { ...artist(), rows: schoolRows() }
  const proof = compileFile(designer).world!
  const first = crypto.randomUUID(),
    second = crypto.randomUUID()
  for (const [i, c] of proof.cards.slice(0, 48).entries()) {
    c.sheet = { id: i < 24 ? first : second, tile: i % 24 }
    c.subject = 'Secret scene'
  }
  proof.cards[21].subtype = 'Legendary Hero'
  proof.cards[45].subtype = 'Legendary Bard'
  proof.cards[48].sheet = { id: second, tile: 24 }
  proof.cards[49].sheet = { id: second, tile: 0.5 }
  const making = projectMaking({ step: 3, proof, designer })
  const scenes = making.pages.filter((p) => p.painting)
  assert.match(making.progress, /^48 cards illustrated/)
  assert.equal(scenes.length, 48)
  assert.equal(scenes[0].title, proof.cards[45].name)
  assert.deepEqual(scenes[0].painting, { id: second, tile: 21 })
  assert.deepEqual(scenes[24].painting, { id: first, tile: 21 })
  assert.equal(new Set(scenes.map((p) => p.id)).size, 48)
  assert.equal(making.pages.find((p) => p.id === 'lane-ET')!.title, 'Red & Blue')
  assert.equal(making.pages.find((p) => p.id === 'story')!.text, proof.lore)
  const room = createRoom('REEF23', { id: 'singer', name: 'Singer' }, true)
  const html = renderToStaticMarkup(
    createElement(Workshop, {
      game: { code: room.code, version: 3, view: view(room, 'singer'), making },
    }),
  )
  assert.match(html, /Art gallery/)
  assert.match(html, /Set notes/)
  assert.match(html, /Saved illustrations/)
  assert.match(html, /Choosing a point of view/)
  assert.match(html, /left:-300%;top:-300%/)
  assert.equal((html.match(/<img /g) ?? []).length, 6)
  assert.doesNotMatch(html, /Secret|Flux/)
  assert.ok(!html.includes(first), 'offscreen sheets are lazy')
})
