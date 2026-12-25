import type { Example } from '../contract'
import { table } from '../bell-table'
import { decision } from '../../../src/bell/turn'

export default [
  {
    set: 'The Thirteenth Bell',
    card: 'Coal-Tongue Pup',
    scenario:
      'Haste lets the Pup attack immediately. Its Hour should wait until your next first main phase, then turn into one mana.',
    sources: [
      ['src/bellSheets.json', 'Coal-Tongue Pup|'],
      ['src/bellSet.ts', 'Bottle 1 creates'],
      ['src/bell/combat.ts', "!u.sick || g.has(u, 'Haste')"],
      ['src/bell/turn.ts', 'p.mana += hours.length'],
    ],
    expect: {
      print: 'Haste. When this enters, bottle 1.',
      'Before resolution': 0,
      'Hours held': 1,
      'Mana this turn': 0,
      'May attack now': true,
      'Hours left next main': 0,
      'Mana next main': 1,
    },
    observe() {
      const { g, d, p, enter, resolve, advance } = table()
      const pup = enter(1)
      const hours = () => p.field.filter((u) => u.n === 126).length
      const before = hours()
      resolve()
      const bank = hours(),
        now = p.mana
      advance('Attackers')
      const attacks = decision(g).some((m) => m.kind === 'attack' && m.source === pup.id)
      advance('First main')
      advance('Start of combat')
      advance('First main')
      if (d.active !== p.id) throw Error('Wrong active seat')
      return {
        print: g.card(1).text,
        'Before resolution': before,
        'Hours held': bank,
        'Mana this turn': now,
        'May attack now': attacks,
        'Hours left next main': hours(),
        'Mana next main': p.mana,
      }
    },
  },
] satisfies Example[]
