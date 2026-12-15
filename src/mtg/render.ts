import type {
  Ability,
  CardDef,
  Color,
  Condition,
  ContinuousEffect,
  Cost,
  Effect,
  PermanentFilter,
  SpellFilter,
  TargetSpec,
  TokenDef,
  TriggerEvent,
} from './types'
import { KEYWORDS, keywordName } from './keywords'
import { costText } from './mana'

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)
const plural = (n: number, word: string) => word + (n === 1 ? '' : 's')

const colorName: Record<Color, string> = {
  W: 'white',
  U: 'blue',
  B: 'black',
  R: 'red',
  G: 'green',
}

export function filterText(filter?: PermanentFilter | SpellFilter): string {
  if (!filter) return 'permanent'
  const f = filter as PermanentFilter & SpellFilter
  const colors = f.colors?.map((c) => colorName[c]).join(' or ')
  const types = f.types?.join(' or ')
  const subtypes = f.subtypes?.join(' or ')
  let text = ''
  if (f.noncreature) text = 'noncreature spell'
  else if (subtypes) text = subtypes + (types ? ' ' + types : '')
  else if (types?.includes('land') && colors) text = colors + ' land'
  else if (types) text = types
  else if (colors) text = colors + ' permanent'
  else text = 'permanent'
  if (f.controller === 'you') text = text + (f.another ? ' you control other than this one' : ' you control')
  else if (f.controller === 'opponent') text = text + ' an opponent controls'
  if (f.keyword) text += ' with ' + keywordName(f.keyword)
  if (f.powerAtLeast != null) text += ' with power ' + f.powerAtLeast + ' or greater'
  if (f.powerAtMost != null) text += ' with power ' + f.powerAtMost + ' or less'
  if (f.toughnessAtLeast != null) text += ' with toughness ' + f.toughnessAtLeast + ' or greater'
  if (f.toughnessAtMost != null) text += ' with toughness ' + f.toughnessAtMost + ' or less'
  if (f.legendary) text = 'legendary ' + text
  if (f.attacking) text = 'attacking ' + text
  if (f.blocking) text = 'blocking ' + text
  return text
}

export function targetText(target?: TargetSpec): string {
  if (!target) return 'any target'
  const n = target.count ?? 1
  const prefix = target.upTo ? 'up to ' + n + ' ' : n > 1 ? n + ' ' : ''
  let noun: string
  switch (target.kind) {
    case 'self':
      noun = 'this creature'
      break
    case 'player':
      noun = 'player'
      break
    case 'opponent':
      noun = 'opponent'
      break
    case 'spell':
      noun = 'spell'
      break
    case 'creature': {
      const filter = target.filter as PermanentFilter | undefined
      const tapped = filter?.tapped ? 'tapped ' : filter?.attacking ? 'attacking ' : filter?.blocking ? 'blocking ' : ''
      noun = tapped + 'creature'
      if (filter?.controller === 'you') noun += ' you control'
      else if (filter?.controller === 'opponent') noun += ' an opponent controls'
      if (filter?.keyword) noun += ' with ' + keywordName(filter.keyword)
      break
    }
    case 'permanent':
      noun = filterText(target.filter) || 'permanent'
      break
    default:
      noun = filterText(target.filter) || 'target'
  }
  if (target.kind === 'opponent') return prefix + 'target opponent'
  if (target.kind === 'self') return noun
  if (target.kind === 'any') return prefix + 'any target'
  return prefix + 'target ' + noun
}

