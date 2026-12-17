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
