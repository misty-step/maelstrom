import { normalizeRules } from './originality'
import { tuneBell } from './bell/balance'
import lines from './bellSheets.json'
import { SCHOOLS, type School, type World, type Card } from './world'

const symbols: Record<string, School> = { E: 'Ember', T: 'Tide', B: 'Bloom', D: 'Dusk', A: 'Dawn' }
function read(line: string, i: number): Card {
  const [name, mana, subtype, stats, text, tags, subject, flavor] = line.split('|')
  const [power, health] = stats === '-' ? [0, 0] : stats.split('/').map(Number)
  const slot = (i % 25) + 1
  const glyphs = Array.from(mana.replace(/[0-9]/g, ''), (c) => symbols[c])
  const code = String(i + 1).padStart(3, '0')
  return {
    id: 'bell-' + code,
    bell: i + 1,
    name,
    subtype,
    subject,
    text: normalizeRules(text),
    flavor,
    school: SCHOOLS[Math.floor(i / 25)] ?? 'Dawn',
    symbols: glyphs,
    cost: (parseInt(mana) || 0) + glyphs.length,
    kind: stats === '-' ? 'spell' : 'creature',
    power,
    health,
    lanes: tags.split(' ').filter((t) => t.length === 2),
    rarity:
      slot <= 12 || slot === 25
        ? 'common'
        : slot === 22
          ? 'mythic'
          : slot >= 19 && slot < 22
            ? 'rare'
            : 'uncommon',
    art:
      subtype === 'Basic land'
        ? 23
        : subtype.includes('Artifact')
          ? 19
          : subtype === 'Enchantment'
            ? 20
            : subtype === 'Sorcery'
              ? 22
              : 0,
    illustration: 'bell/' + code,
  }
}
export function bellWorld(): World {
  const cards = lines.map(read)
  tuneBell(cards)
  return {
    id: 'bell',
    bell: true,
    seed: 130013,
    rule: 'echo',
    name: 'The Thirteenth Bell',
    lore: 'At midnight you can buy an hour of tomorrow. The market closes at the thirteenth bell.',
    ideas: [],
    parents: [],
    ruleName: 'Borrowed time',
    ruleText:
      'Bottle 1 creates an Hour. Each Hour gives you 1 colorless mana during your next first main phase. You can spend it sooner on a Crack ability.',
    design: {
      source: 'local',
      motifs: ['Glass Hours', 'Paper moths', 'Midnight auctions'],
      preview: ['bell-009', 'bell-022', 'bell-053'],
      lanes: [
        'ET · Double up on cheap spells',
        'EB · Bank Hours for a giant',
        'ED · Profit from sacrifice',
        'EA · Attack in a crowd',
        'TB · Keep an Hour through dusk',
        'TD · Reuse your discard pile',
        'TA · Rescue and replay creatures',
        'BD · Pass on strength when creatures die',
        'BA · Move counters onto evasive threats',
        'DA · Trade tokens for life',
      ],
    },
    cards: cards.filter((c) => c.bell! <= 125 && c.bell! % 25 !== 0),
    extras: cards.filter((c) => c.bell! > 125 || c.bell! % 25 === 0),
  }
}
