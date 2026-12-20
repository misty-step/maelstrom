import { abilityText, timingText } from './bell/script'
import { castOf, invocationBody } from './bell/words'
import { color } from './colors'
import { cardType, hasUndertow, pips, trait } from './edition'
import { familyText } from './families'
import { signatureText } from './mechanic'
import type { Card, Keyword, World } from './world'

// Internal names and printed text belong to the saved set. Translate them at
// the table so old games, new games and archived cards use the same vocabulary.
const keywords: Record<Keyword, [name: string, reminder: string]> = {
  Haste: ['Haste', 'This creature can attack the turn it enters the battlefield.'],
  Flying: ['Flying', 'Only creatures with Flying or Reach can block this creature.'],
  Guard: ['Reach', 'This creature can block creatures with Flying.'],
  Lifesteal: ['Lifelink', 'Whenever this creature deals damage, you gain that much life.'],
  Venom: ['Deathtouch', 'Any damage this creature deals to another creature is lethal.'],
  Trample: ['Trample', 'Excess damage from this attacking creature goes to the defending player.'],
  Shield: ['Shield', 'Prevent all damage from the next hit to this creature, then remove its Shield.'],
  Vigilance: ['Vigilance', 'Attacking doesn’t exhaust this creature. It can still block.'],
}

export function keywordName(k: Keyword) {
  return keywords[k][0]
}
export function keywordText(k: Keyword) {
  return keywords[k][1]
}

// The number is generic. It can be paid with colored or colorless mana.
export function costLabel(c: Card, cost = c.cost) {
  if (cardType(c) === 'Land') return 'Land · free'
  if (c.bell && c.bell > 125) return 'Token'
  if (!cost) return '0 mana'
  const required = c.symbols ?? Array.from({ length: pips(c) }, () => c.school)
  const counts = new Map<typeof c.school, number>()
  for (const s of required) counts.set(s, (counts.get(s) ?? 0) + 1)
  const parts = Array.from(counts, ([s, n]) => n + ' ' + color(s))
  const generic = cost - required.length
  if (generic > 0) parts.push(parts.length ? generic + ' of any kind' : 'any kind')
  return cost + ' mana · ' + parts.join(' + ')
}

function shortEffect(c: Card) {
  const n = c.amount
  switch (c.effect) {
    case 'blast':
      return 'Deal ' + n + ' to each enemy creature.'
    case 'burn':
      return 'Deal ' + n + ' damage.'
    case 'rally':
      return 'Your creatures get +' + n + '/+' + n + '.'
    case 'heal':
      return 'Gain ' + n + ' life.'
    default:
      return c.text
  }
}

export function printed(c: Card, modern = true, responses = true): string {
  if (c.bell) return c.text
  if (modern && cardType(c) === 'Land') return 'Provides 1 ' + color(c.school) + ' mana each turn.'
  if (c.kind === 'creature') {
    const ability = c.keyword ? keywordName(c.keyword) : ''
    if (modern && c.signature && c.signatureName)
      return [ability, signatureText(c.signature, c.signatureName, true)].filter(Boolean).join(' · ')
    return [ability, modern && trait(c, true)].filter(Boolean).join(' · ')
  }
  if (!modern) return c.text
  if (responses && hasUndertow(c)) return c.text + ' Or use Undertow.'
  if (c.art === 22) return shortEffect(c) + ' ' + trait(c, true)
  return trait(c, true) || c.text
}

function spellRules(c: Card) {
  const n = c.amount
  // Permanent slots retain a legacy spell effect for first-edition games.
  // It is never resolved on a second-edition artifact or enchantment.
  const type = cardType(c)
  if (type === 'Artifact' || type === 'Enchantment') return ''
  switch (c.effect) {
    case 'burn':
      return 'Deal ' + n + ' damage to your opponent or target creature they control.'
    case 'grow':
      return 'Target creature you control gets +' + n + '/+' + n + ' permanently.'
    case 'rally':
      return 'Each creature you control gets +' + n + '/+' + n + ' permanently.'
    case 'frost':
      return (
        'Freeze target opposing creature for ' +
        n +
        ' of its controller’s turns, counting this turn if it’s theirs.'
      )
    case 'siphon':
      return 'Deal ' + n + ' damage to your opponent. You gain ' + n + ' life.'
    case 'heal':
      return 'You gain ' + n + ' life.'
    default:
      return c.text
  }
}

