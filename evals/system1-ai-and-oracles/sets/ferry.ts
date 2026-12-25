import type { Example } from '../contract'
import { table } from '../bell-table'
export default [
  {
    set: 'The Glass Ferry (lab)',
    card: 'Last Ferryman',
    scenario:
      'Shield stops only the first hit. Returning a token pays nothing. Once per turn, draw two if you have at most two cards after a nontoken creature returns to hand.',
    sources: [
      ['src/families.ts', "text: 'a nontoken creature"],
      ['src/families.ts', "text: 'you have two or fewer"],
      ['src/bell/runtime.ts', "if (this.has(u, 'Shield')"],
      ['src/bell/script.ts', 'g.draw(p, n)'],
    ],
    expect: {
      print:
        'Shield. Crossing — Once per turn, when a nontoken creature you control returns to hand, if you have two or fewer cards in hand, draw 2 cards.',
      'Damage after two hits': [0, 1],
      'Hand after token': 0,
      'Hand before draw': 2,
      'Hand after draw': 4,
      'Cards drawn on repeat': 0,
      'Hand over limit': 3,
    },
    observe() {
      const { g, p, design, enter, resolve } = table()
      const card = design(
        'Last Ferryman',
        {
          name: 'Crossing',
          when: 'homecoming',
          condition: 'empty',
          story: 'Pay the ferryman when a passenger returns.',
        },
        'Shield;m1:draw2',
      )
      const u = enter(2)
      g.damage(u.id, 1)
      const hit = u.damage
      g.damage(u.id, 1)
      g.remove([g.token(p, 127)], 'return')
      resolve()
      const token = p.hand.length
      g.draw(p, 1)
      const send = () => g.remove([enter(3)], 'return')
      send()
      const before = p.hand.length
      resolve()
      const after = p.hand.length
      p.library.push(...p.hand.splice(0))
      const left = p.library.length
      send()
      resolve()
      const repeat = left - p.library.length
      // A fresh copy isolates hand size from the previous copy's turn limit.
      enter(2)
      g.draw(p, 1)
      send()
      resolve()
      return {
        print: card.text,
        'Damage after two hits': [hit, u.damage],
        'Hand after token': token,
        'Hand before draw': before,
        'Hand after draw': after,
        'Cards drawn on repeat': repeat,
        'Hand over limit': p.hand.length,
      }
    },
  },
] satisfies Example[]
