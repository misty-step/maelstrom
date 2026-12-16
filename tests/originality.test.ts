import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeRules, original, prose, readEdition } from '../src/originality'
import { compileFile, validatePlan } from '../src/designFile'
import { sheetPrompt } from '../src/gamemasterArt'
import { grammar } from '../src/director'
import { openStudio } from '../src/studioAgent'
import { plan, rows } from './designer-fixture'
import { SCHOOLS } from '../src/world'
import { cardType } from '../src/edition'
import { alternateReward, bankHelp, invocationText, lawExampleCard } from '../src/bell/words'

test('New creative work excludes reserved identities, including accents and split words', () => {
  for (const value of [
    'Planeswalker',
    'Phyrexia',
    'Eldrazi',
    'Sliver',
    'Ravnica',
    'Dominaria',
    'Innistrad',
    'Zendikar',
    'Mirrodin',
    'Kaladesh',
    'Nicol Bolas',
    'Jace',
    'Liliana',
    'Chandra',
    'Urza',
    'Beholder',
    'Mind Flayer',
    'Illithid',
    'Displacer Beast',
    'Githyanki',
    'Umber Hulk',
    'Yuan-ti',
    'Forgotten Realms',
    'Faerûn',
    'Underdark',
    'Vecna',
    'Mordenkainen',
    'M.T.G.',
    'magic: the gathering',
    'wizards of the coast',
    'A Phyrexian clock',
    'J\u200Bace',
    'Illithids',
    'Faerun',
    'Nicol-Bolas',
    'Displacer Beasts',
    'JOHN AVON',
    'in the style of a contemporary artist',
  ]) {
    assert.equal(original(value), false, value)
  }
  assert.equal(original('The adjacent brass counter. Gouache, storm-blue twilight.'), true)
  assert.throws(() => validatePlan({ ...plan, style: 'by Rebecca Guay' }))
})
test('Names, types, scenes and flavor are inspected on every revision and at illustration handoff', () => {
  const file = { ...openStudio(['Reef'], 47), plan, rows: SCHOOLS.flatMap((_, i) => rows(i)) }
  for (const n of [0, 2, 5, 6]) {
    const bad = file.rows.slice()
    const fields = bad[0].split('|')
    fields[n] = 'Vecna'
    bad[0] = fields.join('|')
    assert.ok(compileFile({ ...file, rows: bad }).issues.length)
  }
  file.rows[5] = 'Glaze|2|Reaction|-|burn2|A copper boiler in a violet cave|Open the valve.|ET'
  const world = compileFile(file).world!
  assert.equal(cardType(world.cards.find((c) => c.name === 'Glaze')!), 'Reaction')
  world.cards[0].subject = 'art by John Avon'
  assert.throws(() => sheetPrompt(world, 0))
  assert.match(grammar, /total mana cost/)
  assert.doesNotMatch(grammar, /\b(flux|tap|untap|instant|sorcery|graveyard|exile|library)\b/i)
  assert.equal(prose('Tap for mana. Cast an instant.'), 'Exhaust for mana. Cast a reaction.')
})

test('Archived rules show named colors and clear alternatives without changing costs, scripts or names', () => {
  const file = {
    ...openStudio(['An expedition to find water'], 47),
    plan: {
      ...plan,
      event: 'raid',
      reward: 'discount',
      law: 'Siphon Run',
      tokens: ['Water Flask', 'Ember Cub', 'Tide Giant'],
    },
    rows: SCHOOLS.flatMap((_, i) => rows(i)),
  }
  const old = compileFile(file).world!
  const lead = lawExampleCard(old)!
  lead.name = 'Aqueduct Skyskipper'
  lead.invocation = 'grow'
  lead.text =
    'Siphon Run — Instead, put a +1/+1 counter on this creature. Flying. When this enters, bottle 1.'
  old.ruleText =
    'Each turn, the first time you attack with at least two creatures, your next spell this turn costs 1 less generic Flux.'
  const blue = old.extras![1]
  blue.text = 'Exhaust → Add one Tide Flux.'
  old.extras![5].text =
    'At the start of your first main phase, break these together. Each pays one generic Flux in that phase.'
  const set = readEdition(JSON.stringify(old))
  const card = lawExampleCard(set)!
  assert.equal(card.name, lead.name)
  assert.equal(card.text, invocationText(card, set) + ' Flying. When this enters, bottle 1.')
  assert.equal(alternateReward(card, set), 'put a +1/+1 counter on this creature')
  assert.match(
    set.ruleText,
    /attack with at least two creatures.*costs 1 less mana .*colored costs stay the same/,
  )
  assert.match(
    bankHelp(set),
    /Bottle 1 creates a Water Flask.*first main phase.*colorless mana for that phase only/,
  )
  assert.doesNotMatch(bankHelp(set), /Crack/)
  assert.match(set.extras![5].text, /colorless mana for that phase only/)
  assert.equal(set.extras![1].text, 'Exhaust → Add one blue mana.')
  assert.equal(set.extras![6].name, 'Ember Cub')
  assert.equal(
    normalizeRules('Create an Ember Cub. Pay 2 generic mana.'),
    'Create an Ember Cub. Pay 2 generic mana.',
  )
  assert.deepEqual(card.script, lead.script)
  assert.deepEqual(card.symbols, lead.symbols)
  assert.deepEqual(set.bellLaw, old.bellLaw)
  assert.deepEqual(readEdition(JSON.stringify(set)), set)
})