export function cardRules(c: Card, modern = true, responses = true): string {
  if (c.bell) return c.text
  if (modern && cardType(c) === 'Land') return 'Provides 1 ' + color(c.school) + ' mana each turn.'
  const ability = c.keyword ? keywordName(c.keyword) + ' · ' + keywordText(c.keyword) : ''
  const base = c.kind === 'creature' ? ability : modern ? spellRules(c) : c.text
  const option =
    modern && responses && hasUndertow(c)
      ? 'Undertow · Instead of freezing a creature, you may counter the opposing spell next to resolve if its cost is no greater than the number of blue lands you control.'
      : ''
  const special = modern && c.signature && c.signatureName && signatureText(c.signature, c.signatureName)
  return [base, option, special, modern && trait(c)].filter(Boolean).join(' ')
}

export type RuleSegment =
  | { kind: 'keywords'; keywords: string[] }
  | { kind: 'family'; name: string; trigger: string; effect: string }
  | { kind: 'activated'; cost: string; effect: string }
  | { kind: 'triggered'; trigger: string; effect: string }
  | { kind: 'mana'; cost: string; effect: string }
  | { kind: 'text'; body: string }

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)

const legacyKeywords = new Set([
  'Flying',
  'Reach',
  'Haste',
  'Ambush',
  'Menace',
  'Trample',
  'Vigilance',
  'Venom',
  'Lifesteal',
  'Shield',
  'Double strike',
])

function legacyBellSegments(c: Card, world?: World | null): RuleSegment[] {
  const raw = c.text.trim()
  if (!raw) return []
  if (c.bell && c.bell > 125) {
    if (c.keyword && raw === c.keyword + '.') return [{ kind: 'keywords', keywords: [c.keyword] }]
    return [{ kind: 'text', body: raw }]
  }
  const segments: RuleSegment[] = []
  let rest = raw
  if (c.invocation && world) {
    const prefix = world.ruleName + ' — '
    if (rest.startsWith(prefix)) {
      const body = invocationBody(c, world)
      segments.push({ kind: 'family', name: world.ruleName, trigger: '', effect: body })
      rest = rest.slice(prefix.length + body.length).trim()
    }
  }
  if (!rest) return segments
  // Split legacy prose cleanly on ability boundaries while keeping multi-sentence abilities intact.
  const sentences = rest.split(/(?<=\.)\s+/).filter(Boolean)
  let i = 0
  while (i < sentences.length) {
    const s = sentences[i]
    const bare = s.endsWith('.') ? s.slice(0, -1) : s
    const kwCandidates = bare.split(/,\s*/)
    if (kwCandidates.length > 0 && kwCandidates.every((k) => legacyKeywords.has(k) || /^Bequeath \d+$/.test(k))) {
      const prev = segments.at(-1)
      if (prev?.kind === 'keywords') prev.keywords.push(...kwCandidates)
      else segments.push({ kind: 'keywords', keywords: kwCandidates })
      i++
      continue
    }
    const dashAt = s.indexOf(' — ')
    if (dashAt > 0 && dashAt < 32) {
      const name = s.slice(0, dashAt)
      let effect = s.slice(dashAt + 3)
      while (i + 1 < sentences.length && !/^(?:When|Whenever|At the|The first time|Crack —)/.test(sentences[i + 1])) {
        const nextBare = sentences[i + 1].replace(/\.$/, '')
        if (legacyKeywords.has(nextBare)) break
        effect += ' ' + sentences[++i]
      }
      segments.push({ kind: 'family', name, trigger: '', effect })
      i++
      continue
    }
    const arrowAt = s.indexOf(' → ')
    if (arrowAt > 0) {
      const cost = s.slice(0, arrowAt)
      const effect = s.slice(arrowAt + 3)
      segments.push({ kind: cardType(c) === 'Land' && cost === 'Exhaust' ? 'mana' : 'activated', cost, effect })
      i++
      continue
    }
    if (/^(?:When|Whenever|At the beginning of|The first time)\b/.test(s)) {
      const comma = s.indexOf(', ')
      if (comma > 0) {
        const trigger = s.slice(0, comma)
        let effect = s.slice(comma + 2)
        while (
          i + 1 < sentences.length &&
          /^(?:If you do|Void |It |You may |Choose )/.test(sentences[i + 1])
        ) {
          effect += ' ' + sentences[++i]
        }
        segments.push({ kind: 'triggered', trigger, effect })
        i++
        continue
      }
    }
    let body = s
    while (
      i + 1 < sentences.length &&
      !/^(?:When|Whenever|At the beginning of|The first time|Crack —)/.test(sentences[i + 1]) &&
      !sentences[i + 1].includes(' → ')
    ) {
      const nextBare = sentences[i + 1].replace(/\.$/, '')
      if (legacyKeywords.has(nextBare)) break
      body += ' ' + sentences[++i]
    }
    segments.push({ kind: 'text', body })
    i++
  }
  return segments
}

