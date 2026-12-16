import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { applyScript, SCRIPT_GUIDE } from '../src/bell/script'
import { invocationText, lawExample } from '../src/bell/words'
import { bellWorld } from '../src/bellSet'
import { landCard } from '../src/edition'
import { reminders } from '../src/reminders'
import { cardRules, costLabel, printed } from '../src/rules'
import { CardContext, CardInspection, artPath } from '../src/ui'
import { indexSet, browse } from '../src/SetLibrary'
import { previewPosition, readingWidth } from '../src/preview'

test('Separate colored requirements from the generic portion, even after discounts and reconnect', () => {
  const w = bellWorld()
  const sample = { ...w.cards[0], cost: 6, symbols: ['Tide', 'Tide'] as (typeof w.cards)[0]['symbols'] }
  assert.equal(costLabel(sample), '6 mana · 2 blue + 4 of any kind')
  assert.equal(costLabel(sample, 2), '2 mana · 2 blue')
  assert.equal(
    costLabel({ ...sample, symbols: ['Ember', 'Bloom', 'Ember', 'Dusk', 'Dawn'] }),
    '6 mana · 2 red + 1 green + 1 black + 1 white + 1 of any kind',
  )
  assert.equal(costLabel({ ...sample, symbols: [] }), '6 mana · any kind')
  assert.equal(costLabel(sample, 0), '0 mana')
  const saved = { ...landCard('Tide', 5), text: 'Provides 1 Tide Flux each turn.' }
  assert.equal(costLabel(saved), 'Land · free')
  assert.equal(printed(saved), 'Provides 1 blue mana each turn.')
  assert.equal(cardRules(saved), printed(saved))
  assert.equal(saved.text, 'Provides 1 Tide Flux each turn.')
  assert.equal(costLabel(w.extras!.find((c) => c.bell === 126)!), 'Token')
})

test('Every script keyword has help. A token and a world rule named after abilities cannot grant those abilities', () => {
  const world = bellWorld()
  world.ruleName = 'Shield Exchange'
  const small = world.extras!.find((c) => c.bell === 127)!
  small.name = 'Flying Fish'
  const card = world.cards.find((c) => c.kind === 'creature')!
  const keywords = SCRIPT_GUIDE.match(/Keywords ([^.]+)\./)![1].split(' ')
  for (const word of keywords) {
    applyScript(card, word, world)
    const entry = reminders(card, world).find((r) => r.name === word)
    assert.ok(entry && entry.body.length > 22, word)
  }
  applyScript(card, 'Haste;enter:summon', world)
  card.invocation = 'grow'
  card.text = invocationText(card, world) + ' ' + card.text
  const names = reminders(card, world).map((t) => t.name)
  for (const word of ['Flying', 'Shield']) assert.ok(!names.includes(word))
  assert.ok(names.includes('Haste'))
  assert.ok(names.includes('Flying Fish'))
  assert.equal(reminders(card, world, ['Shield', 'Haste']).filter((t) => t.name === 'Haste').length, 1)
  const index = indexSet([card], true)
  assert.equal(browse(index, 'Shield', { school: '', kind: '', rarity: '' }, 0).count, 0)
})

test('Printed, granted, temporary and inherited abilities are explained on the corresponding card', () => {
  const world = bellWorld()
  const shield = world.cards.find((c) => c.name === 'In Good Hands')!
  assert.match(reminders(shield, world).find((t) => t.name === 'Shield')!.body, /all damage.*then breaks/)
  assert.ok(
    browse(indexSet(world.cards, true), 'Shield', { school: '', kind: '', rarity: '' }, 0).cards.some(
      (c) => c.card === shield,
    ),
  )
  for (const word of [
    'Bequeath',
    'Crack',
    'Double strike',
    'Mana value',
    'Ambush',
    'Reach',
    'Ready',
    'Bottle',
    'Sacrifice',
    'Exhaust',
    'Upkeep',
    'Mill',
    'Vigilance',
  ]) {
    const c = world.cards.find((c) => new RegExp('\\b' + word + '\\b', 'i').test(c.text))
    assert.ok(c && reminders(c, world).some((t) => t.name === word), word)
  }
})

test('The inspected creature presents its whole card and explains trigger, choice, cost and token together', () => {
  const world = bellWorld()
  world.ruleName = 'Siphon Run'
  world.bellLaw = { event: 'raid', reward: 'discount' }
  world.ruleText =
    'The first time each turn you attack with at least two creatures, your next spell this turn costs 1 less mana (colored costs stay the same).'
  world.extras!.find((c) => c.bell === 126)!.name = 'Water Flask'
  const card = world.cards.find((c) => c.kind === 'creature')!
  applyScript(card, 'Flying;enter:bottle1', world)
  card.name = 'Aqueduct Skyskipper'
  card.invocation = 'grow'
  world.design!.preview = [card.id]
  card.symbols = ['Dawn']
  card.cost = 2
  card.text = invocationText(card, world) + ' ' + card.text
  assert.match(
    lawExample(world),
    /If you control Aqueduct Skyskipper, you may put a \+1\/\+1 counter on it instead of the discount/,
  )
  for (const compact of [true, false]) {
    const html = render(
      h(CardContext.Provider, { value: { world, modern: true } }, h(CardInspection, { card, compact })),
    )
    for (const s of [
      artPath(card),
      'class="card-face ',
      'instead of the discount',
      'class="stats"',
      '2 mana · 1 white + 1 of any kind',
      'Water Flasks',
      'colorless mana for that phase only',
      'Flying or Reach',
      world.ruleText,
      'doesn’t have to attack',
      '+1/+1 counter',
    ])
      assert.ok(html.includes(s), s)
    assert.doesNotMatch(html, /Flux|Crack|Bottle 1 creates/)
  }
})

test('A preview fits beside an edge or central card and respects the viewport margin', () => {
  for (const width of [700, 980, 1120, 1440, 1920]) {
    for (const left of [20, width / 2 - 76, width - 172]) {
      const anchor = { left, right: left + 152, top: 560, bottom: 780 }
      const w = readingWidth(anchor, width)
      const at = previewPosition(anchor, width, 800, w, 720)
      assert.ok(at.left >= 12 && at.left + w <= width - 12 && at.top >= 12 && at.top + 720 <= 788)
      if (width >= 980) assert.ok(at.left + w < anchor.left || at.left > anchor.right)
    }
  }
})
