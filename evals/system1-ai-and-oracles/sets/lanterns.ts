import type { Example } from '../contract'
import { table } from '../bell-table'
export default [
  {
    set: 'The Lantern Marsh (lab)',
    card: 'Wickwing',
    scenario:
      'When life is tied, adding a token does nothing. When behind, a token calls one more Moth and drains two life. The new Moth must not repeat the effect. Each row of three numbers shows your life, enemy life and your Moth count.',
    sources: [
      ['src/families.ts', "text: 'a creature token enters"],
      ['src/families.ts', "text: 'you have less life"],
      ['src/bell/script.ts', 'u.used.push(when)'],
      ['src/bell/script.ts', 'g.lose(g.foe(p), n)'],
    ],
    expect: {
      print:
        'Flying. Kindle — Once per turn, when a creature token enters under your control, if you have less life than your opponent, create a Moth token, then your opponent loses 2 life and you gain 2 life.',
      'Has Flying': true,
      'Triggers when tied': 0,
      'Triggers on opposing token': 0,
      'Before resolving': [10, 20, 2],
      'After resolving': [12, 18, 3],
      'After another token': [12, 18, 4],
    },
    observe() {
      const { g, p, q, d, design, enter, resolve } = table()
      const c = design(
        'Wickwing',
        { name: 'Kindle', when: 'muster', condition: 'behind', story: 'Each lost light calls a moth.' },
        'Flying;m1:summon+drain2',
      )
      const u = enter(2)
      const state = () => [p.life, q.life, p.field.filter((r) => r.n === 127).length]
      g.token(p, 127)
      const tie = d.pending.length
      resolve()
      p.life = 10
      g.token(q, 127)
      const opponent = d.pending.length
      resolve()
      g.token(p, 127)
      const before = state()
      resolve()
      const after = state()
      g.token(p, 127)
      resolve()
      return {
        print: c.text,
        'Has Flying': g.has(u, 'Flying'),
        'Triggers when tied': tie,
        'Triggers on opposing token': opponent,
        'Before resolving': before,
        'After resolving': after,
        'After another token': state(),
      }
    },
  },
] satisfies Example[]