export function cardRuleSegments(
  c: Card,
  world?: World | null,
  modern = true,
  responses = true,
  brief = false,
): RuleSegment[] {
  if (c.script) {
    const needsFamily = c.script.rules.some((r) => r.family !== undefined)
    if (needsFamily && !world?.design?.families?.length) return legacyBellSegments(c, world)
    const segments: RuleSegment[] = []
    const cast = castOf(world)
    if (cardType(c) === 'Land') {
      segments.push({ kind: 'mana', cost: 'Exhaust', effect: 'Add one ' + color(c.school) + ' mana.' })
    }
    if (c.invocation && world) {
      segments.push({ kind: 'family', name: world.ruleName, trigger: '', effect: invocationBody(c, world) })
    }
    if (c.script.keywords.length > 0) {
      segments.push({ kind: 'keywords', keywords: [...c.script.keywords] })
    }
    for (const rule of c.script.rules) {
      const effect = abilityText(rule, cast)
      if (rule.when === 'cast') {
        segments.push({ kind: 'text', body: cap(effect) + '.' })
      } else if (/^tap[1-4]$/.test(rule.when)) {
        segments.push({
          kind: 'activated',
          cost: 'Pay ' + rule.when[3] + ' mana and exhaust this',
          effect: cap(effect) + '.',
        })
      } else if (rule.family !== undefined && world?.design?.families?.[rule.family]) {
        const fam = world.design.families[rule.family]
        segments.push({
          kind: 'family',
          name: fam.name,
          trigger: familyText(fam),
          effect: effect + '.',
        })
      } else {
        const trigger = timingText(rule.when)
        if (trigger) segments.push({ kind: 'triggered', trigger, effect: effect + '.' })
        else segments.push({ kind: 'text', body: cap(effect) + '.' })
      }
    }
    return segments
  }
  if (c.bell) return legacyBellSegments(c, world)
  if (modern && cardType(c) === 'Land') {
    return [{ kind: 'text', body: 'Provides 1 ' + color(c.school) + ' mana each turn.' }]
  }
  const segments: RuleSegment[] = []
  if (c.kind === 'creature') {
    if (c.keyword) segments.push({ kind: 'keywords', keywords: [keywordName(c.keyword)] })
    if (modern && c.signature && c.signatureName) {
      const full = signatureText(c.signature, c.signatureName)
      const comma = full.indexOf(', ')
      segments.push({
        kind: 'family',
        name: c.signatureName,
        trigger: comma > 0 ? full.slice(0, comma) : '',
        effect: comma > 0 ? full.slice(comma + 2) : full,
      })
    }
    const extra = modern ? trait(c) : ''
    if (extra) segments.push({ kind: 'text', body: extra })
    return segments
  }
  const type = cardType(c)
  const base = !modern
    ? c.text
    : type === 'Artifact' || type === 'Enchantment'
      ? ''
      : brief
        ? c.art === 22
          ? shortEffect(c)
          : c.text
        : spellRules(c)
  if (base) segments.push({ kind: 'text', body: base })
  if (modern && responses && hasUndertow(c)) {
    segments.push({
      kind: 'family',
      name: 'Undertow',
      trigger: '',
      effect: brief
        ? 'Or use Undertow.'
        : 'Instead of freezing a creature, you may counter the opposing spell next to resolve if its cost is no greater than the number of blue lands you control.',
    })
  }
  const extra = modern ? trait(c, brief) : ''
  if (extra) segments.push({ kind: 'text', body: extra })
  return segments
}