export function conditionText(condition?: Condition): string {
  if (!condition) return ''
  switch (condition.kind) {
    case 'always':
      return ''
    case 'control': {
      const n = condition.min ?? 1
      const noun = filterText({ ...condition.filter, controller: undefined })
      const plural = /creature$|permanent$|land$/.test(noun) ? noun + 's' : noun
      return 'you control ' + n + ' or more ' + plural
    }
    case 'opponentControls': {
      const n = condition.min ?? 1
      const noun = filterText({ ...condition.filter, controller: undefined })
      const plural = /creature$|permanent$|land$/.test(noun) ? noun + 's' : noun
      return 'an opponent controls ' + n + ' or more ' + plural
    }
    case 'life':
      return condition.atLeast != null
        ? `${condition.player === 'you' ? 'your' : 'an opponent’s'} life total is ${condition.atLeast} or more`
        : `${condition.player === 'you' ? 'your' : 'an opponent’s'} life total is ${condition.atMost} or less`
    case 'hand':
      return `you have ${condition.atLeast ?? 0} or more cards in hand`
    case 'graveyard':
      return `there are ${condition.atLeast ?? 0} or more cards in your graveyard`
    case 'lands':
      return `you control ${condition.atLeast ?? 0} or more lands`
    case 'source': {
      if (condition.powerAtLeast != null) return 'this creature’s power is ' + condition.powerAtLeast + ' or greater'
      if (condition.toughnessAtLeast != null) return 'this creature’s toughness is ' + condition.toughnessAtLeast + ' or greater'
      if (condition.keyword) return 'this creature has ' + keywordName(condition.keyword)
      return 'this creature meets the condition'
    }
    case 'spell':
      return 'the spell is a ' + filterText(condition.filter)
    case 'kicked':
      return 'this spell was kicked'
    case 'attacking':
      return 'this creature is attacking'
    case 'blocking':
      return 'this creature is blocking'
    case 'blocked':
      return 'this creature is blocked'
    case 'unblocked':
      return 'this creature isn’t blocked'
    case 'not':
      return 'not (' + conditionText(condition.condition) + ')'
    case 'and':
      return condition.conditions.map(conditionText).join(' and ')
    case 'or':
      return condition.conditions.map(conditionText).join(' or ')
  }
}

export function triggerText(event: TriggerEvent): string {
  const f = event.filter as PermanentFilter | undefined
  const spell = event.filter as SpellFilter | undefined
  switch (event.event) {
    case 'enters': {
      if (event.subject === 'self') return 'When this creature enters'
      const controller = f?.controller === 'you' ? ' you control' : f?.controller === 'opponent' ? ' an opponent controls' : ''
      const noun = event.subject === 'land' ? 'a land' : event.subject === 'creature' ? 'a creature' : filterText(f)
      return 'Whenever ' + noun + controller + ' enters'
    }
    case 'dies':
      return event.subject === 'self'
        ? 'When this creature dies'
        : 'Whenever ' + (event.subject === 'creature' ? 'a creature' : filterText(f)) + (f?.controller === 'you' ? ' you control' : '') + ' dies'
    case 'leaves':
      return event.subject === 'self' ? 'When this creature leaves the battlefield' : 'Whenever ' + filterText(f) + ' leaves the battlefield'
    case 'attacks':
      return event.subject === 'self'
        ? 'Whenever this creature attacks'
        : 'Whenever ' + (event.subject === 'creature' ? 'a creature' : filterText(f)) + (f?.controller === 'you' ? ' you control' : '') + ' attacks'
    case 'blocks':
      return event.subject === 'self' ? 'Whenever this creature blocks' : 'Whenever ' + (event.subject === 'creature' ? 'a creature' : filterText(f)) + ' blocks'
    case 'becomesBlocked':
      return 'Whenever this creature becomes blocked'
    case 'dealsDamage':
      return 'Whenever this creature deals ' + (event.combatOnly ? 'combat ' : '') + 'damage to ' + (event.to === 'player' ? 'a player' : event.to === 'creature' ? 'a creature' : 'a permanent')
    case 'isDealtDamage':
      return 'Whenever this creature is dealt damage'
    case 'casts':
      return event.subject === 'opponent'
        ? 'Whenever an opponent casts a spell'
        : 'Whenever you cast a ' + (spell?.noncreature ? 'noncreature spell' : 'spell')
    case 'draws':
      return event.subject === 'opponent' ? 'Whenever an opponent draws a card' : 'Whenever you draw a card'
    case 'discards':
      return event.subject === 'opponent' ? 'Whenever an opponent discards a card' : 'Whenever you discard a card'
    case 'sacrifices':
      return event.subject === 'opponent' ? 'Whenever an opponent sacrifices a permanent' : 'Whenever you sacrifice a permanent'
    case 'gainsLife':
      return event.subject === 'opponent' ? 'Whenever an opponent gains life' : 'Whenever you gain life'
    case 'losesLife':
      return event.subject === 'opponent' ? 'Whenever an opponent loses life' : 'Whenever you lose life'
    case 'beginStep':
      return 'At the beginning of ' + (event.subject === 'opponent' ? 'an opponent’s ' : 'your ') + (event.step === 'upkeep' ? 'upkeep' : event.step === 'end' ? 'end step' : event.step ?? 'turn')
    case 'endStep':
      return 'At the beginning of ' + (event.subject === 'opponent' ? 'an opponent’s ' : 'your ') + (event.step === 'end' ? 'end step' : event.step ?? 'end step')
    default:
      return ''
  }
}

