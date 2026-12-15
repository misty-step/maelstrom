// Runs offline on saved Worlds. Never give reviewers the key or owner folder.
import { randomInt } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { quality } from '../src/quality'
import { simulate } from '../src/simulation'
import type { World } from '../src/world'

const [folder, oldFile, newFile, gameCount = '32', seed = '2505695731'] = process.argv.slice(2)
if (!folder || !oldFile || !newFile)
  throw Error('Expected a fresh directory, incumbent and challenger files')
const load = (path: string): World => {
  const data = JSON.parse(readFileSync(path, 'utf8'))
  return data.entry?.world ?? data.world ?? data
}
const old = load(oldFile),
  trial = load(newFile)
if (JSON.stringify(old.ideas) !== JSON.stringify(trial.ideas)) throw Error('Unmatched player ideas')
if (old.seed !== trial.seed) throw Error('Unmatched world seeds')
function packet(w: World) {
  const s = simulate(w, Number(gameCount), Number(seed))
  return {
    title: w.name,
    story: w.lore,
    rule: w.ruleText,
    schools: w.design?.factions,
    strategies: w.design?.lanes,
    play: {
      games: s.games,
      completed: s.completed,
      first: s.firstSeat,
      pairs: s.pairs,
      turns: s.turns,
      decisions: s.decisions,
      law: s.law,
      cardsCast: s.cards.cast,
    },
    cards: [...w.cards, ...(w.extras ?? [])].map((c) => ({
      number: c.bell,
      name: c.name,
      school: c.school,
      mana: c.cost,
      symbols: c.symbols,
      type: c.subtype,
      rarity: c.rarity,
      power: c.power,
      health: c.health,
      text: c.text,
      line: c.flavor,
      scene: c.subject,
    })),
  }
}
const packets = [old, trial].map(packet)
const first = randomInt(2)
mkdirSync(folder, { mode: 0o700 })
function save(name: string, obj: unknown) {
  writeFileSync(join(folder, name + '.json'), JSON.stringify(obj, null, 2) + '\n', {
    flag: 'wx',
    mode: 0o600,
  })
}
save('private', {
  firstChallenger: first ? 'A' : 'B',
  bothComplete: packets.every((p) => p.play.games === p.play.completed),
  incumbent: quality(old),
  challenger: quality(trial, [old]),
})
for (const [i, n] of [first, 1 - first].entries()) {
  save('round-' + (i + 1), { ideas: old.ideas, A: packets[n], B: packets[1 - n] })
}
