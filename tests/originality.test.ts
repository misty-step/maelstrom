import test from 'node:test'
import assert from 'node:assert/strict'
import { original, prose } from '../src/originality'
import { compileFile, validatePlan } from '../src/designFile'
import { sheetPrompt } from '../src/gamemasterArt'
import { grammar } from '../src/director'
import { openStudio } from '../src/studioAgent'
import { plan, rows } from './designer-fixture'
import { SCHOOLS } from '../src/world'
import { cardType } from '../src/edition'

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
  assert.doesNotMatch(grammar, /\b(mana|tap|untap|instant|sorcery|graveyard|exile|library)\b/i)
  assert.equal(prose('Tap for mana. Cast an instant.'), 'Exhaust for Flux. Cast a reaction.')
})
