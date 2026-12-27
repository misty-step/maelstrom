import { pairs, type Plan } from '../src/director'
import { signposts } from '../src/designFile'
import { SCHOOLS } from '../src/world'
export const plan: Plan = {
  name: 'Broken Chords',
  lore: 'A chorus sweeps the riverbed.',
  law: 'Crescendo',
  event: 'hit',
  reward: 'study',
  concepts: ['Emptied rivers', 'Brass coral'],
  decision: 'Clear a path to sing.',
  style: 'Copperplate in grey',
  factions: SCHOOLS.map((s) => s + ' Choir'),
  regions: SCHOOLS.map((s) => s + ' Cove'),
  motifs: ['bass', 'shell'],
  tokens: ['Deep Pearl', 'Tiny Prawn', 'Tuba Fish'],
  scout: 'Flying',
  tokenScenes: ['Rolling stones', 'Jumping', 'Snoring'],
  lanes: pairs.map((p) => p + ' tries a distinct harmony ' + p),
}
export function rows(i: number) {
  return Array.from({ length: 24 }, (_, k) => {
    const group = k < 22 ? pairs.find((p) => p.includes('ETBDA'[i])) : signposts(i)[k - 22]
    const n = i * 25 + k + 1
    return [
      'Shrimp ' + n,
      2,
      'Crab',
      '2/1',
      k % 3 ? 'Haste;attack:heal' : 'Flying;die:bottle',
      'Shrimp drag coral past reef ' + n,
      'No pearl here ' + n,
      group,
    ].join('|')
  })
}

// Distinct RGB samples for all 144 positions across the six sheets.
export function proofRGB(sheet: number) {
  return Uint8Array.from({ length: 60 * 40 * 3 }, (_, i) => {
    const x = Math.floor(i / 30) % 6,
      y = Math.floor(i / 1800)
    return [x * 44, y * 60, sheet * 44][i % 3]
  })
}

// These are authored by the test provider, not assigned by the compiler.
export const printBriefs = [
  'Lithography. Apricot fields and granular charcoal shadows.',
  'Linoleum. Angular figures in ivory and red.',
  'Egg tempera. Saffron drybrush over gold.',
  'Silverpoint. Bare whispers of graphite on pale blue.',
  'Glass. Pools of translucent emerald enamel.',
  'Quilting. Big pieced silhouettes in violet and moss.',
]

export const paintedBriefs = [
  'Oil impasto. Apricot fields and granular charcoal shadows.',
  'Opaque gouache. Angular figures in ivory and red.',
  'Egg tempera. Saffron drybrush over gold.',
  'Watercolor. Bare whispers of graphite on pale blue.',
  'Fresco. Pools of translucent emerald enamel.',
  'Acrylic. Big pieced silhouettes in violet and moss.',
]

export function pricedRows(i: number) {
  return rows(i).map((row, k) => {
    const f = row.split('|')
    f[1] = k < 22 ? '1' + 'RUGBW'[i] : [...f[7]].map((c) => 'RUGBW'['ETBDA'.indexOf(c)]).join('')
    if (k === 20) {
      f[2] = ['Legendary Artifact', 'Legendary Land', 'Legendary Enchantment', 'Legendary Crab', 'Crab'][
        i
      ]
      if (i < 3) {
        f[1] = ['3', '0', '1GG'][i]
        f[3] = '-'
        f[4] = ['exhaust2:burn2', 'exhaust3:draw', 'upkeep:heal2'][i]
      }
    }
    return f.join('|')
  })
}