export function effectText(effect: Effect): string {
  switch (effect.kind) {
    case 'damage':
      return 'deals ' + effect.amount + ' damage to ' + (targetText(effect.target) || 'any target')
    case 'draw':
      return (effect.player === 'opponent' ? 'target opponent draws ' : 'draw ') + effect.amount + ' ' + plural(effect.amount, 'card')
    case 'discard':
      return (effect.player === 'opponent' ? 'target opponent discards ' : 'discard ') + effect.amount + ' ' + plural(effect.amount, 'card') + (effect.random ? ' at random' : '')
    case 'mill':
      return (effect.player === 'opponent' ? 'target opponent mills ' : 'mill ') + effect.amount + ' ' + plural(effect.amount, 'card')
    case 'gainLife':
      return (effect.player === 'opponent' ? 'target opponent gains ' : 'gain ') + effect.amount + ' life'
    case 'loseLife':
      return (effect.player === 'opponent' ? 'target opponent loses ' : 'lose ') + effect.amount + ' life'
    case 'pump':
      return targetText(effect.target) + ' gets +' + effect.power + '/+' + effect.toughness + (effect.duration === 'endOfTurn' ? ' until end of turn' : '')
    case 'grantKeyword':
      return targetText(effect.target) + ' gains ' + keywordName(effect.keyword) + (effect.duration === 'endOfTurn' ? ' until end of turn' : '')
    case 'createToken':
      return 'create ' + (effect.count ?? 1) + ' ' + tokenText(effect.token) + ' token' + plural(effect.count ?? 1, '')
    case 'putCounter':
      return 'put ' + effect.amount + ' ' + effect.counter + ' counter' + plural(effect.amount, '') + ' on ' + targetText(effect.target)
    case 'removeCounter':
      return 'remove ' + effect.amount + ' ' + effect.counter + ' counter' + plural(effect.amount, '') + ' from ' + targetText(effect.target)
    case 'destroy':
      return 'destroy ' + targetText(effect.target)
    case 'exile':
      return 'exile ' + targetText(effect.target)
    case 'sacrifice':
      return 'sacrifice ' + targetText(effect.target)
    case 'returnToHand':
      return 'return ' + targetText(effect.target) + ' to its owner’s hand'
    case 'tap':
      return 'tap ' + targetText(effect.target)
    case 'untap':
      return 'untap ' + targetText(effect.target)
    case 'addMana':
      return 'add ' + effect.amount + ' ' + (effect.color && effect.color !== 'any' ? (effect.color === 'C' ? 'colorless' : colorName[effect.color]) + ' ' : '') + 'mana' + (effect.color === 'any' || !effect.color ? ' of any color' : '')
    case 'scry':
      return 'scry ' + effect.amount
    case 'surveil':
      return 'surveil ' + effect.amount
    case 'fight':
      return targetText(effect.target) + ' fights ' + targetText(effect.target2)
    case 'counterSpell':
      return 'counter ' + targetText(effect.target)
    case 'preventDamage':
      return 'prevent the next ' + effect.amount + ' damage to ' + targetText(effect.target)
    case 'sequence':
      return effect.effects.map(effectText).join(', then ')
    case 'conditional':
      return 'if ' + conditionText(effect.condition) + ', ' + effect.then.map(effectText).join(', then ') + (effect.else?.length ? ', otherwise, ' + effect.else.map(effectText).join(', then ') : '')
  }
}

export function tokenText(token: TokenDef): string {
  const colors = token.colors.map((c) => colorName[c]).join(' ')
  const types = token.subtypes.length ? token.subtypes.join(' ') : token.types.join(' ')
  const keywords = token.keywords?.length ? ' with ' + token.keywords.map((k) => keywordName(k)).join(' and ') : ''
  const stats = token.types.includes('creature') ? token.power + '/' + token.toughness + ' ' : ''
  return (colors ? colors + ' ' : '') + stats + types + keywords
}

export function costLine(cost: Cost): string {
  const parts: string[] = []
  if (cost.mana) parts.push(costText(cost.mana))
  if (cost.tap) parts.push('{T}')
  if (cost.sacrifice) parts.push('Sacrifice ' + (cost.sacrifice === 'self' ? 'this permanent' : filterText(cost.sacrifice)))
  if (cost.discard) parts.push('Discard a card')
  if (cost.payLife) parts.push('Pay ' + cost.payLife + ' life')
  if (cost.exileGraveyard) parts.push('Exile a card from your graveyard')
  return parts.join(', ')
}

