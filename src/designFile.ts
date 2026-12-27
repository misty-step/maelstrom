import { CommissionError } from './commissionError'
import { cardType, legendary } from './edition'
import { authoredPrice } from './manaCost'
import { illustrators } from './illustrators'
import { isProcess, validSpot } from './printing'
import { composed, validFamily, familyKey } from './families'
import { designKey } from './quality'
import { color } from './colors'
import { original, screenEdition } from './originality'
import { applyScript } from './bell/script'
import { castRule, invocationText, outcomes, type Cast } from './bell/words'
import { castLibrary } from './gamemasterCast'
import { buildInvocations, composeLaw, events, rewards, legalReward } from './gamemasterGame'
import { pairs, type Plan } from './director'
import { SCHOOLS, type Card, type Invocation, type World } from './world'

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
function validRule(event: string, reward: string) {
  return (
    check(event) &&
    check(reward) &&
    Object.hasOwn(events, event) &&
    Object.hasOwn(rewards, reward) &&
    event !== 'sale' &&
    legalReward(event as keyof typeof events, reward as Invocation)
  )
}
function distinct(values: string[], what: string) {
  const keys = values.map(designKey)
  if (keys.some((s) => !s) || new Set(keys).size !== keys.length)
    throw new CommissionError('Invalid world. Give each ' + what + ' a distinct value.')
}
const laneText = (s: string) => s.replace(/^[ETBDA]{2}\s*[:·–-]?\s*/, '')
// Check the assigned treatment before paying for any sheets. A scene may
// still depict a weaver, a quilt or a wool coat.
function craftBrief(brief: string) {
  const clean = brief
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .replace(/\p{Pd}/gu, '-')
    .toLowerCase()
  const medium = clean.split('.')[0]
  return (
    /\b(wool|felt|fabric|cloth|thread|yarn|knit|woven|quilt|woodblock|craft)\b/.test(medium) ||
    /\b(macrame|cross[ -]?stitch|paper[ -]?cut|cut[ -]?paper|craft[ -](art|style|treatment))/.test(
      clean,
    ) ||
    /\b(?:as|like) (?:a )?quilt\b/.test(clean) ||
    /\bquilt(ed|ing|work|[ -](art|pattern|style|texture|treatment))/.test(clean) ||
    /\b(applique|textile|collage|crochet|embroider|tapestr|felted|felting|knitting|needlepoint|patchwork|origami)/.test(
      clean,
    )
  )
}
export function validatePlan(
  input: unknown,
  requireOptions = false,
  authored = false,
  editionVersion?: 2,
): Plan {
  const p = input as Plan
  if (
    !p ||
    !check(p.name, 66) ||
    !check(p.law, 50) ||
    !check(p.lore, 900) ||
    !check(p.decision, 900) ||
    !check(p.style, 480) ||
    (p.process !== undefined && !isProcess(p.process)) ||
    (p.spot !== undefined && !validSpot(p.spot)) ||
    !check(p.scout, 20) ||
    !['Flying', 'Vigilance', 'Lifesteal', 'Haste'].includes(p.scout) ||
    !Array.isArray(p.concepts) ||
    p.concepts.length < 2 ||
    p.concepts.length > 5 ||
    !p.concepts.every((s) => check(s, 820)) ||
    !group(p.factions, 5, 70) ||
    !group(p.regions, 5, 70) ||
    !group(p.lanes, 10, 460) ||
    !(group(p.tokens, 3, 34) || (p.families && group(p.tokens, 2, 34))) ||
    !group(p.tokenScenes, p.tokens.length, 460) ||
    !Array.isArray(p.motifs) ||
    !p.motifs.length ||
    p.motifs.length > 16 ||
    !p.motifs.every((s) => check(s, 50)) ||
    (p.families
      ? p.event !== 'cards' || p.reward !== 'cards' || !!p.ruleOptions
      : !validRule(p.event, p.reward))
  )
    throw new CommissionError('Invalid world contract')
  if (authored || p.illustrators !== undefined) {
    if (!group(p.illustrators, 6, 360))
      throw new CommissionError('Provide six illustration briefs of at most 360 characters each.')
    distinct(p.illustrators!, 'illustration brief')
    if (editionVersion === 2 && p.illustrators!.some(craftBrief))
      throw new CommissionError('Use painted illustration briefs without textile or craft treatments.')
  }
  if (editionVersion === 2 && !p.families) throw new CommissionError('Missing authored mechanics.')
  if (p.families || requireOptions || p.ruleOptions !== undefined) {
    distinct([...p.tokens, ...p.regions], 'token and land name')
    distinct(p.tokenScenes, 'token scene')
    distinct(p.lanes.map(laneText), 'draft strategy')
    if (p.families) {
      if (
        !check(p.hook, 260) ||
        !Array.isArray(p.families) ||
        p.families.length < 1 ||
        p.families.length > 4 ||
        p.families.some(
          (f) =>
            !f ||
            !check(f.name, 42) ||
            !check(f.story, 180) ||
            !check(f.when) ||
            !check(f.condition) ||
            !validFamily(f) ||
            (editionVersion === 2 && !composed(f)),
        )
      )
        throw new CommissionError(
          editionVersion === 2
            ? 'Use 1–4 named timings with a hook, short stories and valid comparisons of game amounts.'
            : 'Invalid families. Use 1–4 named timings and conditions from vocabulary with short stories and hook.',
        )
      distinct(
        p.families.map((f) => f.name),
        'mechanic name',
      )
      // Punctuation distinguishes comparisons such as hand < lands and hand = lands.
      if (new Set(p.families.map(familyKey)).size !== p.families.length)
        throw new CommissionError('Give each family a distinct trigger and condition.')
      return p
    }
    const options = p.ruleOptions
    if (
      !Array.isArray(options) ||
      options.length !== p.concepts.length ||
      options.some((o) => !o || !check(o.story, 180) || !validRule(o.event, o.reward))
    )
      throw Error(
        'Invalid ruleOptions. Give each pitch a legal event, reward and story up to 180 characters.',
      )
    if (new Set(options.map((o) => o.event)).size !== options.length)
      throw Error('Invalid pitches. Each world needs a different trigger.')
    if (!options.some((o) => o.event === p.event && o.reward === p.reward))
      throw Error('Invalid rule. Select the event and reward of the same pitch.')
  }
  return p
}
export function signposts(i: number) {
  return [1, 2].map((n) =>
    pairs.find((pair) => pair.includes(letters[i]) && pair.includes(letters[(i + n) % 5]))!,
  )
}
export const legendTypes = ['Artifact', 'Land', 'Enchantment', 'Creature'] as const
export interface FileState {
  editionVersion?: 2
  requireLegends?: boolean
  format?: 'cards' | 'authored'
  artVersion?: 2 | 3
  id: string
  seed: number
  ideas: string[]
  plan: Plan
  rows: string[]
}
// Saved numeric files predate explicit prices. A fresh file never guesses
// a pip from its chapter, even when the author supplied a bare number.
function historicalPrice(
  mana: string,
  school: (typeof SCHOOLS)[number],
  pair?: (typeof SCHOOLS)[number][],
) {
  const cost = Number(mana)
  if (!Number.isInteger(cost) || cost < (pair ? 2 : 1) || cost > 8) throw Error('Invalid cost')
  return { cost, symbols: pair ?? (cost >= 5 ? [school, school] : [school]) }
}
export type Issue = { slot: number; problem: string }
export function compileFile(file: FileState, recent: World[] = []) {
  const { id, seed, ideas, rows, plan: p } = file
  const authored = file.format === 'authored'
  validatePlan(p, false, authored, file.editionVersion)
  // Share the basic lands and token vocabulary with saved duels. None of the
  // 120 spells, creatures, costs, abilities or draft strategies come from Bell.
  const tokens = p.tokens.length === 2 ? ['', ...p.tokens] : p.tokens
  const extras: Card[] = Array.from({ length: 8 }, (_, i) => ({
    id: '',
    school: SCHOOLS[i % 5],
    bell: i < 5 ? 25 * (i + 1) : 121 + i,
    kind: i < 6 ? 'spell' : 'creature',
    name: tokens[i - 5] ?? '',
    subtype: i < 5 ? 'Basic land' : i === 5 ? 'Artifact token' : tokens[i - 5] + ' token',
    art: i < 5 ? 23 : i === 5 ? 19 : 0,
    rarity: 'common',
    cost: 0,
    symbols: [],
    power: Math.max(0, i - 5),
    health: Math.max(0, i - 5),
    text:
      i < 5
        ? 'Exhaust → Add one ' + color(SCHOOLS[i]) + ' mana.'
        : i === 5
          ? 'At the start of your first main phase, break all of these tokens. Each gives 1 colorless mana for that phase only.'
          : i === 6
            ? p.scout + '.'
            : 'A 2/2 creature token.',
  }))

  extras[6].keyword = p.scout as Card['keyword']
  const law = p.families ? undefined : composeLaw('', seed, p)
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
    ruleText: law?.text ?? p.hook!,
    bellLaw: law?.law,
    cards: [],
    extras,
    design: {
      commission: 2,
      ...(p.families ? { families: p.families.map((f) => ({ ...f })), hook: p.hook } : {}),
      ruleStory: p.ruleOptions?.find((o) => o.event === p.event)?.story,
      source: 'model',
      motifs: [...p.motifs],
      factions: [...p.factions],
      style: p.style,
      ...(p.process && { process: p.process }),
      ...(p.spot && { spot: p.spot }),
      lanes: p.lanes.map((s, i) => pairs[i] + ' · ' + laneText(s)),
    },
  }
  if (authored) {
    world.design!.independentArt = true
    if (file.artVersion) world.design!.artVersion = file.artVersion
    world.design!.illustrators = [...p.illustrators!]
  } else world.design!.illustrators = illustrators(world)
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
  if (law)
    world.ruleText = castRule(world.ruleText, p.tokens as Cast, p.ruleOptions ? p.scout : undefined)
  extras.slice(-3).forEach((c, i) => {
    c.subject = p.tokenScenes[i + p.tokens.length - 3]
    c.flavor = undefined
  })
  const used = new Set(extras.map((c) => designKey(c.name)))
  const issues: Issue[] = []
  for (let j = 0; j < 120; j++) {
    const i = Math.floor(j / 24),
      k = j % 24,
      bell = slot(j)
    try {
      const row = rows[j]
      if (typeof row === 'string' && !original(row))
        throw Error('Rewrite this row with original names and no artist or attribution phrasing')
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
      if (used.has(designKey(name))) throw Error('Duplicate card name')
      const nonCreature = [
        'Sorcery',
        'Instant',
        'Enchantment',
        'Artifact',
        'Legendary Enchantment',
        'Legendary Artifact',
        'Legendary Land',
      ].includes(subtype)
      const permanent = !nonCreature
      const isLand = subtype === 'Legendary Land'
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
      const requiredPair = k >= 22 ? [...lane].map((ch) => SCHOOLS[letters.indexOf(ch)]) : undefined
      if (isLand && requiredPair) throw Error('Signpost slot cannot be a land')
      const { cost, symbols } = isLand
        ? mana === '0' || mana === '-'
          ? { cost: 0, symbols: [] as (typeof SCHOOLS)[number][] }
          : (() => {
              throw Error('Legendary Land must have cost 0 or -')
            })()
        : authored
          ? authoredPrice(mana, school, requiredPair)
          : historicalPrice(mana, school, requiredPair)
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
        symbols,
        power: body ? +body[1] : 0,
        health: body ? +body[2] : 0,
        rarity: k < 12 ? 'common' : k === 21 ? 'mythic' : k >= 18 && k <= 20 ? 'rare' : 'uncommon',
        text: '',
        art: permanent
          ? 0
          : isLand
            ? 23
            : subtype.includes('Artifact')
              ? 19
              : subtype.includes('Enchantment')
                ? 20
                : subtype === 'Sorcery'
                  ? 22
                  : 21,
      }
      const offer = p.ruleOptions ? /(?:^|;)\s*offer\s*:\s*(\w+)\s*$/i.exec(script) : null
      applyScript(card, offer ? script.slice(0, offer.index) : script, world)
      if (offer) {
        const key = offer[1].toLowerCase() as Invocation
        if (!permanent || subtype.startsWith('Legendary'))
          throw Error('Only nonlegendary creatures can offer a replacement')
        if (!Object.hasOwn(outcomes, key) || key === p.reward || !law || !legalReward(law.law.event, key))
          throw Error('Choose a legal offer different from the normal reward')
        card.invocation = key
        card.text = invocationText(card, world) + ' ' + card.text
      }
      used.add(designKey(name))
      world.cards.push(card)
    } catch (e) {
      issues.push({ slot: bell, problem: e instanceof Error ? e.message : 'Invalid card' })
    }
  }
  if (issues.length) return { issues }
  if (file.requireLegends) {
    // Let the editor move the highlights between colors, but never lose a type in revision.
    const highlights = world.cards.filter(
      (c) => legendary(c) && (c.rarity === 'rare' || c.rarity === 'mythic'),
    )
    for (const type of legendTypes) {
      if (!highlights.some((c) => cardType(c) === type))
        issues.push({
          slot: 0,
          problem: 'Add a rare or mythic Legendary ' + type + ' that rewards a draft strategy.',
        })
    }
  }
  for (const [i, s] of SCHOOLS.entries()) {
    const creatures = world.cards.filter((c) => c.school === s && c.kind === 'creature')
    if (p.ruleOptions) {
      const chosen = creatures.filter((c) => c.invocation)
      if (
        chosen.length !== 3 ||
        !chosen.some((c) => c.rarity === 'common') ||
        new Set(chosen.map((c) => c.invocation)).size !== 3
      ) {
        issues.push({
          slot: i * 25 + 1,
          problem:
            color(s) +
            ' needs three different offers including one common. Current slots ' +
            (chosen.map((c) => c.bell + ' ' + c.invocation).join(', ') || 'none'),
        })
      }
    }
    if (
      creatures.length < 9 ||
      creatures.filter((c) => !c.subtype?.startsWith('Legendary')).length < 3 ||
      !creatures.some((c) => c.rarity === 'common' && !c.subtype?.startsWith('Legendary'))
    )
      issues.push({ slot: i * 25 + 1, problem: 'School needs nine creatures including a common' })
  }
  if (issues.length) return { issues }
  if (p.families) {
    if (file.editionVersion === 2) {
      if (!world.cards.some((c) => c.script!.keywords.length))
        issues.push({
          slot: 0,
          problem: 'Give creatures familiar evergreen keywords alongside the new mechanics.',
        })
      const prior = new Set(recent.flatMap((w) => w.design?.families?.map(familyKey) ?? []))
      for (const f of p.families)
        if (prior.has(familyKey(f)))
          issues.push({
            slot: 0,
            problem: f.name + ' repeats a recent trigger. Change its action or condition.',
          })
    }
    const rules = world.cards.flatMap((c) => c.script!.rules)
    const usedEffects = new Set(rules.flatMap((r) => r.modes.flat().map((e) => e.effect)))
    if (rules.some((r) => r.when === 'bottle') && !usedEffects.has('bottle'))
      issues.push({ slot: 0, problem: 'Add a source of stored mana or remove the unusable timing.' })
    const printed = [usedEffects.has('bottle'), usedEffects.has('summon'), usedEffects.has('beast')]
    world.extras = extras.filter((c) => c.bell! < 126 || printed[c.bell! - 126])
    // Rotate the art by seed and spread the introduction across mechanics,
    // colors and rarities. A cover is never an input to a game rule.
    const showcase: Card[] = []
    const choose = (pool: Card[]) => {
      const fresh = pool.filter((c) => !showcase.some((s) => c.school === s.school))
      const choices = fresh.length ? fresh : pool.filter((c) => !showcase.includes(c))
      if (choices.length && showcase.length < 3) showcase.push(choices[(seed >>> 0) % choices.length])
    }
    for (const [index, f] of p.families.entries()) {
      const members = world.cards.filter((c) => c.script!.rules.some((r) => r.family === index))
      const common = members.filter((c) => c.rarity === 'common')
      const payoffs = common.map((c) =>
        c
          .script!.rules.find((r) => r.family === index)!
          .modes.map((m) => m.map((e) => e.effect).join('+'))
          .sort()
          .join('/'),
      )
      if (new Set(payoffs).size < 2)
        issues.push({
          slot: 0,
          problem:
            f.name +
            ' (m' +
            (index + 1) +
            ') needs two commons with different payoffs. Current slots ' +
            (common.map((c) => c.bell).join(', ') || 'none'),
        })
      choose(members)
    }
    choose(world.cards.filter((c) => c.rarity === 'rare' || c.rarity === 'mythic'))
    choose(world.cards)
    world.design!.preview = showcase.map((c) => c.id)
  } else {
    world.design!.preview = [21, 46, 70].map((i) => world.cards[i].id)
    if (p.ruleOptions) {
      // Teach the choice on a cheap printed common, with room for its own text.
      const lead = world.cards
        .filter((c) => c.invocation && c.rarity === 'common')
        .sort((a, b) => a.cost - b.cost || a.text.length - b.text.length)[0]
      world.design!.preview = [
        lead.id,
        ...world.design!.preview!.filter((id) => id !== lead.id).slice(-2),
      ]
    } else buildInvocations(world, undefined)
  }
  castLibrary(world, p.motifs, recent)
  return { world: screenEdition(world), issues }
}
