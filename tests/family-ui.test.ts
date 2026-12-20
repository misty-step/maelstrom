import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { beginBell } from '../src/bell'
import { Game } from '../src/bell/runtime'
import { applyScript } from '../src/bell/script'
import { bankHelp, ruleLabel } from '../src/bell/words'
import { bellWorld } from '../src/bellSet'
import { BellTable } from '../src/BellTable'
import { ManaGuide } from '../src/BellPieces'
import { createRoom, view } from '../src/engine'
import { projectMaking } from '../src/procession'
import { browse, indexSet, SetLibrary } from '../src/SetLibrary'
import { readEdition } from '../src/originality'
import { Routes, TokenGuide } from '../src/Studio'
import { openStudio } from '../src/studioAgent'
import { CardContext, CardInspection, Rule } from '../src/ui'
import { plan } from './designer-fixture'

const families = [
  { name: 'Quiet Hour', when: 'solo', condition: 'always', story: 'One voice carries up the gorge.' },
  { name: 'Last Chorus', when: 'block', condition: 'behind', story: 'A wounded choir sings louder.' },
]
const hook = 'Do you send one singer or hold the whole choir back?'
function edition() {
  const world = bellWorld()
  world.ruleName = 'Echo Canyon'
  world.ruleText = hook
  world.cards = world.cards.filter((c) => c.kind === 'creature').slice(0, 4)
  world.design = {
    source: 'model',
    commission: 2,
    motifs: [],
    families,
    hook,
    preview: [world.cards[0].id],
  }
  world.extras = world.extras!.filter((c) => c.bell! < 126)
  const scripts = ['m1:draw;m2:draw', 'm1:heal2', 'm2:drain', 'Flying']
  for (const [i, card] of world.cards.entries()) {
    card.name = ['Choirmaster', 'Alto', 'Tenor', 'Goldfinch'][i]
    applyScript(card, scripts[i], world)
  }
  return world
}

