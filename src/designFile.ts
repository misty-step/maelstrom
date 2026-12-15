import { original, screenEdition } from './originality'
import { applyScript } from './bell/script'
import { one, tokenText, type Cast } from './bell/words'
import { castLibrary } from './gamemasterCast'
import { buildInvocations, composeLaw, events, rewards } from './gamemasterGame'
import { pairs, type Plan } from './director'
import { SCHOOLS, type Card, type World } from './world'

export const slot = (index: number) => Math.floor(index / 24) * 25 + (index % 24) + 1
const letters = 'ETBDA'
const check = (v: unknown, n = 100) =>
  typeof v === 'string' &&
  v.trim().length > 0 &&
  v.length <= n &&
  original(v) &&
  !/[\u0000-\u001f]/.test(v)
const group = (a: unknown, n: number, length: number) =>
  Array.isArray(a) && a.length === n && a.every((s) => check(s, length))
export function validatePlan(input: unknown): Plan {
  const p = input as Plan
  if (
    !p ||
    !check(p.name, 66) ||
    !check(p.law, 50) ||
    !check(p.lore, 900) ||
    !check(p.decision, 900) ||
    !check(p.style, 480) ||
    !check(p.scout, 20) ||
    !['Flying', 'Vigilance', 'Lifesteal', 'Haste'].includes(p.scout) ||
    !Array.isArray(p.concepts) ||
    p.concepts.length < 2 ||
    p.concepts.length > 5 ||
    !p.concepts.every((s) => check(s, 820)) ||
    !group(p.factions, 5, 70) ||
    !group(p.regions, 5, 70) ||
    !group(p.lanes, 10, 460) ||
    !group(p.tokens, 3, 34) ||
    !group(p.tokenScenes, 3, 460) ||
    !Array.isArray(p.motifs) ||
    !p.motifs.length ||
    p.motifs.length > 16 ||
    !p.motifs.every((s) => check(s, 50)) ||
    !check(p.event) ||
    !check(p.reward) ||
    !Object.hasOwn(events, p.event) ||
    !Object.hasOwn(rewards, p.reward) ||
    p.event === 'sale' ||
    (p.reward === 'hour' && p.event === 'bottle') ||
    (p.reward === 'summon' && p.event === 'muster')
  )
    throw Error('Invalid world contract')
  return p
}
export function signposts(i: number) {
  return [1, 2].map((n) =>
    pairs.find((pair) => pair.includes(letters[i]) && pair.includes(letters[(i + n) % 5]))!,
  )
}
export interface FileState {
  id: string
  seed: number
  ideas: string[]
  plan: Plan
  rows: string[]
}
export type Issue = { slot: number; problem: string }
export function compileFile(file: FileState, recent: World[] = []) {
  const { id, seed, ideas, rows, plan: p } = file
  validatePlan(p)
  // Share the basic lands and token vocabulary with saved duels. None of the
  // 120 spells, creatures, costs, abilities or draft strategies come from Bell.
  const extras: Card[] = Array.from({ length: 8 }, (_, i) => ({
    id: '',
    school: SCHOOLS[i % 5],
    bell: i < 5 ? 25 * (i + 1) : 121 + i,
    kind: i < 6 ? 'spell' : 'creature',
    name: p.tokens[i - 5] ?? '',
    subtype: i < 5 ? 'Basic land' : i === 5 ? 'Artifact token' : p.tokens[i - 5] + ' token',
    art: i < 5 ? 23 : i === 5 ? 19 : 0,
    rarity: 'common',
    cost: 0,
    symbols: [],
    power: Math.max(0, i - 5),
    health: Math.max(0, i - 5),
    text:
      i < 5
        ? 'Exhaust → Add one ' + SCHOOLS[i] + ' Flux.'
        : i === 5
          ? 'At the start of your first main phase, break these together. Each pays one generic Flux in that phase.'
          : i === 6
            ? p.scout + '.'
            : 'A 2/2 creature token.',
  }))

  extras[6].keyword = p.scout as Card['keyword']
  const law = composeLaw('', seed, p)
  const world: World = {
    bell: true,
    id,
    seed,
    ideas,
    parents: [],
    rule: 'echo',
    name: p.name,
    lore: p.lore,
    ruleName: p.law,
    ruleText: law.text,
    bellLaw: law.law,
    cards: [],
    extras,
    design: {
      commission: 2,
      source: 'model',
      motifs: p.motifs,
      factions: p.factions,
      style: p.style,
      lanes: p.lanes.map((s, i) => pairs[i] + ' · ' + s.replace(/^[ETBDA]{2}\s*[:·–-]?\s*/, '')),
    },
  }
  for (const [i, c] of extras.entries()) {
    c.id = seed.toString(36) + '-' + c.bell
    if (i < 5) {
      c.name = p.regions[i]
      c.flavor = p.factions[i]
      c.subject =
        p.regions[i] +
        ', homeland of ' +
        p.factions[i] +
        ' under ' +
        p.motifs[i % p.motifs.length] +
        ' skies'
    }
  }
  world.ruleText = tokenText(world.ruleText, p.tokens as Cast).replace(
    'your small creature token',
    one(p.tokens[1]),
  )
  extras.slice(-3).forEach((c, i) => {
    c.subject = p.tokenScenes[i]
    c.flavor = undefined
  })
  const used = new Set(extras.map((c) => c.name.toLowerCase()))
  const issues: Issue[] = []
  for (let j = 0; j < 120; j++) {
    const i = Math.floor(j / 24),
      k = j % 24,
      bell = slot(j)
    try {
      const row = rows[j]
      if (!check(row, 860)) throw Error('Missing or oversized row')
      const fields = row.split('|').map((s) => s.trim())
      const [name, mana, kind, stats, script, subject, flavor, pair] = fields
      const subtype = kind === 'Reaction' ? 'Instant' : kind === 'Ritual' ? 'Sorcery' : kind
      if (
        fields.length !== 8 ||
        !check(name, 64) ||
        !check(subtype, 52) ||
        !check(subject, 380) ||
        !check(flavor, 280)
      )
        throw Error('Require eight fields and concise original prose')
      if (used.has(name.toLowerCase())) throw Error('Duplicate card name')
      const cost = Number(mana)
      if (!Number.isInteger(cost) || cost < (k >= 22 ? 2 : 1) || cost > 8) throw Error('Invalid cost')
      const permanent = !['Sorcery', 'Instant', 'Enchantment', 'Artifact'].includes(subtype)
      const body = /^([0-9]|1[0-2])\s*\/\s*([1-9]|1[0-2])$/.exec(stats)
      if (permanent ? !body || subtype.includes('Basic land') : stats !== '-')
        throw Error('Creature needs P/T, other types need -')
      const lane =
        k >= 22
          ? signposts(i)[k - 22]
          : pairs.find((s) => s.includes(letters[i]) && [s, [...s].reverse().join('')].includes(pair))
      if (!lane || ![lane, [...lane].reverse().join('')].includes(pair))
        throw Error('Invalid pair for school' + (lane ? ' · expected ' + lane : ''))
      const school = SCHOOLS[i]
      const card: Card = {
        id: seed.toString(36) + '-' + bell,
        bell,
        name,
        cost,
        school,
        kind: permanent ? 'creature' : 'spell',
        subtype,
        subject,
        flavor,
        lanes: [lane],
        symbols:
          k >= 22
            ? [...lane].map((ch) => SCHOOLS[letters.indexOf(ch)])
            : cost >= 5
              ? [school, school]
              : [school],
        power: body ? +body[1] : 0,
        health: body ? +body[2] : 0,
        rarity: k < 12 ? 'common' : k === 21 ? 'mythic' : k >= 18 && k <= 20 ? 'rare' : 'uncommon',
        text: '',
        art: permanent
          ? 0
          : subtype === 'Artifact'
            ? 19
            : subtype === 'Enchantment'
              ? 20
              : subtype === 'Sorcery'
                ? 22
                : 21,
      }
      applyScript(card, script, world)
      used.add(name.toLowerCase())
      world.cards.push(card)
    } catch (e) {
      issues.push({ slot: bell, problem: e instanceof Error ? e.message : 'Invalid card' })
    }
  }
  if (issues.length) return { issues }
  for (const [i, s] of SCHOOLS.entries()) {
    const creatures = world.cards.filter((c) => c.school === s && c.kind === 'creature')
    if (
      creatures.length < 9 ||
      creatures.filter((c) => !c.subtype?.startsWith('Legendary')).length < 3 ||
      !creatures.some((c) => c.rarity === 'common' && !c.subtype?.startsWith('Legendary'))
    )
      issues.push({ slot: i * 25 + 1, problem: 'School needs nine creatures including a common' })
  }
  if (issues.length) return { issues }
  world.design!.preview = [21, 46, 70].map((i) => world.cards[i].id)
  buildInvocations(world, undefined)
  const all = [...world.cards, ...extras]
  const saved = all.map((c) => ({ subtype: c.subtype, subject: c.subject }))
  castLibrary(world, p.motifs, recent)
  all.forEach((c, i) => Object.assign(c, saved[i]))
  return { world: screenEdition(world), issues }
}
