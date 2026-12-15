import type {
  Ability,
  ActiveEffect,
  CardDef,
  CardInstance,
  CardView,
  Condition,
  ContinuousEffect,
  Cost,
  Effect,
  GameConfig,
  GameState,
  GameView,
  KnownKeyword,
  LogEntry,
  ManaCost,
  ManaPool,
  PendingDecision,
  PermanentFilter,
  PlayerId,
  PlayerState,
  PlayerView,
  SpellFilter,
  StackObject,
  StackView,
  Step,
  TargetRef,
  TargetSpec,
  TokenDef,
  TriggerEvent,
  TriggeredAbility,
  Zone,
} from './types'
import { COLORS } from './types'
import { KEYWORDS, keywordName } from './keywords'
import {
  autoPay,
  commitPayment,
  costText,
  emptyMana,
  emptyPool,
  isLand,
  manaAbilities,
  manaValue,
} from './mana'
import { abilityText, cardText, cardTypeLine, conditionText, effectText, targetText } from './render'

// ---------- deterministic helpers ----------

function rng(state: GameState): number {
  state.rng = (Math.imul(state.rng, 1664525) + 1013904223) >>> 0
  return state.rng / 4294967296
}

function shuffle<T>(state: GameState, list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng(state) * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

function note(state: GameState, text: string, player?: PlayerId, card?: string) {
  state.log.push({ seq: (state.log.at(-1)?.seq ?? 0) + 1, turn: state.turn, text, player, card })
  if (state.log.length > 240) state.log.shift()
}

function other(state: GameState, player: PlayerId): PlayerId {
  return Object.keys(state.players).find((id) => id !== player)!
}

function newInstance(state: GameState, def: CardDef, owner: PlayerId, zone: Zone): CardInstance {
  return {
    iid: 'c' + state.nextId++,
    def,
    owner,
    controller: owner,
    zone,
    tapped: false,
    damage: 0,
    counters: {},
  }
}

function otherPlayer(state: GameState, player: PlayerId) {
  return state.players[other(state, player)]
}

function totalManaValue(card: CardDef) {
  return manaValue(card.cost)
}

// ---------- computed characteristics ----------

function equipmentBonus(state: GameState, permanent: CardInstance) {
  let power = 0
  let toughness = 0
  for (const e of state.effects) {
    if (e.effect.kind !== 'pump') continue
    if (e.source != null && e.source !== permanent.iid) continue
    if (!matchesPermanent(state, permanent, e.effect.filter, e.controller)) continue
    power += e.effect.power
    toughness += e.effect.toughness
  }
  for (const source of state.battlefield) {
    for (const ability of source.def.abilities) {
      if (ability.kind !== 'static' || ability.effect.kind !== 'pump') continue
      if (ability.condition && !matchesCondition(state, ability.condition, source.controller, source)) continue
      if (!matchesPermanent(state, permanent, ability.effect.filter, source.controller)) continue
      if (ability.effect.filter.another && source.iid === permanent.iid) continue
      power += ability.effect.power
      toughness += ability.effect.toughness
    }
  }
  return { power, toughness }
}

export function effectivePower(state: GameState, permanent: CardInstance): number {
  const counters = (permanent.counters['+1/+1'] ?? 0) - (permanent.counters['-1/-1'] ?? 0)
  return Math.max(0, (permanent.def.power ?? 0) + counters + equipmentBonus(state, permanent).power)
}

export function effectiveToughness(state: GameState, permanent: CardInstance): number {
  const counters = (permanent.counters['+1/+1'] ?? 0) - (permanent.counters['-1/-1'] ?? 0)
  return Math.max(0, (permanent.def.toughness ?? 0) + counters + equipmentBonus(state, permanent).toughness)
}

export function hasKeyword(state: GameState, permanent: CardInstance, keyword: string): boolean {
  let found = false
  for (const a of permanent.def.abilities)
    if (a.kind === 'keyword' && a.keyword === keyword) found = true
  for (const source of state.battlefield) {
    for (const a of source.def.abilities) {
      if (a.kind !== 'static') continue
      if (a.condition && !matchesCondition(state, a.condition, source.controller, source)) continue
      if (!matchesPermanent(state, permanent, a.effect.filter, source.controller)) continue
      if (a.effect.kind === 'grantKeyword' && a.effect.keyword === keyword) found = true
      if (a.effect.kind === 'loseKeyword' && a.effect.keyword === keyword) found = false
    }
  }
  for (const e of state.effects) {
    if (e.effect.kind !== 'grantKeyword' && e.effect.kind !== 'loseKeyword') continue
    if (!matchesPermanent(state, permanent, e.effect.filter, e.controller)) continue
    if (e.effect.kind === 'grantKeyword' && e.effect.keyword === keyword) found = true
    if (e.effect.kind === 'loseKeyword' && e.effect.keyword === keyword) found = false
  }
  return found
}

export function wardCost(state: GameState, permanent: CardInstance): number {
  for (const a of permanent.def.abilities)
    if (a.kind === 'keyword' && a.keyword === 'ward') return a.value ?? 0
  return 0
}

export function hasProtection(state: GameState, permanent: CardInstance, color: string): boolean {
  for (const a of permanent.def.abilities)
    if (a.kind === 'keyword' && a.keyword === 'protection' && a.color === color) return true
  return false
}

export function isCreature(state: GameState, permanent: CardInstance) {
  return permanent.def.types.includes('creature')
}

export function isType(permanent: CardInstance, type: string) {
  return permanent.def.types.includes(type as never)
}

export function landCount(state: GameState, player: PlayerId) {
  return state.battlefield.filter((p) => p.controller === player && isLand(p.def)).length
}

// ---------- filters and conditions ----------

export function matchesPermanent(
  state: GameState,
  permanent: CardInstance,
  filter: PermanentFilter | undefined,
  controller: PlayerId,
): boolean {
  if (!filter) return true
  if (filter.controller === 'you' && permanent.controller !== controller) return false
  if (filter.controller === 'opponent' && permanent.controller === controller) return false
  if (filter.types?.length && !filter.types.some((t) => permanent.def.types.includes(t))) return false
  if (filter.subtypes?.length && !filter.subtypes.some((t) => permanent.def.subtypes.includes(t))) return false
  if (filter.colors?.length && !filter.colors.some((c) => permanent.def.colors.includes(c))) return false
  if (filter.tapped != null && permanent.tapped !== filter.tapped) return false
  if (filter.untapped != null && permanent.tapped === filter.untapped) return false
  if (filter.attacking != null && state.combat?.attackers.includes(permanent.iid) !== filter.attacking) return false
  if (filter.blocking != null) {
    const blocking = Object.values(state.combat?.blockers ?? {}).some((ids) => ids.includes(permanent.iid))
    if (blocking !== filter.blocking) return false
  }
  if (filter.powerAtLeast != null && effectivePower(state, permanent) < filter.powerAtLeast) return false
  if (filter.powerAtMost != null && effectivePower(state, permanent) > filter.powerAtMost) return false
  if (filter.toughnessAtLeast != null && effectiveToughness(state, permanent) < filter.toughnessAtLeast) return false
  if (filter.toughnessAtMost != null && effectiveToughness(state, permanent) > filter.toughnessAtMost) return false
  if (filter.keyword && !hasKeyword(state, permanent, filter.keyword)) return false
  if (filter.legendary && !permanent.def.supertypes.includes('legendary')) return false
  if (filter.nonToken && permanent.isToken) return false
  return true
}

export function matchesSpell(
  state: GameState,
  spell: StackObject,
  filter: SpellFilter | undefined,
  controller: PlayerId,
): boolean {
  if (!filter) return true
  if (filter.controller === 'you' && spell.controller !== controller) return false
  if (filter.controller === 'opponent' && spell.controller === controller) return false
  const card = spell.card?.def
  if (!card) return false
  if (filter.types?.length && !filter.types.some((t) => card.types.includes(t))) return false
  if (filter.colors?.length && !filter.colors.some((c) => card.colors.includes(c))) return false
  if (filter.noncreature && card.types.includes('creature')) return false
  if (filter.manaValueAtMost != null && manaValue(card.cost) > filter.manaValueAtMost) return false
  if (filter.manaValueAtLeast != null && manaValue(card.cost) < filter.manaValueAtLeast) return false
  return true
}

export function matchesCondition(
  state: GameState,
  condition: Condition | undefined,
  controller: PlayerId,
  source?: CardInstance,
  ctx?: { spell?: StackObject; kicked?: boolean; eventPlayer?: PlayerId },
): boolean {
  if (!condition) return true
  const player = state.players[controller]
  const foe = otherPlayer(state, controller)
  switch (condition.kind) {
    case 'always':
      return true
    case 'control': {
      const n = state.battlefield.filter((p) => p.controller === controller && matchesPermanent(state, p, condition.filter, controller)).length
      return (condition.min == null || n >= condition.min) && (condition.max == null || n <= condition.max)
    }
    case 'opponentControls': {
      const n = state.battlefield.filter((p) => p.controller !== controller && matchesPermanent(state, p, condition.filter, controller)).length
      return (condition.min == null || n >= condition.min) && (condition.max == null || n <= condition.max)
    }
    case 'life':
      return (condition.atLeast == null || (condition.player === 'you' ? player.life : foe.life) >= condition.atLeast) &&
        (condition.atMost == null || (condition.player === 'you' ? player.life : foe.life) <= condition.atMost)
    case 'hand':
      return (condition.player === 'you' ? player.hand.length : foe.hand.length) >= (condition.atLeast ?? 0)
    case 'graveyard':
      return (condition.player === 'you' ? player.graveyard.length : foe.graveyard.length) >= (condition.atLeast ?? 0)
    case 'lands':
      return landCount(state, condition.player === 'you' ? controller : other(state, controller)) >= (condition.atLeast ?? 0)
    case 'source': {
      if (!source) return false
      if (condition.keyword && !hasKeyword(state, source, condition.keyword)) return false
      if (condition.powerAtLeast != null && effectivePower(state, source) < condition.powerAtLeast) return false
      if (condition.toughnessAtLeast != null && effectiveToughness(state, source) < condition.toughnessAtLeast) return false
      return true
    }
    case 'spell':
      return !!ctx?.spell && matchesSpell(state, ctx.spell, condition.filter, controller)
    case 'kicked':
      return !!ctx?.kicked
    case 'attacking':
      return !!source && !!state.combat?.attackers.includes(source.iid)
    case 'blocking':
      return !!source && Object.values(state.combat?.blockers ?? {}).some((ids) => ids.includes(source.iid))
    case 'blocked':
      return !!source && !!state.combat && Object.entries(state.combat.blockers).some(([attacker, ids]) => attacker === source.iid && ids.length > 0)
    case 'unblocked':
      return !!source && !!state.combat && state.combat.attackers.includes(source.iid) && !(state.combat.blockers[source.iid]?.length)
    case 'not':
      return !matchesCondition(state, condition.condition, controller, source, ctx)
    case 'and':
      return condition.conditions.every((c) => matchesCondition(state, c, controller, source, ctx))
    case 'or':
      return condition.conditions.some((c) => matchesCondition(state, c, controller, source, ctx))
  }
}


// ---------- setup, zones, life, and state-based actions ----------

export function createGame(config: GameConfig): GameState {
  if (config.players.length !== 2) throw Error('A duel needs two players.')
  const state: GameState = {
    id: config.id,
    seed: config.seed >>> 0,
    rng: config.seed >>> 0,
    turn: 1,
    active: config.players[0].id,
    priority: config.players[0].id,
    step: 'untap',
    players: {},
    battlefield: [],
    stack: [],
    effects: [],
    passes: 0,
    winner: null,
    log: [],
    nextId: 1,
    started: true,
  }
  for (const p of config.players) {
    state.players[p.id] = {
      id: p.id,
      name: p.name,
      life: 20,
      library: p.deck.map((def) => newInstance(state, def, p.id, 'library')),
      hand: [],
      graveyard: [],
      exile: [],
      mana: emptyPool(),
      landsPlayed: 0,
      maxLands: 1,
      prevent: 0,
      lifeGainedThisTurn: 0,
      spellsCastThisTurn: 0,
      noncreatureSpellsCastThisTurn: 0,
      drawsThisTurn: 0,
    }
    shuffle(state, state.players[p.id].library)
  }
  for (const p of config.players) draw(state, p.id, 7, false)
  startTurn(state, config.players[0].id)
  settle(state)
  return state
}

export function draw(state: GameState, player: PlayerId, count: number, notify = true): boolean {
  const side = state.players[player]
  for (let i = 0; i < count; i++) {
    const card = side.library.shift()
    if (!card) {
      lose(state, player, 'drew from an empty library')
      return false
    }
    card.zone = 'hand'
    side.hand.push(card)
    side.drawsThisTurn++
    note(state, side.name + ' draws a card.', player, card.def.name)
    if (notify) queueTriggers(state, collectEventTriggers(state, { event: 'draws', player, card }))
  }
  return true
}

export function lose(state: GameState, player: PlayerId, reason: string) {
  if (state.winner) return
  state.winner = other(state, player)
  state.passes = 0
  state.stack = []
  state.pending = undefined
  note(state, state.players[player].name + ' loses: ' + reason + '.')
  note(state, state.players[state.winner].name + ' wins the duel.')
}

export function gainLife(state: GameState, player: PlayerId, amount: number, source?: CardInstance) {
  if (amount <= 0) return
  state.players[player].life += amount
  state.players[player].lifeGainedThisTurn += amount
  note(state, state.players[player].name + ' gains ' + amount + ' life.', player, source?.def.name)
  queueTriggers(state, collectEventTriggers(state, { event: 'gainsLife', player, card: source, permanent: source }))
}

export function loseLife(state: GameState, player: PlayerId, amount: number, source?: CardInstance) {
  if (amount <= 0) return
  state.players[player].life -= amount
  note(state, state.players[player].name + ' loses ' + amount + ' life.', player, source?.def.name)
  queueTriggers(state, collectEventTriggers(state, { event: 'losesLife', player, card: source, permanent: source }))
  if (state.players[player].life <= 0) lose(state, player, 'life reached zero')
}

export function damagePlayer(
  state: GameState,
  player: PlayerId,
  amount: number,
  source?: CardInstance,
  sourcePlayer?: PlayerId,
) {
  if (amount <= 0) return
  if (state.players[player].prevent) {
    const blocked = Math.min(state.players[player].prevent, amount)
    state.players[player].prevent -= blocked
    amount -= blocked
    if (!amount) return
  }
  state.players[player].life -= amount
  note(state, state.players[player].name + ' takes ' + amount + ' damage.', sourcePlayer, source?.def.name)
  if (source && sourcePlayer && hasKeyword(state, source, 'lifelink')) gainLife(state, sourcePlayer, amount, source)
  queueTriggers(
    state,
    collectEventTriggers(state, {
      event: 'dealsDamage',
      player: sourcePlayer,
      permanent: source,
      card: source,
      targetPlayer: player,
      targetKind: 'player',
    }),
  )
  if (state.players[player].life <= 0) lose(state, player, 'life reached zero')
}

export function damagePermanent(
  state: GameState,
  permanent: CardInstance,
  amount: number,
  source?: CardInstance,
  sourcePlayer?: PlayerId,
) {
  if (amount <= 0) return
  if (source && permanent.def.colors.some((color) => hasProtection(state, permanent, color))) return
  if (permanent.prevent) {
    const blocked = Math.min(permanent.prevent, amount)
    permanent.prevent -= blocked
    amount -= blocked
    if (!amount) return
  }
  const deathtouch = !!source && hasKeyword(state, source, 'deathtouch')
  permanent.damage += deathtouch ? Math.max(permanent.damage + amount, effectiveToughness(state, permanent)) : amount
  note(state, permanent.def.name + ' takes ' + amount + ' damage.', sourcePlayer, source?.def.name)
  if (source && sourcePlayer && hasKeyword(state, source, 'lifelink')) gainLife(state, sourcePlayer, amount, source)
  queueTriggers(
    state,
    collectEventTriggers(state, {
      event: 'isDealtDamage',
      player: permanent.controller,
      permanent,
      card: permanent,
      targetPlayer: sourcePlayer,
      targetKind: 'creature',
      sourcePermanent: source,
    }),
  )
  queueTriggers(
    state,
    collectEventTriggers(state, {
      event: 'dealsDamage',
      player: sourcePlayer,
      permanent: source,
      card: source,
      targetPlayer: permanent.controller,
      targetKind: 'creature',
    }),
  )
}

function removeFromBattlefield(state: GameState, permanent: CardInstance) {
  state.battlefield = state.battlefield.filter((p) => p !== permanent)
  if (state.combat) {
    state.combat.attackers = state.combat.attackers.filter((id) => id !== permanent.iid)
    for (const key of Object.keys(state.combat.blockers)) {
      state.combat.blockers[key] = state.combat.blockers[key].filter((id) => id !== permanent.iid)
      if (!state.combat.blockers[key].length) delete state.combat.blockers[key]
    }
  }
}

export function destroyPermanent(
  state: GameState,
  permanent: CardInstance,
  reason: 'destroy' | 'sacrifice' | 'zeroToughness' | 'legend' = 'destroy',
) {
  if (reason === 'destroy' && hasKeyword(state, permanent, 'indestructible')) return
  const side = state.players[permanent.owner]
  removeFromBattlefield(state, permanent)
  if (permanent.isToken) {
    permanent.zone = 'exile'
    note(state, permanent.def.name + ' ceases to exist.', permanent.controller)
  } else {
    permanent.zone = 'graveyard'
    permanent.controller = permanent.owner
    side.graveyard.push(permanent)
    note(state, permanent.def.name + ' is put into the graveyard.', permanent.owner)
  }
  queueTriggers(state, collectEventTriggers(state, { event: 'dies', player: permanent.controller, card: permanent, permanent }))
  queueTriggers(state, collectEventTriggers(state, { event: 'leaves', player: permanent.controller, card: permanent, permanent }))
}

export function exilePermanent(state: GameState, permanent: CardInstance) {
  removeFromBattlefield(state, permanent)
  permanent.zone = 'exile'
  state.players[permanent.owner].exile.push(permanent)
  note(state, permanent.def.name + ' is exiled.', permanent.controller)
  queueTriggers(state, collectEventTriggers(state, { event: 'leaves', player: permanent.controller, card: permanent, permanent }))
}

export function sacrificePermanent(state: GameState, permanent: CardInstance) {
  destroyPermanent(state, permanent, 'sacrifice')
  queueTriggers(state, collectEventTriggers(state, { event: 'sacrifices', player: permanent.controller, card: permanent }))
}

export function returnPermanentToHand(state: GameState, permanent: CardInstance) {
  removeFromBattlefield(state, permanent)
  permanent.zone = 'hand'
  permanent.controller = permanent.owner
  state.players[permanent.owner].hand.push(permanent)
  note(state, permanent.def.name + ' returns to its owner’s hand.', permanent.owner)
  queueTriggers(state, collectEventTriggers(state, { event: 'leaves', player: permanent.controller, card: permanent, permanent }))
}

export function putOntoBattlefield(
  state: GameState,
  card: CardInstance,
  controller: PlayerId,
  options: { tapped?: boolean; token?: boolean } = {},
) {
  card.zone = 'battlefield'
  card.controller = controller
  card.tapped = options.tapped ?? card.def.entersTapped ?? false
  card.sick = isCreature(state, card) && !hasKeyword(state, card, 'haste')
  card.damage = 0
  card.usedTriggers = []
  state.battlefield.push(card)
  note(state, card.def.name + ' enters the battlefield.', controller, card.def.name)
  queueTriggers(state, collectEventTriggers(state, { event: 'enters', player: controller, card, permanent: card }))
}

export function createToken(state: GameState, controller: PlayerId, token: TokenDef) {
  const def: CardDef = {
    id: 'token-' + token.name,
    name: token.name,
    set: 'token',
    rarity: 'common',
    colors: token.colors,
    identity: token.colors,
    cost: { generic: 0, pips: [] },
    types: token.types,
    supertypes: [],
    subtypes: token.subtypes,
    power: token.power,
    toughness: token.toughness,
    abilities: [
      ...(token.keywords ?? []).map((k) => ({ kind: 'keyword' as const, keyword: k })),
      ...(token.abilities ?? []),
    ],
    text: '',
  }
  const card = newInstance(state, def, controller, 'battlefield')
  card.isToken = true
  putOntoBattlefield(state, card, controller, { token: true })
  return card
}

export function checkStateBasedActions(state: GameState) {
  if (state.winner) return
  for (const id of Object.keys(state.players)) {
    if (state.players[id].life <= 0) {
      lose(state, id, 'life reached zero')
      return
    }
  }
  const doomed: CardInstance[] = []
  for (const p of state.battlefield) {
    if (!isCreature(state, p)) continue
    if (effectiveToughness(state, p) <= 0) doomed.push(p)
    else if (p.damage >= effectiveToughness(state, p) && !hasKeyword(state, p, 'indestructible')) doomed.push(p)
  }
  const legends = new Map<string, CardInstance[]>()
  for (const p of state.battlefield) {
    if (!p.def.supertypes.includes('legendary')) continue
    const key = p.controller + '|' + p.def.name
    legends.set(key, [...(legends.get(key) ?? []), p])
  }
  const legendDoomed: CardInstance[] = []
  for (const group of legends.values()) if (group.length > 1) legendDoomed.push(...group.slice(1))
  for (const p of doomed) {
    if (effectiveToughness(state, p) <= 0) destroyPermanent(state, p, 'zeroToughness')
    else destroyPermanent(state, p, 'destroy')
  }
  for (const p of legendDoomed) destroyPermanent(state, p, 'legend')
  if (doomed.length || legendDoomed.length) checkStateBasedActions(state)
}


// ---------- triggered abilities ----------

export interface TriggerContext {
  event: TriggerEvent['event']
  player?: PlayerId
  card?: CardInstance
  permanent?: CardInstance
  targetPlayer?: PlayerId
  targetKind?: 'player' | 'creature' | 'any'
  sourcePermanent?: CardInstance
  spell?: StackObject
  step?: Step
  combatOnly?: boolean
  kicked?: boolean
}

interface PendingTrigger {
  controller: PlayerId
  sourceCard: CardInstance
  ability: TriggeredAbility
  targets: TargetRef[]
  text: string
  order: number
}

function triggerMatches(
  state: GameState,
  ability: TriggeredAbility,
  source: CardInstance,
  ctx: TriggerContext,
): boolean {
  const event = ability.event
  if (event.event !== ctx.event) return false
  const controller = source.controller
  const card = ctx.card
  const filter = event.filter as PermanentFilter | undefined
  switch (event.event) {
    case 'enters':
    case 'dies':
    case 'leaves': {
      if (!card) return false
      if (event.subject === 'self' && source !== card) return false
      if (event.subject !== 'self') {
        const wanted =
          event.subject === 'creature'
            ? card.def.types.includes('creature')
            : event.subject === 'land'
              ? card.def.types.includes('land')
              : true
        if (!wanted) return false
        if (filter && !matchesPermanent(state, card, filter, controller)) return false
      }
      break
    }
    case 'attacks':
    case 'blocks': {
      if (!ctx.permanent) return false
      if (event.subject === 'self' && source !== ctx.permanent) return false
      if (event.subject !== 'self' && filter && !matchesPermanent(state, ctx.permanent, filter, controller)) return false
      break
    }
    case 'becomesBlocked':
      if (!ctx.permanent || source !== ctx.permanent) return false
      break
    case 'dealsDamage': {
      if (!ctx.permanent || source !== ctx.permanent) return false
      if (event.to && event.to !== 'any' && event.to !== ctx.targetKind) return false
      if (event.combatOnly && !ctx.combatOnly) return false
      break
    }
    case 'isDealtDamage':
      if (!ctx.permanent || source !== ctx.permanent) return false
      break
    case 'casts':
      if (!ctx.spell) return false
      if (event.subject === 'you' && source.controller !== ctx.player) return false
      if (event.subject === 'opponent' && source.controller === ctx.player) return false
      if (event.filter && !matchesSpell(state, ctx.spell, event.filter as SpellFilter, controller)) return false
      break
    case 'draws':
    case 'discards':
    case 'sacrifices':
    case 'gainsLife':
    case 'losesLife':
      if (event.subject === 'you' && source.controller !== ctx.player) return false
      if (event.subject === 'opponent' && source.controller === ctx.player) return false
      break
    case 'beginStep':
    case 'endStep':
      if (event.step && event.step !== ctx.step) return false
      if (event.subject === 'you' && source.controller !== ctx.player) return false
      if (event.subject === 'opponent' && source.controller === ctx.player) return false
      break
  }
  return matchesCondition(state, ability.condition, controller, source, { spell: ctx.spell, kicked: ctx.kicked })
}

function sourceOrder(state: GameState, card: CardInstance) {
  const index = state.battlefield.indexOf(card)
  return index < 0 ? 1000 + Number(card.iid.slice(1)) : index
}

export function collectEventTriggers(state: GameState, ctx: TriggerContext): PendingTrigger[] {
  const out: PendingTrigger[] = []
  const seen = new Set<string>()
  const consider = (source: CardInstance) => {
    for (const [index, ability] of source.def.abilities.entries()) {
      if (ability.kind !== 'triggered') continue
      if (ability.oncePerTurn) {
        source.usedTriggers ??= []
        if (source.usedTriggers.includes(index)) continue
      }
      if (!triggerMatches(state, ability, source, ctx)) continue
      if (ability.oncePerTurn) source.usedTriggers!.push(index)
      const targets = autoTargets(state, ability, source, ctx)
      out.push({
        controller: source.controller,
        sourceCard: source,
        ability,
        targets,
        text: abilityText(ability),
        order: sourceOrder(state, source),
      })
      seen.add(source.iid + ':' + out.length)
    }
  }
  for (const p of state.battlefield) consider(p)
  // A creature that just died or left is no longer on the battlefield, but its
  // own death trigger still belongs to the event.
  if ((ctx.event === 'dies' || ctx.event === 'leaves') && ctx.card && !state.battlefield.includes(ctx.card))
    consider(ctx.card)
  return out
}

export function queueTriggers(state: GameState, triggers: PendingTrigger[]) {
  if (!triggers.length || state.winner) return
  triggers.sort((a, b) => {
    const activeA = a.controller === state.active ? 0 : 1
    const activeB = b.controller === state.active ? 0 : 1
    return activeA - activeB || a.order - b.order
  })
  for (const trigger of triggers) {
    const object: StackObject = {
      id: 's' + state.nextId++,
      kind: 'ability',
      controller: trigger.controller,
      sourceCard: trigger.sourceCard,
      source: trigger.sourceCard.iid,
      ability: trigger.ability,
      targets: trigger.targets,
      text: trigger.text,
    }
    state.stack.push(object)
    note(
      state,
      state.players[trigger.controller].name + ' triggers ' +
        (trigger.ability.keyword ? trigger.ability.keyword + ': ' : '') + trigger.text,
      trigger.controller,
      trigger.sourceCard.def.name,
    )
  }
  state.passes = 0
  state.priority = state.active
}

// ---------- targets ----------

export function targetSpecs(effects: Effect[]): TargetSpec[] {
  const out: TargetSpec[] = []
  for (const effect of effects) {
    switch (effect.kind) {
      case 'damage':
      case 'pump':
      case 'grantKeyword':
      case 'putCounter':
      case 'removeCounter':
      case 'destroy':
      case 'exile':
      case 'sacrifice':
      case 'returnToHand':
      case 'tap':
      case 'untap':
      case 'counterSpell':
      case 'preventDamage':
        if (effect.target) out.push(effect.target)
        break
      case 'fight':
        out.push(effect.target, effect.target2)
        break
      case 'sequence':
        out.push(...targetSpecs(effect.effects))
        break
      case 'conditional':
        out.push(...targetSpecs(effect.then))
        break
    }
  }
  return out
}

export function abilityTargets(ability: Ability): TargetSpec[] {
  if (ability.kind === 'spell') return ability.targets ?? targetSpecs(ability.effects)
  if (ability.kind === 'activated') return ability.targets ?? targetSpecs(ability.effects)
  if (ability.kind === 'triggered') return targetSpecs(ability.effects)
  return []
}

function canBeTargetedBy(
  state: GameState,
  permanent: CardInstance,
  controller: PlayerId,
  source: CardInstance | undefined,
): boolean {
  if (permanent.controller === controller) return true
  if (hasKeyword(state, permanent, 'hexproof')) return false
  if (source && source.def.colors.some((c) => hasProtection(state, permanent, c))) return false
  return true
}

export function targetIsLegal(
  state: GameState,
  spec: TargetSpec,
  ref: TargetRef,
  controller: PlayerId,
  source?: CardInstance,
): boolean {
  if (spec.kind === 'self') return !!source && ref.kind === 'permanent' && ref.id === source.iid
  if (ref.kind === 'player') {
    if (!state.players[ref.id]) return false
    if (spec.kind === 'opponent') return ref.id !== controller
    if (spec.kind === 'player' || spec.kind === 'any') return true
    return false
  }
  if (ref.kind === 'spell') {
    if (spec.kind !== 'spell') return false
    const spell = state.stack.find((s) => s.id === ref.id && s.kind === 'spell')
    return !!spell && matchesSpell(state, spell, spec.filter as SpellFilter | undefined, controller)
  }
  const permanent = state.battlefield.find((p) => p.iid === ref.id)
  if (!permanent) return false
  if (spec.kind === 'creature' && !permanent.def.types.includes('creature')) return false
  if (spec.kind === 'any' && !permanent.def.types.includes('creature')) return false
  if (spec.kind === 'permanent' && spec.filter && !matchesPermanent(state, permanent, spec.filter, controller)) return false
  if (spec.kind === 'creature' && spec.filter && !matchesPermanent(state, permanent, spec.filter, controller)) return false
  if (spec.kind === 'any' && spec.filter && !matchesPermanent(state, permanent, spec.filter, controller)) return false
  if (spec.another && source && permanent.iid === source.iid) return false
  if (!canBeTargetedBy(state, permanent, controller, source)) return false
  return true
}

export function chooseTarget(
  state: GameState,
  spec: TargetSpec,
  controller: PlayerId,
  source?: CardInstance,
  ctx?: TriggerContext,
): TargetRef | null {
  const candidates: TargetRef[] = []
  if (spec.kind === 'self') {
    if (source && state.battlefield.includes(source)) candidates.push({ kind: 'permanent', id: source.iid })
  } else if (spec.kind === 'opponent') {
    candidates.push({ kind: 'player', id: other(state, controller) })
  } else if (spec.kind === 'player') {
    candidates.push({ kind: 'player', id: controller })
  } else if (spec.kind === 'spell') {
    const spell = state.stack.findLast((s) => s.kind === 'spell' && (!spec.filter || matchesSpell(state, s, spec.filter as SpellFilter | undefined, controller)))
    if (spell) candidates.push({ kind: 'spell', id: spell.id })
  } else if (spec.kind === 'any') {
    // "Any target" is a creature or player. Prefer an opposing creature so
    // removal and burn have a useful default, then the opposing player.
    const order = [...state.battlefield].sort((a, b) => {
      const foeA = a.controller === controller ? 1 : 0
      const foeB = b.controller === controller ? 1 : 0
      return foeA - foeB
    })
    for (const p of order)
      if (p.def.types.includes('creature') && targetIsLegal(state, spec, { kind: 'permanent', id: p.iid }, controller, source))
        candidates.push({ kind: 'permanent', id: p.iid })
    candidates.push({ kind: 'player', id: other(state, controller) })
  } else {
    const order = [...state.battlefield].sort((a, b) => {
      const foeA = a.controller === controller ? 1 : 0
      const foeB = b.controller === controller ? 1 : 0
      return foeA - foeB
    })
    for (const p of order)
      if (targetIsLegal(state, spec, { kind: 'permanent', id: p.iid }, controller, source))
        candidates.push({ kind: 'permanent', id: p.iid })
  }
  return candidates[0] ?? null
}

export function autoTargets(
  state: GameState,
  ability: Ability,
  source: CardInstance,
  ctx?: TriggerContext,
): TargetRef[] {
  const out: TargetRef[] = []
  for (const spec of abilityTargets(ability)) {
    const count = spec.count ?? 1
    for (let i = 0; i < count; i++) {
      const target = chooseTarget(state, spec, source.controller, source, ctx)
      if (!target) {
        if (spec.upTo) break
        return out
      }
      out.push(target)
    }
  }
  return out
}


// ---------- effects ----------

interface TargetQueue {
  list: TargetRef[]
}

function nextTarget(
  state: GameState,
  queue: TargetQueue,
  spec: TargetSpec,
  controller: PlayerId,
  source?: CardInstance,
  ctx?: TriggerContext,
): TargetRef | null {
  const index = queue.list.findIndex((t) => targetIsLegal(state, spec, t, controller, source))
  if (index >= 0) return queue.list.splice(index, 1)[0]
  return chooseTarget(state, spec, controller, source, ctx)
}

export function discardCard(state: GameState, player: PlayerId, card: CardInstance) {
  const side = state.players[player]
  const index = side.hand.indexOf(card)
  if (index < 0) return
  side.hand.splice(index, 1)
  card.zone = 'graveyard'
  side.graveyard.push(card)
  note(state, side.name + ' discards ' + card.def.name + '.', player, card.def.name)
  queueTriggers(state, collectEventTriggers(state, { event: 'discards', player, card }))
}

function autoDiscard(state: GameState, player: PlayerId, count: number, random = false) {
  const side = state.players[player]
  for (let i = 0; i < count && side.hand.length; i++) {
    const card = random ? side.hand[Math.floor(rng(state) * side.hand.length)] : side.hand[side.hand.length - 1]
    discardCard(state, player, card)
  }
}

function millCards(state: GameState, player: PlayerId, count: number) {
  const side = state.players[player]
  for (let i = 0; i < count; i++) {
    const card = side.library.shift()
    if (!card) {
      lose(state, player, 'milled from an empty library')
      return
    }
    card.zone = 'graveyard'
    side.graveyard.push(card)
    note(state, side.name + ' mills ' + card.def.name + '.', player)
  }
}

function scryCards(state: GameState, player: PlayerId, count: number) {
  const side = state.players[player]
  const top = side.library.slice(0, count)
  if (!top.length) return
  // A deterministic scry keeps the strongest card on top. Human players get a
  // proper ordering choice in the interactive layer later.
  top.sort((a, b) => manaValue(b.def.cost) - manaValue(a.def.cost))
  side.library.splice(0, top.length, ...top)
  note(state, side.name + ' scries ' + count + '.', player)
}

function surveilCards(state: GameState, player: PlayerId, count: number) {
  const side = state.players[player]
  for (let i = 0; i < count; i++) {
    const card = side.library.shift()
    if (!card) break
    card.zone = 'graveyard'
    side.graveyard.push(card)
  }
  note(state, side.name + ' surveils ' + count + '.', player)
}

function counterObject(state: GameState, object: StackObject, reason: string) {
  const index = state.stack.indexOf(object)
  if (index < 0) return
  state.stack.splice(index, 1)
  if (object.card) {
    object.card.zone = 'graveyard'
    object.card.controller = object.controller
    state.players[object.card.owner].graveyard.push(object.card)
  }
  note(state, object.text + ' is countered (' + reason + ').', object.controller)
}

export function resolveEffects(
  state: GameState,
  controller: PlayerId,
  source: CardInstance | undefined,
  effects: Effect[],
  targets: TargetRef[],
  ctx?: TriggerContext,
) {
  const queue: TargetQueue = { list: [...targets] }
  for (const effect of effects) {
    if (state.winner) return
    resolveEffect(state, controller, source, effect, queue, ctx)
  }
}

export function resolveEffect(
  state: GameState,
  controller: PlayerId,
  source: CardInstance | undefined,
  effect: Effect,
  queue: TargetQueue,
  ctx?: TriggerContext,
) {
  if (state.winner) return
  switch (effect.kind) {
    case 'damage': {
      const target = effect.target ? nextTarget(state, queue, effect.target, controller, source, ctx) : null
      if (!target) return
      if (target.kind === 'player') damagePlayer(state, target.id, effect.amount, source, controller)
      else {
        const permanent = state.battlefield.find((p) => p.iid === target.id)
        if (permanent) damagePermanent(state, permanent, effect.amount, source, controller)
      }
      return
    }
    case 'draw':
      draw(state, effect.player === 'opponent' ? other(state, controller) : controller, effect.amount)
      return
    case 'discard':
      autoDiscard(state, effect.player === 'opponent' ? other(state, controller) : controller, effect.amount, effect.random)
      return
    case 'mill':
      millCards(state, effect.player === 'opponent' ? other(state, controller) : controller, effect.amount)
      return
    case 'gainLife':
      gainLife(state, effect.player === 'opponent' ? other(state, controller) : controller, effect.amount, source)
      return
    case 'loseLife':
      loseLife(state, effect.player === 'opponent' ? other(state, controller) : controller, effect.amount, source)
      return
    case 'pump': {
      const target = nextTarget(state, queue, effect.target, controller, source, ctx)
      if (!target || target.kind !== 'permanent') return
      state.effects.push({
        id: 'e' + state.nextId++,
        effect: { kind: 'pump', filter: { types: ['creature'] }, power: effect.power, toughness: effect.toughness, duration: effect.duration ?? 'endOfTurn' },
        controller,
        source: target.id,
        expires: effect.duration === 'permanent' ? undefined : 'endOfTurn',
      })
      const permanent = state.battlefield.find((p) => p.iid === target.id)
      note(state, permanent!.def.name + ' gets +' + effect.power + '/+' + effect.toughness + '.', controller, permanent!.def.name)
      return
    }
    case 'grantKeyword': {
      const target = nextTarget(state, queue, effect.target, controller, source, ctx)
      if (!target || target.kind !== 'permanent') return
      state.effects.push({
        id: 'e' + state.nextId++,
        effect: { kind: 'grantKeyword', filter: { types: ['creature'] }, keyword: effect.keyword, duration: effect.duration ?? 'endOfTurn' },
        controller,
        source: target.id,
        expires: effect.duration === 'permanent' ? undefined : 'endOfTurn',
      })
      const permanent = state.battlefield.find((p) => p.iid === target.id)
      note(state, permanent!.def.name + ' gains ' + effect.keyword + '.', controller, permanent!.def.name)
      return
    }
    case 'createToken':
      for (let i = 0; i < (effect.count ?? 1); i++) createToken(state, controller, effect.token)
      return
    case 'putCounter': {
      const target = nextTarget(state, queue, effect.target, controller, source, ctx)
      if (!target || target.kind !== 'permanent') return
      const permanent = state.battlefield.find((p) => p.iid === target.id)
      if (!permanent) return
      permanent.counters[effect.counter] = (permanent.counters[effect.counter] ?? 0) + effect.amount
      if (effect.counter === '-1/-1') {
        const plus = permanent.counters['+1/+1'] ?? 0
        const minus = permanent.counters['-1/-1'] ?? 0
        if (plus && minus) {
          const both = Math.min(plus, minus)
          permanent.counters['+1/+1'] = plus - both
          permanent.counters['-1/-1'] = minus - both
        }
      }
      note(state, permanent.def.name + ' gets ' + effect.amount + ' ' + effect.counter + ' counter(s).', controller, permanent.def.name)
      return
    }
    case 'removeCounter': {
      const target = nextTarget(state, queue, effect.target, controller, source, ctx)
      if (!target || target.kind !== 'permanent') return
      const permanent = state.battlefield.find((p) => p.iid === target.id)
      if (!permanent) return
      permanent.counters[effect.counter] = Math.max(0, (permanent.counters[effect.counter] ?? 0) - effect.amount)
      return
    }
    case 'destroy': {
      const target = nextTarget(state, queue, effect.target, controller, source, ctx)
      if (!target || target.kind !== 'permanent') return
      const permanent = state.battlefield.find((p) => p.iid === target.id)
      if (permanent) destroyPermanent(state, permanent)
      return
    }
    case 'exile': {
      const target = nextTarget(state, queue, effect.target, controller, source, ctx)
      if (!target || target.kind !== 'permanent') return
      const permanent = state.battlefield.find((p) => p.iid === target.id)
      if (permanent) exilePermanent(state, permanent)
      return
    }
    case 'sacrifice': {
      const target = nextTarget(state, queue, effect.target, controller, source, ctx)
      if (!target || target.kind !== 'permanent') return
      const permanent = state.battlefield.find((p) => p.iid === target.id)
      if (permanent) sacrificePermanent(state, permanent)
      return
    }
    case 'returnToHand': {
      const target = nextTarget(state, queue, effect.target, controller, source, ctx)
      if (!target || target.kind !== 'permanent') return
      const permanent = state.battlefield.find((p) => p.iid === target.id)
      if (permanent) returnPermanentToHand(state, permanent)
      return
    }
    case 'tap': {
      const target = nextTarget(state, queue, effect.target, controller, source, ctx)
      if (target?.kind !== 'permanent') return
      const permanent = state.battlefield.find((p) => p.iid === target.id)
      if (permanent) permanent.tapped = true
      return
    }
    case 'untap': {
      const target = nextTarget(state, queue, effect.target, controller, source, ctx)
      if (target?.kind !== 'permanent') return
      const permanent = state.battlefield.find((p) => p.iid === target.id)
      if (permanent) permanent.tapped = false
      return
    }
    case 'addMana': {
      const pool = state.players[controller].mana
      for (let i = 0; i < effect.amount; i++)
        pool[effect.color && effect.color !== 'any' ? effect.color : 'R'] += 1
      return
    }
    case 'scry':
      scryCards(state, controller, effect.amount)
      return
    case 'surveil':
      surveilCards(state, controller, effect.amount)
      return
    case 'fight': {
      const a = nextTarget(state, queue, effect.target, controller, source, ctx)
      const b = nextTarget(state, queue, effect.target2, controller, source, ctx)
      if (a?.kind !== 'permanent' || b?.kind !== 'permanent') return
      const first = state.battlefield.find((p) => p.iid === a.id)
      const second = state.battlefield.find((p) => p.iid === b.id)
      if (!first || !second) return
      const firstPower = effectivePower(state, first)
      const secondPower = effectivePower(state, second)
      damagePermanent(state, first, secondPower, second, second.controller)
      damagePermanent(state, second, firstPower, first, first.controller)
      return
    }
    case 'counterSpell': {
      const target = nextTarget(state, queue, effect.target, controller, source, ctx)
      if (target?.kind !== 'spell') return
      const object = state.stack.find((s) => s.id === target.id)
      if (object) counterObject(state, object, 'counterspell')
      return
    }
    case 'preventDamage': {
      const target = effect.target ? nextTarget(state, queue, effect.target, controller, source, ctx) : null
      if (target?.kind === 'permanent') {
        const permanent = state.battlefield.find((p) => p.iid === target.id)
        if (permanent) permanent.prevent = (permanent.prevent ?? 0) + effect.amount
      } else if (target?.kind === 'player') state.players[target.id].prevent += effect.amount
      return
    }
    case 'sequence':
      resolveEffects(state, controller, source, effect.effects, queue.list, ctx)
      return
    case 'conditional':
      resolveEffects(
        state,
        controller,
        source,
        matchesCondition(state, effect.condition, controller, source, ctx) ? effect.then : effect.else ?? [],
        queue.list,
        ctx,
      )
      return
  }
}

export function resolveStackObject(state: GameState) {
  const object = state.stack.pop()
  if (!object || state.winner) return
  // Targets that have left play make a spell with no legal target fizzle. An
  // ability keeps its remaining legal targets.
  const specs = object.ability ? abilityTargets(object.ability) : []
  const legal = object.targets.filter((target) => {
    if (!specs.length) return true
    return specs.some((spec) => targetIsLegal(state, spec, target, object.controller, object.sourceCard))
  })
  if (specs.length && !legal.length) {
    if (object.kind === 'spell' && object.card) {
      object.card.zone = 'graveyard'
      object.card.controller = object.controller
      state.players[object.card.owner].graveyard.push(object.card)
    }
    note(state, object.text + ' fizzles.', object.controller)
    state.passes = 0
    state.priority = state.active
    return
  }
  // Ward is a real cost. The simple resolution pays it from available mana and
  // counters the spell when the caster cannot pay.
  for (const target of legal) {
    if (target.kind !== 'permanent') continue
    const permanent = state.battlefield.find((p) => p.iid === target.id)
    if (!permanent || permanent.controller === object.controller) continue
    const cost = wardCost(state, permanent)
    if (!cost) continue
    const payment = autoPay(state, object.controller, { generic: cost, pips: [] })
    if (!payment) {
      counterObject(state, object, 'ward')
      state.passes = 0
      state.priority = state.active
      return
    }
    commitPayment(state, object.controller, payment)
    note(state, permanent.def.name + '’s ward cost is paid.', object.controller)
  }
  if (object.kind === 'ability' && object.ability) {
    resolveEffects(state, object.controller, object.sourceCard, object.ability.kind === 'triggered' ? object.ability.effects : object.ability.kind === 'activated' ? object.ability.effects : [], legal, { event: 'casts', kicked: object.kicked, spell: object })
    checkStateBasedActions(state)
    state.passes = 0
    state.priority = state.active
    return
  }
  const card = object.card
  if (!card) return
  card.kicked = object.kicked
  card.x = object.x
  const spellAbility = card.def.abilities.find((a) => a.kind === 'spell')
  if (card.def.types.includes('land')) {
    note(state, card.def.name + ' resolves.', object.controller)
  } else if (card.def.types.some((t) => ['creature', 'artifact', 'enchantment', 'planeswalker'].includes(t))) {
    if (spellAbility) resolveEffects(state, object.controller, card, spellAbility.effects, legal, { event: 'casts', kicked: object.kicked, spell: object })
    putOntoBattlefield(state, card, object.controller)
  } else {
    if (spellAbility) resolveEffects(state, object.controller, card, spellAbility.effects, legal, { event: 'casts', kicked: object.kicked, spell: object })
    const flashback = card.flashback
    if (flashback) {
      card.zone = 'exile'
      card.controller = card.owner
      state.players[card.owner].exile.push(card)
      note(state, card.def.name + ' is exiled after flashback.', object.controller)
    } else {
      card.zone = 'graveyard'
      card.controller = card.owner
      state.players[card.owner].graveyard.push(card)
    }
  }
  checkStateBasedActions(state)
  state.passes = 0
  state.priority = state.active
}


// ---------- casting and activated abilities ----------

function addCost(a: ManaCost, b: ManaCost): ManaCost {
  return { generic: a.generic + b.generic, pips: [...a.pips, ...b.pips], colorless: (a.colorless ?? 0) + (b.colorless ?? 0) }
}

function spellCost(card: CardInstance, options: { kicked?: boolean; x?: number; flashback?: boolean }): ManaCost {
  let cost = card.def.cost
  if (options.flashback) {
    const flashback = card.def.abilities.find((a) => a.kind === 'flashback')
    if (flashback) cost = flashback.cost
  }
  if (options.kicked) {
    const kicker = card.def.abilities.find((a) => a.kind === 'kicker')
    if (kicker) cost = addCost(cost, kicker.cost)
  }
  if (options.x) cost = { ...cost, generic: cost.generic + options.x }
  return cost
}

export function cycableCards(state: GameState, player: PlayerId): CardInstance[] {
  if (state.winner || state.pending || state.priority !== player) return []
  if (state.step === 'untap' || state.step === 'cleanup') return []
  return state.players[player].hand.filter((card) => {
    const cycling = card.def.abilities.find((a) => a.kind === 'cycling')
    return !!cycling && !!autoPay(state, player, cycling.cost)
  })
}

export function cycleCard(state: GameState, player: PlayerId, iid: string) {
  if (state.winner || state.pending || state.priority !== player) throw Error('It is not your turn.')
  const card = state.players[player].hand.find((c) => c.iid === iid)
  if (!card) throw Error('Choose a card in your hand.')
  const cycling = card.def.abilities.find((a) => a.kind === 'cycling')
  if (!cycling) throw Error('That card has cycling.')
  const payment = autoPay(state, player, cycling.cost)
  if (!payment) throw Error('You cannot pay the cycling cost.')
  commitPayment(state, player, payment)
  discardCard(state, player, card)
  draw(state, player, 1)
  state.passes = 0
  state.priority = player
  settle(state)
}

export function playableLands(state: GameState, player: PlayerId): CardInstance[] {
  if (state.winner || state.pending) return []
  if (player !== state.active || state.stack.length) return []
  if (state.step !== 'main1' && state.step !== 'main2') return []
  if (state.players[player].landsPlayed >= state.players[player].maxLands) return []
  return state.players[player].hand.filter((c) => c.def.types.includes('land'))
}

function canCastCard(
  state: GameState,
  player: PlayerId,
  card: CardInstance,
  options: { kicked?: boolean; x?: number; flashback?: boolean; targets?: TargetRef[] },
): boolean {
  if (state.winner || state.pending) return false
  if (state.priority !== player) return false
  if (state.step === 'untap' || state.step === 'cleanup') return false
  if (card.def.types.includes('land')) return false
  const flash = card.def.abilities.some((a) => a.kind === 'keyword' && a.keyword === 'flash')
  const instant = card.def.types.includes('instant')
  const main = state.step === 'main1' || state.step === 'main2'
  const empty = state.stack.length === 0
  if (!instant && !flash && (!main || !empty)) return false
  if (card.def.types.includes('creature') && !flash && (!main || !empty)) return false
  if (options.flashback) {
    if (!card.def.abilities.some((a) => a.kind === 'flashback')) return false
    if (card.zone !== 'graveyard') return false
  } else if (card.zone !== 'hand') return false
  if (options.kicked && !card.def.abilities.some((a) => a.kind === 'kicker')) return false
  const cost = spellCost(card, options)
  if (!autoPay(state, player, cost)) return false
  const ability = card.def.abilities.find((a) => a.kind === 'spell')
  const permanent = card.def.types.some((t) => ['creature', 'artifact', 'enchantment', 'planeswalker'].includes(t))
  if (!ability && !permanent) return false
  const specs = ability ? ability.targets ?? targetSpecs(ability.effects) : []
  for (const spec of specs) {
    if (options.targets) {
      const used = options.targets.filter((t) => targetIsLegal(state, spec, t, player, card))
      if (!used.length && !spec.upTo) return false
    } else if (!chooseTarget(state, spec, player, card)) return false
  }
  return true
}

export function castableSpells(
  state: GameState,
  player: PlayerId,
): { card: CardInstance; targets: TargetSpec[]; kicked: boolean; canKick: boolean; flashback: boolean; xMax: number }[] {
  if (state.winner || state.pending || state.priority !== player) return []
  const out: { card: CardInstance; targets: TargetSpec[]; kicked: boolean; canKick: boolean; flashback: boolean; xMax: number }[] = []
  const side = state.players[player]
  const cards = [...side.hand]
  for (const card of cards) {
    const flashback = card.def.abilities.some((a) => a.kind === 'flashback')
    for (const fromGrave of flashback ? [false, true] : [false]) {
      if (fromGrave && card.zone !== 'graveyard') continue
      if (!fromGrave && card.zone !== 'hand') continue
      const ability = card.def.abilities.find((a) => a.kind === 'spell')
      const permanent = card.def.types.some((t) => ['creature', 'artifact', 'enchantment', 'planeswalker'].includes(t))
      if (!ability && !permanent) continue
      const kicker = card.def.abilities.find((a) => a.kind === 'kicker')
      const canKick = !!kicker && !fromGrave
      const baseOptions = { flashback: fromGrave }
      if (!canCastCard(state, player, card, baseOptions)) continue
      const targets = ability ? ability.targets ?? targetSpecs(ability.effects) : []
      out.push({ card, targets, kicked: false, canKick, flashback: fromGrave, xMax: maxX(state, player, card) })
      if (canKick) {
        const kickedOptions = { ...baseOptions, kicked: true }
        if (canCastCard(state, player, card, kickedOptions))
          out.push({ card, targets, kicked: true, canKick, flashback: fromGrave, xMax: maxX(state, player, card) })
      }
    }
  }
  return out
}

function maxX(state: GameState, player: PlayerId, card: CardInstance): number {
  if (!card.def.cost.x) return 0
  const side = state.players[player]
  const lands = state.battlefield.filter((p) => p.controller === player && isLand(p.def) && !p.tapped).length
  return Math.max(0, lands + Object.values(side.mana).reduce((a, b) => a + b, 0) - manaValue(card.def.cost))
}

function canPayCost(state: GameState, player: PlayerId, permanent: CardInstance | undefined, cost: Cost): boolean {
  if (cost.mana && !autoPay(state, player, cost.mana)) return false
  if (cost.tap) {
    if (!permanent || permanent.tapped) return false
    if (isCreature(state, permanent) && permanent.sick && !hasKeyword(state, permanent, 'haste')) return false
  }
  if (cost.sacrifice) {
    if (cost.sacrifice === 'self') {
      if (!permanent) return false
    } else if (!state.battlefield.some((p) => p.controller === player && matchesPermanent(state, p, cost.sacrifice as PermanentFilter, player))) return false
  }
  if (cost.discard && !state.players[player].hand.length) return false
  if (cost.payLife != null && state.players[player].life <= cost.payLife) return false
  if (cost.exileGraveyard && !state.players[player].graveyard.length) return false
  return true
}

export function activatableAbilities(
  state: GameState,
  player: PlayerId,
): { permanent: CardInstance; index: number; ability: Extract<Ability, { kind: 'activated' }>; targets: TargetSpec[] }[] {
  if (state.winner || state.pending || state.priority !== player) return []
  if (state.step === 'untap' || state.step === 'cleanup') return []
  const out: { permanent: CardInstance; index: number; ability: Extract<Ability, { kind: 'activated' }>; targets: TargetSpec[] }[] = []
  for (const permanent of state.battlefield) {
    if (permanent.controller !== player) continue
    for (const [index, ability] of permanent.def.abilities.entries()) {
      if (ability.kind !== 'activated') continue
      if (ability.timing === 'sorcery' && (state.stack.length || (state.step !== 'main1' && state.step !== 'main2'))) continue
      if (!canPayCost(state, player, permanent, ability.cost)) continue
      const targets = ability.targets ?? targetSpecs(ability.effects)
      if (targets.some((spec) => !chooseTarget(state, spec, player, permanent))) continue
      out.push({ permanent, index, ability, targets })
    }
  }
  return out
}

export function hasMeaningfulActions(state: GameState, player: PlayerId): boolean {
  if (state.winner || state.pending || state.priority !== player) return false
  if (state.step === 'untap' || state.step === 'cleanup') return false
  if (playableLands(state, player).length) return true
  if (castableSpells(state, player).length) return true
  if (activatableAbilities(state, player).length) return true
  if (cycableCards(state, player).length) return true
  return false
}

export function playLand(state: GameState, player: PlayerId, iid: string) {
  if (state.winner || state.pending || state.priority !== player) throw Error('It is not your turn.')
  const card = state.players[player].hand.find((c) => c.iid === iid)
  if (!card || !card.def.types.includes('land')) throw Error('Choose a land in your hand.')
  if (player !== state.active || state.stack.length || (state.step !== 'main1' && state.step !== 'main2'))
    throw Error('You can play a land only during your main phase with an empty stack.')
  if (state.players[player].landsPlayed >= state.players[player].maxLands) throw Error('You already played a land this turn.')
  state.players[player].hand.splice(state.players[player].hand.indexOf(card), 1)
  state.players[player].landsPlayed++
  card.zone = 'battlefield'
  card.controller = player
  card.tapped = card.def.entersTapped ?? false
  card.sick = false
  state.battlefield.push(card)
  note(state, state.players[player].name + ' plays ' + card.def.name + '.', player, card.def.name)
  queueTriggers(state, collectEventTriggers(state, { event: 'enters', player, card, permanent: card }))
  state.passes = 0
  settle(state)
}

export function castSpell(
  state: GameState,
  player: PlayerId,
  iid: string,
  options: { kicked?: boolean; x?: number; flashback?: boolean; targets?: TargetRef[] } = {},
) {
  if (state.winner || state.pending || state.priority !== player) throw Error('It is not your turn.')
  const side = state.players[player]
  const card = [...side.hand, ...side.graveyard].find((c) => c.iid === iid)
  if (!card) throw Error('Choose a card you can cast.')
  const flashback = !!options.flashback
  if (flashback) {
    if (!card.def.abilities.some((a) => a.kind === 'flashback') || card.zone !== 'graveyard')
      throw Error('That card cannot be cast from the graveyard.')
  }
  if (options.kicked && !card.def.abilities.some((a) => a.kind === 'kicker'))
    throw Error('That card has no kicker cost.')
  if (!canCastCard(state, player, card, options)) throw Error('You cannot cast that card now.')
  const ability = card.def.abilities.find((a) => a.kind === 'spell')
  const permanent = card.def.types.some((t) => ['creature', 'artifact', 'enchantment', 'planeswalker'].includes(t))
  if (!ability && !permanent) throw Error('That card has no spell effect.')
  const specs = ability ? ability.targets ?? targetSpecs(ability.effects) : []
  const targets: TargetRef[] = []
  const chosen = options.targets ?? []
  for (const spec of specs) {
    const legal = chosen.filter((t) => targetIsLegal(state, spec, t, player, card))
    if (legal.length) targets.push(legal[0])
    else if (spec.upTo) continue
    else {
      const auto = chooseTarget(state, spec, player, card)
      if (!auto) throw Error('Choose a legal target.')
      targets.push(auto)
    }
  }
  const cost = spellCost(card, { ...options, flashback })
  const payment = autoPay(state, player, cost)
  if (!payment) throw Error('You cannot pay that cost.')
  commitPayment(state, player, payment)
  if (flashback) {
    side.graveyard.splice(side.graveyard.indexOf(card), 1)
    card.flashback = true
  } else side.hand.splice(side.hand.indexOf(card), 1)
  card.zone = 'stack'
  card.kicked = !!options.kicked
  card.x = options.x ?? 0
  const object: StackObject = {
    id: 's' + state.nextId++,
    kind: 'spell',
    controller: player,
    card,
    targets,
    kicked: !!options.kicked,
    x: options.x ?? 0,
    text: card.def.name,
  }
  state.stack.push(object)
  side.spellsCastThisTurn++
  if (!card.def.types.includes('creature')) side.noncreatureSpellsCastThisTurn++
  note(state, side.name + ' casts ' + card.def.name + '.', player, card.def.name)
  queueTriggers(state, collectEventTriggers(state, { event: 'casts', player, spell: object, card }))
  state.passes = 0
  state.priority = player
  settle(state)
}

export function activateAbility(
  state: GameState,
  player: PlayerId,
  permanentIid: string,
  abilityIndex: number,
  targets: TargetRef[] = [],
) {
  if (state.winner || state.pending || state.priority !== player) throw Error('It is not your turn.')
  const permanent = state.battlefield.find((p) => p.iid === permanentIid && p.controller === player)
  if (!permanent) throw Error('Choose your permanent.')
  const ability = permanent.def.abilities[abilityIndex]
  if (!ability || ability.kind !== 'activated') throw Error('Choose an activated ability.')
  if (ability.timing === 'sorcery' && (state.stack.length || (state.step !== 'main1' && state.step !== 'main2')))
    throw Error('That ability can be activated only during your main phase.')
  if (!canPayCost(state, player, permanent, ability.cost)) throw Error('You cannot pay that cost.')
  const specs = ability.targets ?? targetSpecs(ability.effects)
  const chosen: TargetRef[] = []
  for (const spec of specs) {
    const legal = targets.filter((t) => targetIsLegal(state, spec, t, player, permanent))
    if (legal.length) chosen.push(legal[0])
    else if (spec.upTo) continue
    else {
      const auto = chooseTarget(state, spec, player, permanent)
      if (!auto) throw Error('Choose a legal target.')
      chosen.push(auto)
    }
  }
  if (ability.cost.mana) {
    const payment = autoPay(state, player, ability.cost.mana)
    if (!payment) throw Error('You cannot pay that cost.')
    commitPayment(state, player, payment)
  }
  if (ability.cost.tap && permanent) permanent.tapped = true
  if (ability.cost.payLife) state.players[player].life -= ability.cost.payLife
  if (ability.cost.discard && state.players[player].hand.length)
    autoDiscard(state, player, 1)
  if (ability.cost.exileGraveyard && state.players[player].graveyard.length) {
    const card = state.players[player].graveyard.shift()!
    card.zone = 'exile'
    state.players[player].exile.push(card)
  }
  if (ability.cost.sacrifice) {
    const victim =
      ability.cost.sacrifice === 'self'
        ? permanent
        : state.battlefield.find((p) => p.controller === player && matchesPermanent(state, p, ability.cost.sacrifice as PermanentFilter, player))
    if (victim) sacrificePermanent(state, victim)
  }
  const object: StackObject = {
    id: 's' + state.nextId++,
    kind: 'ability',
    controller: player,
    sourceCard: permanent,
    source: permanent.iid,
    ability,
    targets: chosen,
    text: abilityText(ability),
  }
  state.stack.push(object)
  note(state, state.players[player].name + ' activates ' + permanent.def.name + '.', player, permanent.def.name)
  state.passes = 0
  state.priority = player
  settle(state)
}


// ---------- combat ----------

function staticPrevents(state: GameState, permanent: CardInstance, kind: 'cantAttack' | 'cantBlock' | 'cantBeBlocked'): boolean {
  for (const source of state.battlefield) {
    for (const ability of source.def.abilities) {
      if (ability.kind !== 'static' || ability.effect.kind !== kind) continue
      if (ability.condition && !matchesCondition(state, ability.condition, source.controller, source)) continue
      if (matchesPermanent(state, permanent, ability.effect.filter, source.controller)) return true
    }
  }
  for (const e of state.effects) {
    if (e.effect.kind !== kind) continue
    if (matchesPermanent(state, permanent, e.effect.filter, e.controller)) return true
  }
  return false
}

export function canAttack(state: GameState, permanent: CardInstance): boolean {
  if (!isCreature(state, permanent)) return false
  if (permanent.controller !== state.active) return false
  if (permanent.tapped) return false
  if (permanent.sick && !hasKeyword(state, permanent, 'haste')) return false
  if (hasKeyword(state, permanent, 'defender')) return false
  if (effectivePower(state, permanent) <= 0) return false
  if (staticPrevents(state, permanent, 'cantAttack')) return false
  return true
}

export function canBlock(state: GameState, blocker: CardInstance, attacker: CardInstance): boolean {
  if (!isCreature(state, blocker) || blocker.tapped) return false
  if (blocker.controller === attacker.controller) return false
  if (hasKeyword(state, attacker, 'flying') && !hasKeyword(state, blocker, 'flying') && !hasKeyword(state, blocker, 'reach')) return false
  if (staticPrevents(state, attacker, 'cantBeBlocked')) return false
  if (blocker.def.colors.some((color) => hasProtection(state, attacker, color))) return false
  if (attacker.def.colors.some((color) => hasProtection(state, blocker, color))) return false
  return true
}

function anyFirstStrike(state: GameState) {
  if (!state.combat) return false
  for (const id of state.combat.attackers) {
    const p = state.battlefield.find((x) => x.iid === id)
    if (p && (hasKeyword(state, p, 'firstStrike') || hasKeyword(state, p, 'doubleStrike'))) return true
    for (const blocker of state.combat.blockers[id] ?? []) {
      const b = state.battlefield.find((x) => x.iid === blocker)
      if (b && (hasKeyword(state, b, 'firstStrike') || hasKeyword(state, b, 'doubleStrike'))) return true
    }
  }
  return false
}

interface DamageEvent {
  target: CardInstance | PlayerId
  amount: number
  source: CardInstance
  sourcePlayer: PlayerId
  combat: boolean
}

export function performCombatDamage(state: GameState): boolean {
  const combat = state.combat
  if (!combat) return false
  const first = !combat.firstStrikeDone && anyFirstStrike(state)
  const events: DamageEvent[] = []
  const deals = (p: CardInstance) => {
    const fs = hasKeyword(state, p, 'firstStrike')
    const ds = hasKeyword(state, p, 'doubleStrike')
    return first ? fs || ds : !fs || ds
  }
  for (const attackerId of combat.attackers) {
    const attacker = state.battlefield.find((p) => p.iid === attackerId)
    if (!attacker) continue
    const declaredBlockers = combat.blockers[attackerId] ?? []
    const blockers = declaredBlockers
      .map((id) => state.battlefield.find((p) => p.iid === id))
      .filter((p): p is CardInstance => !!p)
    if (deals(attacker)) {
      let remaining = effectivePower(state, attacker)
      // A creature that was blocked stays blocked even if every blocker is gone.
      // Only trample carries damage through an empty or exhausted lane.
      if (!declaredBlockers.length) {
        if (remaining > 0)
          events.push({ target: other(state, attacker.controller), amount: remaining, source: attacker, sourcePlayer: attacker.controller, combat: true })
      } else {
        for (const blocker of blockers) {
          if (remaining <= 0) break
          const lethal = hasKeyword(state, attacker, 'deathtouch') ? 1 : Math.max(1, effectiveToughness(state, blocker) - blocker.damage)
          const assign = Math.min(remaining, lethal)
          if (assign > 0) events.push({ target: blocker, amount: assign, source: attacker, sourcePlayer: attacker.controller, combat: true })
          remaining -= assign
        }
        if (remaining > 0 && hasKeyword(state, attacker, 'trample'))
          events.push({ target: other(state, attacker.controller), amount: remaining, source: attacker, sourcePlayer: attacker.controller, combat: true })
      }
    }
    for (const blocker of blockers) {
      if (!deals(blocker)) continue
      const amount = effectivePower(state, blocker)
      if (amount > 0) events.push({ target: attacker, amount, source: blocker, sourcePlayer: blocker.controller, combat: true })
    }
  }
  const triggers: PendingTrigger[] = []
  for (const event of events) {
    if (typeof event.target === 'string') {
      const side = state.players[event.target]
      let amount = event.amount
      if (side.prevent) {
        const blocked = Math.min(side.prevent, amount)
        side.prevent -= blocked
        amount -= blocked
      }
      if (amount <= 0) continue
      side.life -= amount
      note(state, side.name + ' takes ' + amount + ' combat damage.', event.sourcePlayer, event.source.def.name)
      if (hasKeyword(state, event.source, 'lifelink')) gainLife(state, event.sourcePlayer, amount, event.source)
      triggers.push(...collectEventTriggers(state, { event: 'dealsDamage', player: event.sourcePlayer, permanent: event.source, card: event.source, targetPlayer: event.target, targetKind: 'player', combatOnly: true }))
    } else {
      const target = event.target
      if (target.prevent) {
        const blocked = Math.min(target.prevent, event.amount)
        target.prevent -= blocked
        event.amount -= blocked
      }
      if (event.amount <= 0) continue
      const deathtouch = hasKeyword(state, event.source, 'deathtouch')
      target.damage += deathtouch ? Math.max(event.amount, effectiveToughness(state, target) - target.damage) : event.amount
      note(state, target.def.name + ' takes ' + event.amount + ' combat damage.', event.sourcePlayer, event.source.def.name)
      if (hasKeyword(state, event.source, 'lifelink')) gainLife(state, event.sourcePlayer, event.amount, event.source)
      triggers.push(...collectEventTriggers(state, { event: 'isDealtDamage', player: target.controller, permanent: target, card: target, targetKind: 'creature', targetPlayer: event.sourcePlayer }))
      triggers.push(...collectEventTriggers(state, { event: 'dealsDamage', player: event.sourcePlayer, permanent: event.source, card: event.source, targetPlayer: target.controller, targetKind: 'creature', combatOnly: true }))
    }
  }
  if (first) {
    combat.firstStrikeDone = true
    combat.damageStep = 1
  } else combat.damageStep = 2
  checkStateBasedActions(state)
  if (state.winner) return false
  queueTriggers(state, triggers)
  state.passes = 0
  state.priority = state.active
  return first
}

export function declareAttackers(state: GameState, player: PlayerId, attackers: string[]) {
  if (state.pending?.kind !== 'attackers' || state.pending.player !== player) throw Error('It is not time to declare attackers.')
  if (player !== state.active) throw Error('Only the active player attacks.')
  const chosen: CardInstance[] = []
  for (const iid of attackers) {
    const permanent = state.battlefield.find((p) => p.iid === iid)
    if (!permanent || !canAttack(state, permanent)) throw Error('Choose ready attackers only.')
    chosen.push(permanent)
  }
  state.combat = { attackers: chosen.map((p) => p.iid), blockers: {}, order: {}, damageStep: 0, firstStrikeDone: false }
  for (const permanent of chosen) if (!hasKeyword(state, permanent, 'vigilance')) permanent.tapped = true
  state.pending = undefined
  state.passes = 0
  state.priority = state.active
  for (const permanent of chosen)
    queueTriggers(state, collectEventTriggers(state, { event: 'attacks', player, permanent, card: permanent }))
  settle(state)
}

export function declareBlockers(state: GameState, player: PlayerId, blocks: Record<string, string[]>) {
  if (state.pending?.kind !== 'blockers' || state.pending.player !== player) throw Error('It is not time to declare blockers.')
  const combat = state.combat
  if (!combat) throw Error('There is no combat.')
  const seen = new Set<string>()
  const legal: Record<string, string[]> = {}
  for (const [attackerId, blockerIds] of Object.entries(blocks)) {
    const attacker = state.battlefield.find((p) => p.iid === attackerId)
    if (!attacker || !combat.attackers.includes(attackerId)) throw Error('That creature is not attacking.')
    const list: string[] = []
    for (const blockerId of blockerIds) {
      const blocker = state.battlefield.find((p) => p.iid === blockerId)
      if (!blocker || blocker.controller !== player || seen.has(blockerId) || !canBlock(state, blocker, attacker))
        throw Error('That block is not legal.')
      seen.add(blockerId)
      list.push(blockerId)
    }
    if (hasKeyword(state, attacker, 'menace') && list.length === 1) throw Error('A menace creature must be blocked by two or more creatures.')
    if (list.length) legal[attackerId] = list
  }
  for (const attackerId of combat.attackers) {
    const attacker = state.battlefield.find((p) => p.iid === attackerId)
    if (attacker && hasKeyword(state, attacker, 'menace') && !(legal[attackerId]?.length)) {
      // A menace creature may still be unblocked; only a single blocker is invalid.
    }
  }
  combat.blockers = legal
  state.pending = undefined
  state.passes = 0
  state.priority = state.active
  for (const [attackerId, blockerIds] of Object.entries(legal)) {
    const attacker = state.battlefield.find((p) => p.iid === attackerId)
    if (attacker && blockerIds.length)
      queueTriggers(state, collectEventTriggers(state, { event: 'becomesBlocked', player, permanent: attacker, card: attacker }))
    for (const blockerId of blockerIds) {
      const blocker = state.battlefield.find((p) => p.iid === blockerId)
      if (blocker) queueTriggers(state, collectEventTriggers(state, { event: 'blocks', player, permanent: blocker, card: blocker }))
    }
  }
  settle(state)
}

// ---------- turn and step machine ----------

function collectStepTriggers(state: GameState, step: Step) {
  queueTriggers(state, collectEventTriggers(state, { event: 'beginStep', player: state.active, step }))
}

function expireEffects(state: GameState) {
  state.effects = state.effects.filter((e) => e.expires !== 'endOfTurn')
}

function removeDamage(state: GameState) {
  for (const p of state.battlefield) p.damage = 0
}

function startNextTurn(state: GameState) {
  for (const id of Object.keys(state.players)) {
    emptyMana(state, id)
    state.players[id].prevent = 0
  }
  removeDamage(state)
  expireEffects(state)
  state.turn++
  state.active = other(state, state.active)
  state.priority = state.active
  state.step = 'untap'
  state.passes = 0
  const side = state.players[state.active]
  side.landsPlayed = 0
  side.lifeGainedThisTurn = 0
  side.spellsCastThisTurn = 0
  side.noncreatureSpellsCastThisTurn = 0
  side.drawsThisTurn = 0
  state.combat = undefined
}

export function passPriority(state: GameState, player: PlayerId) {
  if (state.winner || state.pending) throw Error('There is no priority to pass.')
  if (state.priority !== player) throw Error('Wait for the other player.')
  state.passes++
  state.priority = other(state, player)
  settle(state)
}

export function settle(state: GameState) {
  for (let guard = 0; guard < 4096; guard++) {
    if (state.winner || state.pending) return
    if (state.passes >= 2) {
      if (state.stack.length) resolveStackObject(state)
      else advanceStep(state)
      continue
    }
    if (hasMeaningfulActions(state, state.priority)) return
    state.passes++
    state.priority = other(state, state.priority)
  }
  throw Error('The game stopped advancing.')
}

function hasLegalBlocker(state: GameState, player: PlayerId): boolean {
  if (!state.combat) return false
  for (const attackerId of state.combat.attackers) {
    const attacker = state.battlefield.find((p) => p.iid === attackerId)
    if (!attacker) continue
    if (state.battlefield.some((p) => p.controller === player && canBlock(state, p, attacker))) return true
  }
  return false
}

export function advanceStep(state: GameState) {
  for (const id of Object.keys(state.players)) emptyMana(state, id)
  if (state.winner) return
  switch (state.step) {
    case 'untap': {
      for (const p of state.battlefield) {
        p.usedTriggers = []
        if (p.controller !== state.active) continue
        p.tapped = false
        if (isCreature(state, p)) p.sick = false
      }
      state.step = 'upkeep'
      state.priority = state.active
      state.passes = 0
      collectStepTriggers(state, 'upkeep')
      return
    }
    case 'upkeep': {
      state.step = 'draw'
      state.priority = state.active
      state.passes = 0
      if (!(state.turn === 1)) draw(state, state.active, 1)
      return
    }
    case 'draw': {
      state.step = 'main1'
      state.priority = state.active
      state.passes = 0
      return
    }
    case 'main1': {
      state.step = 'beginCombat'
      state.priority = state.active
      state.passes = 0
      collectStepTriggers(state, 'beginCombat')
      return
    }
    case 'beginCombat': {
      if (!state.battlefield.some((p) => p.controller === state.active && canAttack(state, p))) {
        state.step = 'endCombat'
        state.priority = state.active
        state.passes = 0
        return
      }
      state.step = 'declareAttackers'
      state.combat = { attackers: [], blockers: {}, order: {}, damageStep: 0, firstStrikeDone: false }
      state.pending = { kind: 'attackers', player: state.active }
      state.priority = state.active
      state.passes = 0
      return
    }
    case 'declareAttackers': {
      if (!state.combat?.attackers.length) {
        state.step = 'endCombat'
        state.priority = state.active
        state.passes = 0
        return
      }
      if (!hasLegalBlocker(state, other(state, state.active))) {
        state.step = 'combatDamage'
        state.priority = state.active
        state.passes = 0
        performCombatDamage(state)
        return
      }
      state.step = 'declareBlockers'
      state.pending = { kind: 'blockers', player: other(state, state.active) }
      state.priority = state.active
      state.passes = 0
      return
    }
    case 'declareBlockers': {
      state.step = 'combatDamage'
      state.priority = state.active
      state.passes = 0
      performCombatDamage(state)
      return
    }
    case 'combatDamage': {
      if (state.combat?.damageStep === 1) {
        performCombatDamage(state)
        state.step = 'combatDamage'
        state.priority = state.active
        state.passes = 0
        return
      }
      state.step = 'endCombat'
      state.priority = state.active
      state.passes = 0
      return
    }
    case 'endCombat': {
      state.combat = undefined
      state.step = 'main2'
      state.priority = state.active
      state.passes = 0
      return
    }
    case 'main2': {
      state.step = 'end'
      state.priority = state.active
      state.passes = 0
      collectStepTriggers(state, 'end')
      return
    }
    case 'end': {
      state.step = 'cleanup'
      state.priority = state.active
      state.passes = 0
      removeDamage(state)
      expireEffects(state)
      if (state.players[state.active].hand.length > 7) {
        state.pending = { kind: 'discard', player: state.active, count: state.players[state.active].hand.length - 7 }
        return
      }
      startNextTurn(state)
      return
    }
    case 'cleanup': {
      startNextTurn(state)
      return
    }
  }
}

export function discardForCleanup(state: GameState, player: PlayerId, iid: string) {
  if (state.pending?.kind !== 'discard' || state.pending.player !== player) throw Error('There is no discard to make.')
  const card = state.players[player].hand.find((c) => c.iid === iid)
  if (!card) throw Error('Choose a card in your hand.')
  discardCard(state, player, card)
  if (state.players[player].hand.length > 7) {
    state.pending = { kind: 'discard', player, count: state.players[player].hand.length - 7 }
    return
  }
  state.pending = undefined
  startNextTurn(state)
  settle(state)
}

export function startTurn(state: GameState, player: PlayerId) {
  state.active = player
  state.priority = player
  state.step = 'untap'
  state.passes = 0
  const side = state.players[player]
  side.landsPlayed = 0
  side.lifeGainedThisTurn = 0
  side.spellsCastThisTurn = 0
  side.noncreatureSpellsCastThisTurn = 0
  side.drawsThisTurn = 0
}


// ---------- public actions and views ----------

export type GameAction =
  | { type: 'playLand'; card: string }
  | { type: 'cast'; card: string; kicked?: boolean; x?: number; flashback?: boolean; targets?: TargetRef[] }
  | { type: 'activate'; permanent: string; ability: number; targets?: TargetRef[] }
  | { type: 'pass' }
  | { type: 'attack'; attackers: string[] }
  | { type: 'block'; blocks: Record<string, string[]> }
  | { type: 'discard'; card: string }
  | { type: 'cycle'; card: string }
  | { type: 'concede' }

export function applyAction(state: GameState, player: PlayerId, action: GameAction) {
  if (!state.players[player]) throw Error('You are not in this duel.')
  if (state.winner) throw Error('The duel has ended.')
  switch (action.type) {
    case 'playLand':
      playLand(state, player, action.card)
      return
    case 'cast':
      castSpell(state, player, action.card, action)
      return
    case 'activate':
      activateAbility(state, player, action.permanent, action.ability, action.targets)
      return
    case 'pass':
      passPriority(state, player)
      return
    case 'attack':
      declareAttackers(state, player, action.attackers)
      return
    case 'block':
      declareBlockers(state, player, action.blocks)
      return
    case 'discard':
      discardForCleanup(state, player, action.card)
      return
    case 'cycle':
      cycleCard(state, player, action.card)
      return
    case 'concede':
      lose(state, player, 'conceded')
      state.pending = undefined
      return
  }
}

function cardView(state: GameState, card: CardInstance): CardView {
  const keywords = Object.keys(KEYWORDS).filter((k) => hasKeyword(state, card, k))
  const attacking = !!state.combat?.attackers.includes(card.iid)
  const blocking = Object.values(state.combat?.blockers ?? {}).some((ids) => ids.includes(card.iid))
  return {
    ...card.def,
    iid: card.iid,
    controller: card.controller,
    tapped: card.tapped,
    damage: card.damage,
    counters: { ...card.counters },
    powerNow: effectivePower(state, card),
    toughnessNow: effectiveToughness(state, card),
    keywords,
    attacking,
    blocking,
    isToken: card.isToken,
    attachedTo: card.attachedTo,
  }
}

function playerView(state: GameState, id: PlayerId, reveal: boolean): PlayerView {
  const side = state.players[id]
  return {
    id,
    name: side.name,
    life: side.life,
    hand: reveal ? side.hand.map((c) => cardView(state, c)) : [],
    library: side.library.length,
    graveyard: side.graveyard.map((c) => cardView(state, c)),
    exile: side.exile.map((c) => cardView(state, c)),
    mana: { ...side.mana },
    landsPlayed: side.landsPlayed,
  }
}

function targetName(state: GameState, target: TargetRef): string {
  if (target.kind === 'player') return state.players[target.id]?.name ?? 'player'
  if (target.kind === 'spell') return state.stack.find((s) => s.id === target.id)?.text ?? 'spell'
  return state.battlefield.find((p) => p.iid === target.id)?.def.name ?? 'permanent'
}

export function viewFor(state: GameState, viewer: PlayerId): GameView {
  const foe = other(state, viewer)
  return {
    id: state.id,
    turn: state.turn,
    active: state.active,
    priority: state.priority,
    step: state.step,
    you: playerView(state, viewer, true),
    opponent: playerView(state, foe, false),
    battlefield: state.battlefield.map((p) => cardView(state, p)),
    stack: state.stack.map<StackView>((s) => ({
      id: s.id,
      kind: s.kind,
      controller: s.controller,
      card: s.card ? cardView(state, s.card) : undefined,
      text: s.text ?? s.card?.def.name ?? '',
      targets: s.targets.map((t) => ({ kind: t.kind, id: t.id, name: targetName(state, t) })),
    })),
    combat: state.combat
      ? { attackers: [...state.combat.attackers], blockers: { ...state.combat.blockers } }
      : undefined,
    winner: state.winner,
    log: state.log,
    pending: state.pending,
    landsPlayed: state.players[viewer].landsPlayed,
    legal: {
      lands: playableLands(state, viewer).map((card) => card.iid),
      casts: castableSpells(state, viewer).map((spell) => ({ card: spell.card.iid, kicked: spell.kicked, flashback: spell.flashback })),
      abilities: activatableAbilities(state, viewer).map((entry) => ({ permanent: entry.permanent.iid, ability: entry.index })),
      cycles: cycableCards(state, viewer).map((card) => card.iid),
      attacks: state.battlefield.filter((p) => p.controller === viewer && canAttack(state, p)).map((p) => p.iid),
      blocks: state.combat
        ? state.combat.attackers.flatMap((attackerId) => {
            const attacker = state.battlefield.find((p) => p.iid === attackerId)
            if (!attacker) return []
            return state.battlefield
              .filter((p) => p.controller === viewer && canBlock(state, p, attacker))
              .map((p) => ({ blocker: p.iid, attacker: attackerId }))
          })
        : [],
    },
  }
}

export function actionLabel(state: GameState, action: GameAction): string {
  switch (action.type) {
    case 'playLand':
      return 'Play ' + (state.players[state.priority].hand.find((c) => c.iid === action.card)?.def.name ?? 'land')
    case 'cast':
      return 'Cast ' + (state.players[state.priority].hand.find((c) => c.iid === action.card)?.def.name ?? 'spell')
    case 'activate':
      return 'Activate ' + (state.battlefield.find((p) => p.iid === action.permanent)?.def.name ?? 'ability')
    case 'pass':
      return 'Pass'
    case 'attack':
      return 'Attack'
    case 'block':
      return 'Block'
    case 'discard':
      return 'Discard'
    case 'cycle':
      return 'Cycle'
    case 'concede':
      return 'Concede'
  }
}