test('Each mechanic teaches its own trigger and effect on a distinct ordinary card beyond the cover', () => {
  const world = edition()
  const html = render(h(Rule, { world }))
  assert.equal(ruleLabel(world), 'Set mechanics')
  assert.ok(html.includes(hook))
  assert.match(html, /Quiet Hour.*Inspect Alto.*when you attack with exactly one creature, gain 2 life/)
  assert.match(
    html,
    /Last Chorus.*Inspect Tenor.*when this blocks, if you have less life than your opponent, your opponent loses 1 life/,
  )
  assert.equal(html.match(/2 cards/g)?.length, 2)
  assert.equal(html.match(/Next [^"]+ example/g)?.length, 2)
  assert.doesNotMatch(html, /Choirmaster|World rule|Bottle|usual reward/)
  const card = world.cards[0]
  const detail = render(
    h(CardContext.Provider, { value: { world, modern: true } }, h(CardInspection, { card })),
  )
  assert.equal(detail.match(/class="law-name"/g)?.length, 2)
  assert.equal(detail.match(/class="rule-mechanic"/g)?.length, 2)
  const plainDetail = detail.replace(/<[^>]+>/g, '')
  assert.match(plainDetail, /when you attack with exactly one creature, draw a card/)
  assert.match(plainDetail, /when this blocks, if you have less life than your opponent, draw a card/)
  for (const f of families) assert.ok(!detail.includes(f.story), 'lore story must not appear as mechanic rule')
  assert.doesNotMatch(detail, /Bottle|Crack|class="art-credit"/)
})

test('A multi-ability card is discoverable under either mechanic, including the first', () => {
  const world = edition()
  const index = indexSet(world.cards, true)
  const found = (kind: string) =>
    browse(index, '', { kind, school: '', rarity: '' }, 0).cards.map((c) => c.card.name)
  assert.deepEqual(found('family-0'), ['Alto', 'Choirmaster'])
  assert.deepEqual(found('family-1'), ['Choirmaster', 'Tenor'])
  const gallery = () => render(h(SetLibrary, { world, inspect() {} }))
  assert.match(gallery(), /family-0.*Quiet Hour.*family-1.*Last Chorus/)
  assert.doesNotMatch(gallery(), /value="tokens"|value="signature"/)
  assert.equal(render(h(TokenGuide, { world })), '')
  const extras = bellWorld().extras!
  world.extras!.push(extras.find((c) => c.bell === 128)!)
  assert.match(gallery(), /Tokens · 1/)
  assert.doesNotMatch(render(h(TokenGuide, { world })), /Stored mana/)
  assert.equal(bankHelp(world), '')
  world.extras!.push({ ...extras.find((c) => c.bell === 126)!, name: 'Note' })
  assert.match(bankHelp(world), /Bottle 1 creates a Note/)
  assert.match(render(h(TokenGuide, { world })), /Stored mana/)
})

test('During play the card shows its own trigger and the table has no shared reward or stored mana', () => {
  const world = edition()
  const entry = (id: string) => ({ id, name: id, deck: Array(40).fill(world.extras![0]) })
  const room = createRoom('SONG23', entry('Lark'), true, 941)
  room.world = world
  room.stage = 'battle'
  const duel = beginBell(entry('Lark'), entry('Finch'), world)
  room.bellDuels = [duel]
  duel.turn = 2
  duel.phase = 'First main'
  const unit = new Game(duel, world).token(duel.sides[0], world.cards[0].bell!)
  unit.used.push('m1')
  const v = view(room, 'Lark')
  const noop = () => {}
  const html = render(
    h(
      CardContext.Provider,
      { value: { world, modern: true } },
      h(BellTable, { v, act: noop, busy: false, inspect: noop, showBracket: noop, onSettled: noop }),
    ),
  )
  assert.match(html, /Set mechanics/)
  assert.match(html, /Quiet Hour triggered this turn/)
  assert.doesNotMatch(html, /Last Chorus triggered this turn|You · (Used|Ready)|Available this turn/)
  const mana = render(h(ManaGuide, { me: v.bell!.me, world }))
  assert.doesNotMatch(mana, /Bottle|Hours break/)
})

test('Draft previews show the shared trigger language from safe public fields and prefer the final file', () => {
  const designer = {
    ...openStudio(['private idea']),
    plan: { ...plan, families, hook, event: 'cards', reward: 'cards' },
  }
  const first = projectMaking({ step: 0, designer })
  assert.equal(first.pages.find((p) => p.id === 'hook')?.text, hook)
  assert.match(
    first.pages.find((p) => p.id === 'family-0')!.text,
    /One voice.*attack with exactly one creature/,
  )
  assert.equal(first.pages.filter((p) => p.id.startsWith('family-')).length, 2)
  assert.doesNotMatch(JSON.stringify(first), /private idea|World rule|Bottle/)
  const proof = edition()
  proof.design!.families = [{ ...families[1], story: 'https://private.invalid' }]
  const final = projectMaking({ step: 6, designer, proof, retakes: [] })
  assert.equal(final.progress, 'Painting lands')
  assert.equal(final.pages.find((p) => p.id === 'family-0')?.title, 'Last Chorus')
  assert.doesNotMatch(JSON.stringify(final), /private.invalid|One voice|family-1/)
})

test('A short repeated life gain does not crowd out a different example', () => {
  const w = edition()
  applyScript(w.cards[2], 'm2:heal', w)
  applyScript(w.cards[3], 'm2:draw2', w)
  const html = render(h(Rule, { world: w }))
  assert.match(html, /Quiet Hour.*gain 2 life/)
  assert.match(html, /Last Chorus.*draw 2 cards/)
})

test('A draft tip names its actual card in the preview, saved file and gallery', () => {
  const tip = 'Use Ember-Snip Volley to set up Tide Singer and Dawn of Glass.'
  const designer = {
    ...openStudio(['Tide']),
    plan: {
      ...plan,
      lanes: [tip, ...plan.lanes.slice(1)],
      families,
      hook,
      event: 'cards',
      reward: 'cards',
    },
  }
  const making = projectMaking({ step: 0, designer })
  assert.equal(making.pages.find((p) => p.id === 'lane-ET')!.text, tip)
  const w = edition()
  w.design!.lanes = ['ET · ' + tip]
  const restored = readEdition(JSON.stringify(w))
  assert.ok(render(h(Routes, { world: restored })).includes(tip))
})