export function abilityText(ability: Ability, includeKeyword = true): string {
  switch (ability.kind) {
    case 'keyword': {
      let text = keywordName(ability.keyword)
      if (ability.keyword === 'ward' && ability.value != null) text += ' {' + ability.value + '}'
      if (ability.keyword === 'protection' && ability.color) text += ' from ' + colorName[ability.color]
      return text
    }
    case 'triggered': {
      const body =
        triggerText(ability.event) +
        (ability.condition ? ', if ' + conditionText(ability.condition) : '') +
        ', ' +
        (ability.optional ? 'you may ' : '') +
        ability.effects.map(effectText).join(', then ') +
        '.' +
        (ability.oncePerTurn ? ' This ability triggers only once each turn.' : '')
      if (ability.keyword && includeKeyword) return ability.keyword + ' — ' + body
      return body
    }
    case 'activated':
      return costLine(ability.cost) + ': ' + ability.effects.map(effectText).join(', then ') + '.'
    case 'static':
      return cap(continuousText(ability.effect))
    case 'spell':
      return cap(ability.effects.map(effectText).join(', then ')) + '.'
    case 'mana': {
      let produced: string
      if (ability.produces.any) produced = 'one mana of any color'
      else if (ability.produces.anyOf?.length) produced = 'one mana of any of those colors'.replace('those colors', ability.produces.anyOf.map((c) => colorName[c]).join(' or '))
      else {
        const colors = Object.entries(ability.produces.colors ?? {}).flatMap(([c, n]) => Array(n ?? 0).fill('{' + c + '}'))
        const colorless = Array(ability.produces.colorless ?? 0).fill('{C}')
        produced = [...colors, ...colorless].join('')
      }
      return '{T}: Add ' + produced + '.'
    }
    case 'kicker':
      return 'Kicker ' + costText(ability.cost) + ' (You may pay an additional ' + costText(ability.cost) + ' as you cast this spell.)'
    case 'flashback':
      return 'Flashback ' + costText(ability.cost) + ' (You may cast this card from your graveyard for its flashback cost. Then exile it.)'
    case 'cycling':
      return 'Cycling ' + costText(ability.cost) + ' (' + costText(ability.cost) + ', Discard this card: Draw a card.)'
    default:
      return ''
  }
}

export function continuousText(effect: ContinuousEffect): string {
  const noun = () => {
    const controller = effect.filter.controller
    const base = filterText({ ...effect.filter, controller: undefined })
    const plural = base.endsWith('s') ? base : base + 's'
    return plural + (controller === 'you' ? ' you control' : controller === 'opponent' ? ' an opponent controls' : '')
  }
  switch (effect.kind) {
    case 'pump':
      return noun() + ' get +' + effect.power + '/+' + effect.toughness + (effect.duration === 'endOfTurn' ? ' until end of turn' : '') + '.'
    case 'grantKeyword':
      return noun() + ' have ' + keywordName(effect.keyword) + (effect.duration === 'endOfTurn' ? ' until end of turn' : '') + '.'
    case 'loseKeyword':
      return noun() + ' lose ' + keywordName(effect.keyword) + (effect.duration === 'endOfTurn' ? ' until end of turn' : '') + '.'
    case 'cantBlock':
      return noun() + ' can’t block' + (effect.duration === 'endOfTurn' ? ' this turn' : '') + '.'
    case 'cantAttack':
      return noun() + ' can’t attack' + (effect.duration === 'endOfTurn' ? ' this turn' : '') + '.'
    case 'cantBeBlocked':
      return noun() + ' can’t be blocked' + (effect.duration === 'endOfTurn' ? ' this turn' : '') + '.'
    case 'costModifier':
      return 'Spells cost ' + (effect.delta > 0 ? 'an additional ' : '') + Math.abs(effect.delta) + (effect.delta > 0 ? ' more' : ' less') + ' to cast.'
  }
}

export function cardTypeLine(card: CardDef): string {
  const supertypes = card.supertypes.map((s) => s[0].toUpperCase() + s.slice(1))
  const types = card.types.map((t) => t[0].toUpperCase() + t.slice(1))
  return [...supertypes, ...types].join(' ') + (card.subtypes.length ? ' — ' + card.subtypes.join(' ') : '')
}

export function cardText(card: CardDef, includeKeyword = true): string {
  return card.abilities.map((a) => abilityText(a, includeKeyword)).join('\n')
}

export function cardKeywords(card: CardDef): string {
  return card.abilities.filter((a) => a.kind === 'keyword').map((a) => abilityText(a)).join(', ')
}

export function keywordReminderText(keyword: string, value?: number): string {
  const entry = KEYWORDS[keyword as keyof typeof KEYWORDS]
  if (!entry) return ''
  if (keyword === 'ward' && value != null) return entry.reminder.replace('{N}', '{' + value + '}')
  return entry.reminder
}
