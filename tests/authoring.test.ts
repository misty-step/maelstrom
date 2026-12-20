import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as html } from 'react-dom/server'
import { authorSet, createWorld } from '../src/generation'
import { generateWorld, type World, SCHOOLS } from '../src/world'
import { artPath, Rule, CardFace } from '../src/ui'
import { showcase } from '../src/edition'
import { sameMechanic } from '../src/designSet'
import { cardRules, printed } from '../src/rules'
import { beginDuel, fight } from '../src/duel'
import { landCard } from '../src/edition'
import { mechanicText } from '../src/mechanic'
import { featuredWorld } from '../src/featured'

const idea = 'Tiny caravans build cities on the backs of wandering giants'
const plan = {
  name: 'The Moving Bridges',
  lore: 'Caravans cross between cities as the giants walk. At the fourth step a glass bridge grows from the roads.',
  motifs: ['Paving', 'Bridge', 'Glass', 'Stride', 'Walker', 'Trail', 'Turning'],
  factions: ['Fire Carters', 'Glass Ferries', 'Tree Movers', 'Night Marchers', 'Gilded Bridges'],
  mechanic: { name: 'Fourth Footfall', timing: 'land', condition: 'rich', reward: 'draw', amount: 99 },
}
test('Model choice is validated, printed and playable, with a visible signature bonus and no legacy rule', async () => {
  const w = await createWorld([idea], [], {
    run: async (_, request) => {
      assert.match(JSON.stringify(request.response_format), /mechanic/)
      return { response: JSON.stringify(plan) }
    },
  })
  assert.equal(w.design?.source, 'model')
  assert.equal(w.ruleName, plan.mechanic.name)
  assert.deepEqual(w.mechanic, {
    name: 'Fourth Footfall',
    timing: 'land',
    condition: 'rich',
    reward: 'draw',
  })
  assert.equal(w.ruleText, mechanicText(w.mechanic!))
  const header = html(h(Rule, { world: w }))
  assert.ok(header.includes(w.ruleText))
  assert.ok(header.includes(plan.mechanic.name))
  assert.equal(w.cards.filter((c) => c.signature).length, 25)
  assert.equal(w.cards.filter((c) => c.rarity === 'mythic' && c.signature).length, 5)
  for (const school of SCHOOLS) {
    assert.equal(w.cards.filter((c) => c.school === school && c.signature).length, 5)
  }
  const c = w.cards.find((c) => c.signature === 'grow' && c.art < 13)!
  assert.match(cardRules(c), /When you trigger Fourth Footfall/)
  assert.ok(printed(c).includes('Fourth Footfall'))
  assert.ok(html(h(CardFace, { card: c, full: true })).includes('Fourth Footfall'))
  assert.match(html(h(CardFace, { card: c })), /class="card-face thumb /)
  assert.match(html(h(CardFace, { card: c })), /class="rules-pip"/)
  assert.doesNotMatch(html(h(CardFace, { card: c })), /class="card-text/)
  const land = landCard(c.school, w.seed)
  const player = (id: string) => ({ id, name: id, deck: Array(20).fill(land) })
  const d = beginDuel(player('a'), player('b'), 'mist', 2, true, true, w.mechanic)
  const a = d.sides[0]
  a.hand = [{ ...c, cost: 1, keyword: undefined }, land]
  a.lands = Array(3).fill(land)
  a.mana = a.maxMana = 3
  fight(d, 'a', { type: 'cast', index: 0 })
  assert.equal(a.units[0].ward, false)
  assert.equal(a.units[0].attack, c.power)
  const before = a.deck.length
  fight(d, 'a', { type: 'cast', index: 0 })
  assert.equal(a.units[0].attack, c.power + 1)
  assert.equal(a.deck.length, before - 1)
  assert.equal(d.events.filter((e) => e.type === 'trigger' && e.text?.includes(w.ruleName)).length, 2)
})
test('Design rejects injected code, invalid rules and stale bonuses while keeping the input central', async () => {
  for (const mechanic of [
    { ...plan.mechanic, timing: 'eval()' },
    { ...plan.mechanic, reward: 'win' },
    { ...plan.mechanic, name: 'Silver Veil' },
    { ...plan.mechanic, name: '<script>' },
  ]) {
    const w = await createWorld([idea], [], { run: async () => ({ response: { ...plan, mechanic } }) })
    assert.equal(w.design?.source, 'local')
    assert.ok(w.mechanic)
    assert.notEqual(w.ruleName, mechanic.name)
    assert.doesNotMatch(JSON.stringify(w.mechanic), /script|eval|win"|Silver Veil/)
  }
})
test('The same table can open five fresh sets with 575 distinct paintings, five different rules and stable archives', () => {
  const prior: World[] = []
  const paths = new Set<string>()
  const titles = new Set<string>()
  for (let i = 0; i < 5; i++) {
    const raw = generateWorld([idea], [], 27 + i)
    const w = authorSet(raw, undefined, prior)
    assert.ok(!prior.some((p) => sameMechanic(w.mechanic!, p.mechanic!)))
    assert.equal(w.mechanic?.timing, 'land')
    assert.ok(!titles.has(w.ruleName))
    titles.add(w.ruleName)
    for (const c of w.cards) {
      assert.ok(c.illustration && c.subject && c.flavor)
      const path = artPath(c)
      assert.ok(!paths.has(path), path)
      paths.add(path)
    }
    const fan = showcase(w)
    assert.equal(fan[1].rarity, 'mythic')
    assert.equal(fan[0].kind, 'spell')
    assert.equal(new Set(fan.map((c) => c.school)).size, 3)
    assert.equal(fan[2].kind, 'creature')
    assert.notEqual(fan[2].keyword, fan[1].keyword)
    assert.deepEqual(JSON.parse(JSON.stringify(w)).cards.map(artPath), w.cards.map(artPath))
    prior.unshift(w)
  }
  assert.equal(paths.size, 575)
})
test('A redraft stays unmodified. A remix uses its parents to avoid previous art and duplicate mechanics.', async () => {
  const source = featuredWorld()
  const prior = await createWorld(['Lanterns above the clouds'])
  const remix = await createWorld(['Racing penguins'], [prior, source])
  const images = new Set([...prior.cards, ...source.cards].map(artPath))
  assert.equal(remix.cards.filter((c) => images.has(artPath(c))).length, 0)
  assert.ok(!sameMechanic(remix.mechanic!, prior.mechanic!))
  assert.deepEqual(source, featuredWorld())
  assert.deepEqual(artPath(source.cards[0]), '/art/worlds/4119118253/ember-0.webp')
})
test('Changing the idea, at fixed seed, changes the action, draft synergies, paintings and opening fan', () => {
  const first = authorSet(generateWorld(['Ghosts returning from the grave'], [], 1832))
  const second = authorSet(generateWorld(['Clockwork gear machines'], [], 1832))
  assert.equal(first.mechanic?.timing, 'fall')
  assert.equal(second.mechanic?.timing, 'second')
  assert.ok(first.cards.filter((c, i) => artPath(c) !== artPath(second.cards[i])).length > 30)
  assert.ok(first.cards.some((c, i) => c.signature !== second.cards[i].signature))
  assert.notDeepEqual(showcase(first).map(artPath), showcase(second).map(artPath))
})
test('A fresh model brief excludes recently repeated triggers and payouts without sending account history', async () => {
  const prior = await createWorld([idea], [], { run: async () => ({ response: plan }) })
  const prev = {
    ...prior,
    name: 'Private Archive',
    ideas: ['Private ideas'],
    mechanic: { ...prior.mechanic!, name: 'Private mechanic' },
  }
  const w = await createWorld(
    ['Living bridges on giants'],
    [],
    {
      run: async (_, req) => {
        assert.doesNotMatch(JSON.stringify(req), /Private/)
        const schema = JSON.parse(JSON.stringify(req.response_format)).json_schema.properties.mechanic
          .properties
        assert.ok(!schema.timing.enum.includes('land'))
        assert.ok(!schema.reward.enum.includes('draw'))
        return {
          response: {
            ...plan,
            mechanic: { name: 'Bridge Ward', timing: 'block', condition: 'company', reward: 'mend' },
          },
        }
      },
    },
    [prev],
  )
  assert.equal(w.design?.source, 'model')
  assert.equal(w.mechanic?.name, 'Bridge Ward')
  const repeated = await createWorld([idea], [], { run: async () => ({ response: plan }) }, [prev])
  assert.equal(repeated.design?.source, 'local')
  assert.notEqual(repeated.mechanic?.reward, 'draw')
})
