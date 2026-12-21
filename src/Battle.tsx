import { manaNotation } from './manaCost'
import { color, colorName } from './colors'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  BookOpen,
  Clock3,
  CircleAlert,
  Eye,
  Feather,
  Flag,
  Heart,
  HeartPulse,
  Layers,
  SkipForward,
  Moon,
  ScrollText,
  Shield,
  ShieldCheck,
  Skull,
  Snowflake,
  Sword,
  Swords,
  Trophy,
  Undo2,
  X,
  Zap,
  ChevronsRight,
  GalleryHorizontalEnd,
  Gauge,
} from 'lucide-react'
import type { Card } from './world'
import {
  canAttack,
  canBlock,
  canCast,
  castCost,
  payment,
  responding,
  type PendingSpell,
  type BattleEvent,
  targets,
  UNIT_LIMIT,
  type Action,
  type BattleView,
  type SideView,
  type Unit,
  type View,
} from './engine'
import {
  Art,
  CardFace,
  CardRow,
  FieldArt,
  Detail,
  Modal,
  Rule,
  SchoolIcon,
  hues,
  keywordName,
  PreviewArt,
  costLabel,
} from './ui'
import { chime } from './audio'
import { battleHistory } from './history'
import { cardType, hasUndertow, pips } from './edition'
import { combatBonus, UNDERTOW } from './duel'
import { ManaChoice } from './ManaChoice'
import { ManaburnSelect } from './ManaburnSelect'
import { useCardDrag } from './useCardDrag'
import './battle.css'

interface Props {
  v: View
  act: (action: Action) => void
  busy: boolean
  inspect: (card: Card) => void
  showBracket: () => void
  onSettled?: () => void
  fresh?: boolean
}

type Panel = 'journal' | 'concede' | 'own' | 'other' | 'hand'

const abilityIcon = {
  Flying: Feather,
  Guard: Shield,
  Lifesteal: HeartPulse,
  Venom: Skull,
  Trample: ChevronsRight,
  Vigilance: Eye,
  Haste: Zap,
}

function undertowLimit(b: BattleView, card: Card) {
  const top = b.stack?.at(-1)
  if (!top || top.side !== b.foe.id || !hasUndertow(card)) return
  const lands = b.you.lands.filter((c) => c.school === 'Tide').length
  if (lands < top.card.cost)
    return (
      'Undertow needs ' +
      top.card.cost +
      (top.card.cost === 1 ? ' blue land to counter ' : ' blue lands to counter ') +
      top.card.name +
      '. You control ' +
      lands +
      '.'
    )
}

function stoppedSpell(event: BattleEvent) {
  return event.source === UNDERTOW
    ? 'Undertow countered ' + event.card!.name
    : event.card!.name + ' lost its target'
}

function unavailable(b: BattleView, i: number) {
  const c = b.hand[i]
  if (b.phase === 'finished') return 'The duel has ended.'
  if (b.priority !== b.you.id) return 'Wait for your turn to act.'
  if (b.edition === 2) {
    if (responding(b) && cardType(c) !== 'Reaction') return 'Only reactions can be cast in response.'
    if (b.phase === 'block' && cardType(c) !== 'Reaction')
      return 'Only reactions can be cast while defending.'
    if (cardType(c) === 'Land' && b.you.landPlayed) return 'You already played a land this turn.'
    if (payment(b, i) === null) {
      const ready = b.you.lands.filter((land, j) => land.school === c.school && !b.you.spent.includes(j))
      const missing = pips(c) - ready.length
      const total = c.cost - b.you.mana
      if (missing > 0)
        return 'Need ' + manaNotation(total - missing, Array.from({ length: missing }, () => c.school))
    }
  }
  if (b.phase === 'block' && c.kind === 'creature') return 'Only spells can be played while defending.'
  if (castCost(b, i) > b.you.mana) return 'Need {' + (castCost(b, i) - b.you.mana) + '}'
  if (c.kind === 'creature') return 'Your board already has ' + UNIT_LIMIT + ' creatures.'
  if (c.effect === 'rally' || c.effect === 'grow') return 'You need a creature in play.'
  if (c.effect === 'blast') return 'Your opponent has no creatures.'
  return undertowLimit(b, c) ?? 'You need an unfrozen enemy creature.'
}

// The first cast is counted across both main phases, even if that creature died.
function relicPreview(you: SideView, relics: Card[], card: Card) {
  if (cardType(card) === 'Artifact')
    return {
      hint: you.creatureCast
        ? 'You already cast a creature this turn. The bonus starts next turn.'
        : 'Cast this before your first creature this turn to give it +1/+1.',
    }
  if (card.kind !== 'creature') return
  if (!relics.length) return
  if (you.creatureCast)
    return {
      hint: 'You already cast your first creature this turn. No artifact bonus.',
    }
  const bonus = '+' + relics.length + '/+' + relics.length
  const source =
    relics.length === 1 ? relics[0].name + ' gives' : 'Your ' + relics.length + ' artifacts give'
  return {
    bonus,
    hint: source + ' this creature ' + bonus + ' permanently as it enters.',
  }
}

type Frame = {
  board: BattleView
  event: BattleEvent
  effects: BattleEvent[]
  pairs: Pairs
  title: string
  line: string
  duration: number
}

const sounds: Partial<Record<BattleEvent['type'], Parameters<typeof chime>[0]>> = {
  attack: 'clash',
  postcombat: 'soft',
  block: 'clash',
  land: 'land',
  queue: 'soft',
  pass: 'soft',
  clash: 'clash',
  fizzle: 'fall',
  cast: 'cast',
  shield: 'shield',
  damage: 'hurt',
  death: 'fall',
  turn: 'turn',
  draw: 'draw',
  grow: 'soft',
  heal: 'soft',
  freeze: 'shield',
  mana: 'soft',
  trigger: 'soft',
}

// Only the board is mutable during playback. Portraits, rules, and the public
// history can be shared by all frames, including those in a long combat.
function snapshot(board: BattleView): BattleView {
  const side = (s: SideView): SideView => ({
    ...s,
    lands: s.lands.slice(),
    spent: s.spent.slice(),
    permanents: s.permanents.slice(),
    grave: s.grave.slice(),
    units: s.units.map((u) => ({ ...u })),
  })
  return {
    ...board,
    hand: board.hand.slice(),
    stack: board.stack?.slice(),
    attackers: board.attackers.slice(),
    you: side(board.you),
    foe: side(board.foe),
  }
}

// At response tables, spending the card and resolving it are distinct events.
function leavesHand(b: BattleView, e: BattleEvent) {
  return e.type === 'land' || e.type === (b.stack ? 'queue' : 'cast')
}

/** Show only the public actions since the last poll. Never infer a hidden draw.
 * If a reconnect skipped the retained history, jump directly to the live view. */
export function playback(previous: BattleView, current: BattleView): Frame[] {
  const seen = previous.events?.at(-1)?.seq ?? 0
  const fresh = (current.events ?? []).filter((e) => e.seq > seen)
  if (!fresh.length || fresh[0].seq !== seen + 1 || previous.foe.id !== current.foe.id) return []
  const board = snapshot(previous)
  const frames: Frame[] = []
  let pairs: Pairs = { ...board.blocks }
  for (const e of fresh) {
    const own = e.side === board.you.id
    const side = own ? board.you : board.foe
    const opposite = own ? board.foe : board.you
    const actor = own ? 'You' : side.name
    const unit = side.units.find((u) => u.id === e.target)
    const who = unit?.card.name ?? actor
    const amount = e.amount ?? 0
    const change = e.before + ' → ' + e.after
    let title = actor,
      line = e.text ?? '',
      duration = 390
    if (leavesHand(board, e)) {
      side.handSize--
      if (own) {
        const i = board.hand.findIndex((c) => c.id === e.card?.id)
        if (i !== -1) board.hand.splice(i, 1)
      }
      title = e.card!.name
      duration = own ? 390 : 740
    }
    switch (e.type) {
      case 'land':
        side.lands.push(e.card!)
        side.landPlayed = true
        side.maxMana = side.lands.length
        line = actor + (own ? ' play a ' : ' plays a ') + color(e.card!.school) + ' land'
        break
      case 'queue':
        board.stack?.push({
          card: e.card!,
          side: side.id,
          target: e.target,
          first: e.first!,
          schoolCount: e.schoolCount!,
        })
        board.priority = opposite.id
        board.passes = 1
        if (e.card!.kind === 'creature') side.creatureCast = true
        duration = own ? 230 : 440
        break
      case 'pass':
        board.priority = opposite.id
        board.passes = 1
        duration = 160
        break
      case 'clash':
        board.phase = 'clash'
        board.blocks = { ...pairs }
        board.priority = board.active
        board.passes = 0
        title = 'Before damage'
        duration = 240
        break
      case 'fizzle':
      case 'cast':
        if (board.stack) {
          board.stack.pop()
          board.passes = 0
          board.priority =
            !board.stack.length && board.phase === 'block'
              ? board.active === side.id
                ? opposite.id
                : side.id
              : board.active
          title = e.card!.name
          line = e.type === 'fizzle' ? stoppedSpell(e) : 'Resolves'
        } else
          line =
            actor +
            (own ? ' cast ' : ' casts ') +
            (board.edition === 2 ? cardType(e.card!) : e.card!.kind)
        if (e.type === 'fizzle') side.grave.push(e.card!)
        else if (e.unit) {
          side.units.push({ ...e.unit })
          side.creatureCast = true
        } else if (board.edition === 2 && ['Artifact', 'Enchantment'].includes(cardType(e.card!)))
          side.permanents.push(e.card!)
        else side.grave.push(e.card!)
        break
      case 'postcombat':
        pairs = {}
        board.afterCombat = true
        board.phase = 'main'
        board.priority = side.id
        board.attackers = []
        title = 'Second main phase'
        line = own ? 'Your turn continues' : actor + ' continues'
        duration = 270
        break
      case 'turn':
        pairs = {}
        if (board.postcombat) board.afterCombat = false
        side.creatureCast = opposite.creatureCast = false
        board.turn = e.after ?? board.turn + 1
        board.active = board.priority = side.id
        board.phase = 'main'
        board.attackers = []
        if (board.edition !== 2) side.maxMana = Math.min(10, side.maxMana + 1)
        side.landPlayed = false
        side.spent = []
        for (const u of [...side.units, ...opposite.units]) u.health = u.maxHealth
        for (const u of side.units) u.tapped = u.sick = false
        for (const u of opposite.units) if (u.frozen > 0) u.frozen--
        title = own ? 'Your turn' : actor + '’s turn'
        line = 'Turn ' + board.turn
        break
      case 'mana':
        side.mana = e.after!
        if (amount < 0 && e.indices) side.spent.push(...e.indices)

        line = 'Mana ' + change
        duration = 310
        break
      case 'draw':
        side.handSize = e.after!
        side.deckSize -= amount
        // Only our own final hand is available to us.
        if (own && current.hand[side.handSize - 1]) board.hand.push(current.hand[side.handSize - 1])
        line = 'Draw · Hand ' + change
        duration = 270
        break
      case 'attack':
        board.phase = 'block'
        board.priority = opposite.id
        board.attackers.push(e.source!)
        for (const u of side.units) if (u.id === e.source) u.tapped = u.card.keyword !== 'Vigilance'
        title = e.card!.name
        line = 'Attack ' + board.attackers.length + ' · ' + amount + ' power'
        break
      case 'block':
        pairs[e.target!] = e.source!
        title = e.card!.name
        line = 'Blocks attack ' + (board.attackers.indexOf(e.target!) + 1)
        break
      case 'shield':
        if (unit) unit.ward = false
        title = who
        line = 'Shield stops ' + amount + ' damage'
        duration = 490
        break
      case 'death':
        title = who
        line = 'Falls in battle'
        duration = 370
        break
      case 'damage':
      case 'heal':
        if (unit) unit.health = e.after!
        else if (e.target === side.id) side.life = e.after!
        title = who
        line = (unit ? 'Health ' : 'Life ') + change
        break
      case 'grow':
        if (unit) {
          unit.attack += amount
          unit.health += amount
          unit.maxHealth += amount
        }
        title = who
        line = '+' + amount + ' / +' + amount
        break
      case 'freeze':
        if (unit) unit.frozen = amount
        title = who
        line = 'Frozen'
        break
      case 'trigger':
        if (unit && e.unit?.ward) unit.ward = true
        duration = 640
        break
      case 'win':
        for (const spell of board.stack ?? []) {
          const owner = spell.side === side.id ? side : opposite
          owner.grave.push(spell.card)
        }
        board.phase = 'finished'
        if (board.postcombat) board.afterCombat = false
        board.winner = side.id
        board.priority = ''
        board.attackers = []
        title = own ? 'Victory' : 'Defeat'
        duration = 330
        break
    }
    if (board.stack && ['postcombat', 'turn', 'win'].includes(e.type)) {
      delete board.blocks
      board.passes = 0
      board.stack = []
    }
    // Freeze a small public snapshot. The next beat can remove the defeated
    // creature, while its death frame still has the original portrait.
    frames.push({
      board: snapshot(board),
      event: e,
      effects: [e],
      pairs: { ...pairs },
      title,
      line,
      duration,
    })
    if (unit && (e.type === 'death' || e.type === 'freeze'))
      board.attackers = board.attackers.filter((id) => id !== unit.id)
    if (e.type === 'death' && unit) {
      side.units.splice(side.units.indexOf(unit), 1)
      side.grave.push(unit.card)
    }
  }
  // Automatic passes add no replay beat. The final frame must expose the live
  // priority, including any passes skipped when a player couldn't respond.
  const last = frames.at(-1)!.board
  last.priority = current.priority
  if (current.stack) last.passes = current.passes
  const pace = Math.min(1, 5200 / frames.reduce((sum, f) => sum + f.duration, 0))
  for (const frame of frames) frame.duration = Math.max(140, Math.round(frame.duration * pace))
  return frames
}

/** A bot may finish its opening turn before we see the table. Rewind only
 * its public changes. Dealt cards remain private, even in this first frame. */
export function openingPlayback(live: BattleView) {
  const first = live.events?.[0]
  if (
    first?.seq !== 1 ||
    first.type !== 'turn' ||
    first.after !== 1 ||
    first.side !== live.foe.id ||
    live.turn > 2 ||
    live.winner ||
    live.events.some(
      (e) => e.side === live.you.id && ['queue', 'cast', 'land', 'attack', 'block'].includes(e.type),
    )
  )
    return []
  const openingSide = (side: SideView): SideView => {
    const events = live.events.filter((e) => e.side === side.id)
    const draws = events.filter((e) => e.type === 'draw').length
    const played = events.filter((e) => leavesHand(live, e)).length
    const startingMana = live.edition !== 2 && side.id === first.side ? 1 : 0
    return {
      ...side,
      handSize: side.handSize - draws + played,
      deckSize: side.deckSize + draws,
      life:
        events.find((e) => e.target === side.id && (e.type === 'damage' || e.type === 'heal'))?.before ??
        side.life,
      mana: startingMana,
      maxMana: startingMana,
      landPlayed: false,
      creatureCast: false,
      lands: [],
      spent: [],
      permanents: [],
      grave: [],
      units: [],
    }
  }
  const you = openingSide(live.you)
  return playback(
    {
      ...live,
      ...(live.stack ? { stack: [], passes: 0, blocks: undefined } : {}),
      turn: 1,
      ...(live.postcombat ? { afterCombat: false } : {}),
      active: first.side,
      priority: first.side,
      phase: 'main',
      events: [first],
      attackers: [],
      log: live.log.slice(0, 1),
      you,
      foe: openingSide(live.foe),
      hand: live.hand.slice(0, you.handSize),
    },
    live,
  )
}

type Pace = 'normal' | 'quick' | 'detailed' | 'instant'
const speeds: Pace[] = ['normal', 'quick', 'instant', 'detailed']
const paceKey = 'wild-replay'
function savedPace(): Pace {
  try {
    const choice = window.localStorage.getItem(paceKey) as Pace
    if (speeds.includes(choice)) return choice
  } catch {}
  return 'normal'
}

function immediate(board: BattleView, effects: BattleEvent[]): Frame {
  return { board, effects, event: effects.at(-1)!, pairs: {}, duration: 0, title: '', line: '' }
}

function combatHit({ board, event, pairs }: Frame) {
  const { type, source, target, side } = event
  return !!(
    board.attackers.length &&
    source &&
    ['damage', 'shield', 'heal'].includes(type) &&
    (board.attackers.includes(source) ||
      Object.values(pairs).includes(source) ||
      (type === 'damage' && source === board.active && target === side))
  )
}

function clashLine(effects: BattleEvent[], { board, pairs }: Frame) {
  const blocks = Object.keys(pairs).length
  const shields = effects.filter((e) => e.type === 'shield').length
  return [
    blocks && blocks + (blocks === 1 ? ' block' : ' blocks'),
    shields && shields + (shields === 1 ? ' shield breaks' : ' shields break'),
    ...effects
      .filter((e) => e.type === 'damage' && e.target === e.side)
      .map((e) => (e.side === board.you.id ? 'You' : board.foe.name) + ' −' + e.amount + ' life'),
  ]
    .filter(Boolean)
    .join(' · ')
}

// Stage each play once. Fold bookkeeping into its cause and let each combat
// formation trade blows together. Keep defeated portraits until the fall.
function normalPlayback(frames: Frame[]): Frame[] {
  const beats: Frame[] = []
  for (const source of frames) {
    const frame = { ...source, effects: [...source.effects] }
    const e = frame.event
    const last = beats.at(-1)
    const prev = last?.event
    if (last && prev) {
      if (
        prev.side === e.side &&
        ((e.type === 'mana' && (e.amount ?? 0) > 0 && ['land', 'turn'].includes(prev.type)) ||
          (e.type === 'draw' && prev.type === 'turn'))
      ) {
        last.effects.push(e)
        last.board = frame.board
        continue
      }
      if (
        prev.side === e.side &&
        ((prev.type === 'mana' && (prev.amount ?? 0) < 0 && ['queue', 'cast'].includes(e.type)) ||
          (prev.type === 'queue' && e.type === 'cast' && prev.card?.id === e.card?.id))
      ) {
        beats.pop()
        frame.effects = [...last.effects, e]
        if (prev.type === 'queue') frame.line = last.line
      } else if (combatHit(last) && combatHit(frame)) {
        last.effects.push(e)
        last.board = frame.board
        last.line = clashLine(last.effects, last)
        last.title = 'Clash'
        last.duration = 900
        continue
      } else if (prev.type === 'death' && e.type === 'death') {
        last.effects.push(e)
        last.title = 'Aftermath'
        last.line = last.effects.length + ' creatures fall'
        continue
      }
    }
    if (e.type === 'block' && e.text) frame.line = e.text
    const play = e.type === 'land' || e.type === 'queue' || e.type === 'cast'
    const duration = play
      ? e.side === frame.board.you.id
        ? 370
        : 820
      : e.type === 'pass' || e.type === 'mana' || e.type === 'clash'
        ? 280
        : e.type === 'trigger' || e.type === 'damage' || e.type === 'shield'
          ? 720
          : 550
    frame.duration = duration
    beats.push(frame)
  }
  return beats
}

/** Quick groups simultaneous strikes on the board, then shows what the
 * opponent played. The final live state can still light up and make sound
 * without disabling controls for our own lands, spells or fresh draws. */
export function planPlayback(previous: BattleView | null, live: BattleView, pace: Pace): Frame[] {
  const seen = previous?.events?.at(-1)?.seq ?? (previous ? 0 : 1)
  const batch = (live.events ?? []).filter((e) => e.seq > seen)
  if (!batch.length || batch[0].seq !== seen + 1 || (previous && previous.foe.id !== live.foe.id))
    return []
  if (
    pace === 'instant' ||
    ((pace === 'quick' ||
      (pace === 'normal' &&
        !batch.some(
          (e) =>
            ['attack', 'block', 'clash', 'death', 'fizzle'].includes(e.type) ||
            (e.side === live.foe.id && ['queue', 'cast', 'land'].includes(e.type)),
        ))) &&
      previous?.priority === live.you.id &&
      live.priority === live.you.id &&
      previous.turn === live.turn &&
      previous.phase === live.phase &&
      previous.afterCombat === live.afterCombat)
  ) {
    return [immediate(live, batch)]
  }
  const frames = previous ? playback(previous, live) : openingPlayback(live)
  if (pace === 'detailed' || !frames.length) return frames
  if (pace === 'normal') return normalPlayback(frames)
  const result: Frame[] = []
  let group: Frame[] = []
  let pending: BattleEvent[] = []
  for (const [index, frame] of frames.entries()) {
    group.push(frame)
    const next = frames[index + 1]?.event.type
    if (
      next &&
      next !== 'turn' &&
      next !== 'postcombat' &&
      next !== 'win' &&
      !(next === 'attack' && frame.event.type !== 'attack')
    )
      continue
    const effects = [...pending, ...group.map((f) => f.event)]
    pending = []
    const played = group.filter((f) => f.event.type === 'cast' || f.event.type === 'land')
    const last = played.at(-1)
    const impacts = group.filter((f) => ['damage', 'shield', 'death'].includes(f.event.type))
    const combat = frame.board.attackers.length > 0 && impacts.length > 0 && !frame.board.stack?.length
    if (combat) {
      // Death frames still contain the original portrait. All simultaneous
      // damage is already marked before the first death leaves the field.
      const clash = group.find((f) => f.event.type === 'death') ?? impacts.at(-1)!
      result.push({
        ...clash,
        effects,
        title: 'Clash',
        line: clashLine(effects, clash),
        duration: 300,
      })
    } else if (last) {
      const spent = -effects.reduce((n, e) => n + (e.type === 'mana' ? Math.min(0, e.amount ?? 0) : 0), 0)
      const land = played.find((f) => f.event.type === 'land')
      const cards = played.filter((f) => f.event.type === 'cast')
      const actor = last.event.side === live.you.id ? 'You' : live.foe.name
      result.push({
        ...last,
        board: frame.board,
        effects,
        title: cards.length > 1 ? cards.map((c) => c.title).join(' · ') : last.title,
        duration: 310,
        line: spent
          ? (land ? land.line + ' · ' : actor + ' ') +
            (last.event.side === live.you.id ? 'spend ' : 'spends ') +
            spent +
            ' mana'
          : last.line,
      })
    } else if (frame.event.type === 'win') {
      result.push({ ...frame, effects, duration: 250 })
    } else if (!next) result.push(immediate(live, effects))
    else pending = effects
    group = []
  }
  const total = result.reduce((ms, f) => ms + f.duration, 0)
  if (total > 720) for (const f of result) f.duration = Math.floor((f.duration * 720) / total)
  return result
}

function usePlayback(live: BattleView, fresh: boolean, onSettled?: () => void) {
  const [pace, setPace] = useState(savedPace)
  const [media] = useState(() => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'))
  const [reduced, setReduced] = useState(!!media?.matches)
  const effective = reduced ? 'instant' : pace
  const [screen, setScreen] = useState<{ snapshot: BattleView; frames: Frame[] }>(() => ({
    snapshot: live,
    frames: fresh ? planPlayback(null, live, effective) : [],
  }))
  useEffect(() => {
    if (!media) return
    const change = () => {
      setReduced(media.matches)
      if (media.matches) setScreen((s) => ({ ...s, frames: [] }))
    }
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [media])
  const settled = useRef(false)
  const step = screen.frames[0]
  const frame = step?.duration ? step : undefined
  const skip = () => setScreen({ snapshot: live, frames: [] })
  const changePace = (value: Pace) => {
    setPace(value)
    skip()
    try {
      window.localStorage.setItem(paceKey, value)
    } catch {}
  }
  if (screen.snapshot !== live) {
    const frames = planPlayback(screen.snapshot, live, effective)
    const unchanged = live.events?.at(-1)?.seq === screen.snapshot.events?.at(-1)?.seq
    const queue =
      frame && (effective === 'detailed' || effective === 'normal') && frames.length
        ? [...screen.frames.filter((f) => f.duration), ...frames]
        : frames
    setScreen({ snapshot: live, frames: unchanged ? screen.frames : queue })
  }
  useEffect(() => {
    if (!step) return
    const cues = step.effects.map((e) => sounds[e.type]).filter(Boolean)
    const salient = cues.filter((c) => c !== 'soft')
    const distinct = [...new Set(salient.length ? salient : cues)]
    distinct.slice(0, 4).forEach((cue, i) => chime(cue, 0, i * 0.065))
    if (!step.duration) return
    const timer = window.setTimeout(
      () => setScreen((s) => (s.frames[0] !== step ? s : { ...s, frames: s.frames.slice(1) })),
      step.duration,
    )
    return () => window.clearTimeout(timer)
  }, [step])
  useEffect(() => {
    if (!frame && live.winner && !settled.current) {
      settled.current = true
      onSettled?.()
    }
  }, [frame, live.winner, onSettled])
  return {
    frame,
    skip,
    pace: effective,
    changePace,
    reduced,
    effects: effective === 'instant' ? [] : (step?.effects ?? []),
  }
}

function Crest({
  side,
  own,
  modern,
  targetable,
  choose,
  open,
  effects,
}: {
  side: SideView
  own: boolean
  modern: boolean
  targetable: boolean
  choose: () => void
  open: () => void
  effects: BattleEvent[]
}) {
  const { mana, maxMana, life, deckSize, handSize, lands = [], spent = [], grave, permanents = [] } = side
  const delta = effects.reduce((sum, e) => {
    if (e.target !== side.id) return sum
    if (e.type === 'damage') return sum - (e.amount ?? 0)
    if (e.type === 'heal') return sum + (e.amount ?? 0)
    return sum
  }, 0)
  const changes = effects
    .filter((e) => e.type === 'mana' && e.side === side.id)
    .flatMap((e) => e.indices ?? [])
  const drew = effects.some((e) => e.side === side.id && e.type === 'draw')
  const ready = lands.length - spent.length
  const names = lands.map(
    (land, i) => colorName(land.school) + (spent.includes(i) ? ' exhausted' : ' ready'),
  )
  const label =
    side.name +
    ', ' +
    life +
    ' life, ' +
    mana +
    ' mana, ' +
    deckSize +
    ' in deck, ' +
    handSize +
    ' in hand, ' +
    grave.length +
    ' in discard pile'
  return (
    <div className={'wm-crest ' + (own ? 'own ' : 'other ') + (targetable ? 'wm-target' : '')}>
      <button
        className="wm-portrait"
        data-drop-target={side.id}
        onClick={targetable ? choose : open}
        title={targetable ? 'Hit ' + side.name : label + (names.length ? ' · ' + names.join(', ') : '')}
        aria-label={
          (targetable ? 'Target ' : 'View field and discard pile for ') +
          label +
          (names.length ? ', ' + names.join(', ') : '')
        }
      >
        <span key={life} className={'wm-hp ' + (delta ? 'wm-hit' : '')}>
          <small>Life</small>
          <b>
            <Heart size={14} fill="currentColor" />
            {life}
          </b>
          {delta !== 0 && (
            <span className={'wm-splash ' + (delta > 0 ? 'heal' : '')}>
              {(delta > 0 ? '+' : '−') + Math.abs(delta)}
            </span>
          )}
        </span>
        <span className="wm-who">
          <b>{own ? 'You' : side.name}</b>
          {modern && (
            <span>
              {lands.length} {lands.length === 1 ? 'land' : 'lands'}
            </span>
          )}
        </span>
        <span className="wm-pool">
          <span className="wm-stock">
            <b key={mana} className={changes.length ? 'flash' : ''}>
              Mana {mana}
              <small>/{maxMana}</small>
            </b>
            {modern && (
              <span>
                {ready} ready · {spent.length} exhausted
              </span>
            )}
          </span>
          {modern && (
            <span className={'wm-lands' + (lands.length > 8 ? ' many' : '')}>
              {!lands.length && <small>{own ? 'Play a land from hand' : 'No lands in play'}</small>}
              {lands.map((land, i) => (
                <span
                  key={i}
                  className={
                    'wm-land ' +
                    (spent.includes(i) ? 'spent ' : '') +
                    (changes.includes(i) ? 'paying' : '')
                  }
                  title={names[i]}
                  style={{ '--tone': hues[land.school] } as CSSProperties}
                >
                  <SchoolIcon school={land.school} size={16} />
                </span>
              ))}
            </span>
          )}
        </span>
        {!!permanents.length && (
          <span className="wm-relics" title={permanents.map((c) => c.name).join(', ')}>
            {permanents.slice(0, 2).map((c, i) => (
              <span key={i}>
                <Art card={c} />
              </span>
            ))}
            <b>{permanents.length}</b>
          </span>
        )}
        <span className="wm-counts">
          <span key={handSize} className={drew ? 'flash' : ''}>
            Hand<b>{handSize}</b>
          </span>
          <span>
            <i className="print-back" aria-hidden="true" />
            Deck<b>{deckSize}</b>
          </span>
          <span>
            Discard pile<b>{grave.length}</b>
          </span>
        </span>
      </button>
    </div>
  )
}

type Pairs = Record<string, string>
type Defense = { pairs: Pairs; pending: string | null }
const noDefense: Defense = { pairs: {}, pending: null }

function forecast(target: Unit, source: Unit, amount: number) {
  if (!amount) return 'Safe'
  if (target.ward) return 'Shield breaks'
  if (source.card.keyword === 'Venom' || amount >= target.health) return 'Falls'
  return '−' + amount + ' health'
}

function spellLine(b: BattleView, spell: PendingSpell, below?: PendingSpell) {
  const caster = spell.side === b.you.id ? 'You' : b.foe.name
  if (!spell.target) return caster + ' · ' + cardType(spell.card)
  if (spell.target === UNDERTOW && below) return caster + ' → ' + below.card.name
  const target =
    spell.target === b.you.id
      ? 'You'
      : spell.target === b.foe.id
        ? b.foe.name
        : [...b.you.units, ...b.foe.units].find((u) => u.id === spell.target)?.card.name
  return caster + ' → ' + (target ?? 'Target gone')
}

function PendingSpells({ battle, inspect }: { battle: BattleView; inspect: Props['inspect'] }) {
  const [showOrder, openOrder] = useState(false)
  const ordered = battle.stack!.toReversed()
  const top = ordered[0]
  const yours = battle.priority === battle.you.id
  const heading = yours ? 'Your response' : 'Waiting for ' + battle.foe.name
  const line = spellLine(battle, top, ordered[1])
  const count = ordered.length + (ordered.length === 1 ? ' pending spell' : ' pending spells')
  return (
    <>
      <button
        className="wm-pending"
        data-drop-target={UNDERTOW}
        aria-label={heading + '. View ' + count + '. Next to resolve, ' + top.card.name + ' · ' + line}
        aria-haspopup="dialog"
        onClick={() => openOrder(true)}
      >
        <span className="wm-next-art" style={{ '--tone': hues[top.card.school] } as CSSProperties}>
          <PreviewArt card={top.card} />
        </span>
        <span className="wm-next-text">
          <span className="wm-next-heading">{heading}</span>
          <b>{top.card.name}</b>
          <span>{line}</span>
        </span>
        <span className="wm-next-count">
          <Layers size={15} />
          {ordered.length}
          <span> pending</span>
        </span>
      </button>
      {yours && <small className="wm-reply-hint">Cast a reaction or pass</small>}
      {showOrder && (
        <Modal title="Pending spells" close={() => openOrder(false)}>
          <p>
            Newest resolves first. If both players pass, the top spell resolves. A spell with a missing
            target has no effect.
          </p>
          <ol className="wm-spell-order">
            {ordered.map((spell, i) => (
              <li key={ordered.length - i}>
                <span>
                  {i ? 'Then' : 'Next'} · {spellLine(battle, spell, ordered[i + 1])}
                </span>
                <CardRow card={spell.card} click={() => inspect(spell.card)} />
              </li>
            ))}
          </ol>
          {battle.phase === 'clash' && (
            <p>Blocks are locked. Combat damage follows the last responses.</p>
          )}
        </Modal>
      )}
    </>
  )
}

/** Keep a half-selected block local until both ends are legal. A defensive spell
 * can remove a declared attacker between selections, invalidating an old pair. */
export function blockPlan(b: BattleView, selection: Defense) {
  const attackers = b.foe.units.filter((a) => b.attackers.includes(a.id))
  const edges = attackers.flatMap((a) =>
    b.you.units.filter((d) => canBlock(d, a)).map((d) => [a.id, d.id]),
  )
  const pairs: Pairs = {}
  for (const [a, d] of edges) {
    if (selection.pairs[a] === d && !Object.values(pairs).includes(d)) pairs[a] = d
  }
  const pending = edges.flat().find((id) => id === selection.pending) ?? null
  const choices = new Set(edges.filter((e) => !pending || e.includes(pending)).flat())
  const pairedWith = (id: string) => Object.keys(pairs).find((a) => a === id || pairs[a] === id)

  function choose(id: string): Defense | null {
    if (!choices.has(id)) return null
    if (id === pending) return { pairs, pending: null }
    const next = { ...pairs }
    const old = pairedWith(id)
    if (old) delete next[old]
    if (!pending) return { pairs: next, pending: old ? null : id }
    const [a, d] = b.attackers.includes(id) ? [id, pending] : [pending, id]
    next[a] = d
    return { pairs: next, pending: null }
  }

  const locked = b.phase === 'clash'
  const attacking = locked && b.active === b.you.id
  const combatants = attacking ? b.you.units.filter((a) => b.attackers.includes(a.id)) : attackers
  const bonus = b.phase === 'block' && Object.keys(pairs).length ? combatBonus(b, 'block') : undefined
  const defenders = attacking ? b.foe.units : (bonus?.units ?? b.you.units)
  const assignments = locked ? (b.blocks ?? {}) : pairs
  const outcomes = new Map<string, string>()
  let damage = bonus?.fatigue ?? 0,
    healing = bonus?.healing ?? 0
  const ended = bonus?.wins || damage >= b.you.life + healing
  for (const a of combatants) {
    if (ended) {
      outcomes.set(a.id, 'No combat')
      if (assignments[a.id]) outcomes.set(assignments[a.id], 'No combat')
      continue
    }
    const d = defenders.find((u) => u.id === assignments[a.id] && !u.frozen)
    if (!d && assignments[a.id] && a.card.keyword !== 'Trample') {
      outcomes.set(a.id, 'Blocked')
    } else if (!d) {
      damage += a.attack
      outcomes.set(a.id, '−' + a.attack + ' life')
    } else {
      const spill = a.card.keyword === 'Trample' ? Math.max(0, a.attack - d.health) : 0
      damage += spill
      outcomes.set(a.id, forecast(a, d, d.attack))
      outcomes.set(d.id, forecast(d, a, a.attack - spill))
      if (d.card.keyword === 'Lifesteal' && !a.ward) healing += d.attack
    }
  }
  // The same guard protects both the keyboard and the primary action.
  const submit =
    pending || responding(b) || b.phase !== 'block' || b.priority !== b.you.id
      ? null
      : { type: 'block' as const, blocks: pairs }
  return { pairs, pending, choices, choose, pairedWith, damage, healing, outcomes, submit }
}

export function Battle(props: Props) {
  return <BattleTable key={[props.v.code, props.v.battle!.foe.id, props.v.me].join('-')} {...props} />
}

function BattleTable({ v, act, busy: pendingAction, inspect, showBracket, onSettled, fresh }: Props) {
  const botOpens = !!fresh && v.players.some((p) => p.bot && p.id === v.battle!.foe.id)
  const { frame, skip, pace, changePace, reduced, effects } = usePlayback(v.battle!, botOpens, onSettled)
  const busy = pendingAction || !!frame
  const b = frame?.board ?? v.battle!
  const modern = b.edition === 2
  const { you, foe, hand, phase, attackers, priority } = b
  const [panel, setPanel] = useState<Panel | null>(null)
  const [inspecting, look] = useState<string | null>(null)
  const creature = inspecting ? [...you.units, ...foe.units].find((u) => u.id === inspecting) : null
  const [detail, setDetail] = useState<number | null>(null)
  const [casting, setCasting] = useState<Extract<Action, { type: 'cast' }> | null>(null)
  const [selected, setSwing] = useState<string[]>([])
  const [defense, setDefense] = useState(noDefense)
  const myTurn = priority === you.id
  const reply = responding(b)
  const nextSpell = b.stack?.at(-1)
  const last = b.events?.at(-1)
  const blocking = !reply && phase === 'block' && myTurn
  const postcombat = !reply && phase === 'main' && !!b.afterCombat
  const attacking = !reply && phase === 'main' && !postcombat && myTurn
  const plan = blockPlan(b, blocking ? defense : noDefense)
  const { pending: link, damage, healing } = plan
  const ready = attacking ? you.units.filter(canAttack).map((u) => u.id) : []
  // An instant may remove or freeze an attacker while a selection is open.
  const swing = selected.filter((id) => ready.includes(id))
  const targetList = casting === null ? [] : targets(b, casting.index)
  const assigned = Object.keys(plan.pairs)
  // Keep visible and keyboard order identical without reindexing a server move.
  const cards = hand.map((card, i) => ({ card, i }))
  if (modern) {
    const rank = (card: Card) =>
      cardType(card) === 'Land'
        ? you.landPlayed || phase === 'block' || reply
          ? Infinity
          : 0
        : card.cost
    cards.sort((x, y) => rank(x.card) - rank(y.card))
  }
  const legal = hand.map((_, i) => !frame && canCast(b, i))
  const relics = you.permanents.filter((c) => cardType(c) === 'Artifact')
  const previews = hand.map((card, i) =>
    modern && legal[i] ? relicPreview(you, relics, card) : undefined,
  )
  const playable = legal.filter(Boolean).length
  const lethal = blocking && damage >= you.life + healing
  const power = you.units.reduce((n, u) => n + (swing.includes(u.id) ? u.attack : 0), 0)
  const focused = detail === null ? null : hand[detail]
  const tideLimit = focused && undertowLimit(b, focused)
  const cancelLink = () => setDefense({ pairs: plan.pairs, pending: null })
  const reset = () => {
    setDefense(noDefense)
    setSwing((previous) => (previous.length ? [] : previous))
    setCasting(null)
  }
  const cancel = () => (casting !== null ? setCasting(null) : link ? cancelLink() : reset())
  const end = () => {
    setPanel(null)
    setDetail(null)
  }
  function send(a: Action) {
    if (busy) return
    if (a.type !== 'cast') reset()
    end()
    setCasting(null)
    act(a)
  }
  function cast(index: number, lands?: number[], target?: string) {
    if (busy || !canCast(b, index)) return
    if (target && !targets(b, index).includes(target)) return
    end()
    cancelLink()
    const action = { type: 'cast' as const, index, lands }
    if (target) return send({ ...action, target })
    if (targets(b, index).length) setCasting(action)
    else send(action)
  }
  const drag = useCardDrag({
    version: [b.turn, phase, priority, b.afterCombat, last?.seq, ...hand.map((c) => c.id)].join('/'),
    disabled: pendingAction || !!panel || !!creature || detail !== null,
    play(key, target) {
      const index = Number(key)
      // An untargeted drop cannot choose between countering a spell and
      // freezing a creature. Reuse the same mode selector as a click.
      if (!target && targets(b, index).includes(UNDERTOW)) {
        setCasting(null)
        setDetail(index)
      } else cast(index, undefined, target)
    },
  })
  function answer() {
    if (!myTurn || busy || casting !== null) return
    if (reply) return send({ type: 'pass' })
    if (blocking && plan.submit) send(plan.submit)
    if (attacking || postcombat) send({ type: 'attack', attackers: attacking ? swing : [] })
  }
  function chooseUnit(unit: Unit, own: boolean) {
    const { id } = unit
    if (casting !== null && targetList.includes(id)) return send({ ...casting, target: id })
    if (attacking && own && canAttack(unit) && casting === null) {
      chime()
      setSwing(swing.includes(id) ? swing.filter((s) => s !== id) : [...swing, id])
      return
    }
    if (blocking && casting === null) {
      const next = plan.choose(id)
      if (next) {
        chime()
        setDefense(next)
        return
      }
    }
    look(unit.id)
  }

  // A new priority window invalidates local selections, while unrelated remote
  // matches can update their own table without disturbing this one.
  useEffect(() => {
    reset()
    look(null)
    setDetail(null)
  }, [v.battle!.turn, v.battle!.phase, v.battle!.afterCombat, v.battle!.priority])
  useEffect(() => {
    // Keyboard focus returns to the hand when a card dialog closes. Put it on a
    // legal target so choosing a spell doesn't require tabbing around the board.
    if (casting !== null)
      drag.root.current
        ?.querySelector<HTMLButtonElement>('.wm-target button, button.wm-target')
        ?.focus({ preventScroll: true })
  }, [casting, drag.root])
  useEffect(() => {
    function press(e: KeyboardEvent) {
      if (
        drag.active ||
        e.defaultPrevented ||
        e.repeat ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector('dialog[open]')
      )
        return
      if (
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable || e.target.closest('input,textarea,select'))
      )
        return
      if (e.key.toLowerCase() === 'p' && !reduced) {
        changePace(speeds[(speeds.indexOf(pace) + 1) % speeds.length])
        chime()
        return
      }
      if (frame && e.key === 'Escape') skip()
      if (busy) return
      if (e.key === 'Escape') cancel()
      if (/^[1-9]$/.test(e.key) && cards[+e.key - 1]) {
        setCasting(null)
        setDetail(cards[+e.key - 1].i)
      }
      if (e.key.toLowerCase() === 'a' && attacking && casting === null) {
        chime('soft')
        setSwing(swing.length === ready.length ? [] : ready)
      }
      if (e.key.toLowerCase() === 'h') setPanel('hand')
      if (e.key.toLowerCase() === 'l') setPanel('journal')
      if (e.key === ' ' && e.target === document.body) {
        e.preventDefault()
        answer()
      }
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  })

  // Each declared pair shares a column. Benched units occupy the free
  // positions without disguising an unmatched attack as a block.
  const pairs = frame?.pairs ?? b.blocks ?? plan.pairs
  const columns = Math.max(1, you.units.length, foe.units.length)
  const renderRow = (side: SideView, own: boolean) => {
    const front = attackers.map((id) => (side.id === b.active ? id : pairs[id]))
    const reserved = front
      .filter((id) => side.units.some((u) => u.id === id))
      .map((id) => front.indexOf(id))
    const vacancies = Array.from({ length: columns }, (_, i) => i).filter((i) => !reserved.includes(i))
    return (
      <div
        role="group"
        className={'wm-lane ' + (own ? 'friendly' : 'rival') + (attackers.length ? ' combat' : '')}
        style={
          { '--lane-size': attackers.length ? columns : Math.max(1, side.units.length) } as CSSProperties
        }
        aria-label={own ? 'Your creatures' : 'Opponent creatures'}
      >
        {side.units.length === 0 && (
          <span className="wm-vacant" aria-hidden="true">
            {own ? 'Your field' : foe.name + '’s field'}
          </span>
        )}
        {side.units.map((unit) => {
          const { id, card } = unit
          const declared = attackers.includes(id)
          const chosen = attacking && swing.includes(id)
          const column = front.includes(id) ? front.indexOf(id) : vacancies.shift()!
          const blockingNow = !declared && front.includes(id)
          const forecast = (blocking || phase === 'clash') && !frame ? plan.outcomes.get(id) : null
          const targeted = nextSpell?.target === id && casting === null
          const attackNo = declared
            ? column + 1
            : chosen
              ? you.units.filter((u) => swing.includes(u.id)).indexOf(unit) + 1
              : 0
          const blockNo = blockingNow ? column + 1 : 0
          const targetable = targetList.includes(id)
          const active =
            !frame &&
            casting === null &&
            ((attacking && own && canAttack(unit)) || (blocking && plan.choices.has(id)))
          const status = unit.frozen
            ? 'Frozen'
            : unit.tapped && !declared
              ? 'Exhausted'
              : unit.sick
                ? 'Summoning sickness'
                : 'Ready'
          const keyword = card.keyword === 'Shield' ? null : card.keyword
          const Ability = keyword ? abilityIcon[keyword] : null
          const traits = [keyword ? keywordName(keyword) : '', unit.ward ? 'Shield' : null, status]
            .filter(Boolean)
            .join(', ')
          const action = targetable
            ? 'Target'
            : !active
              ? 'Inspect'
              : attacking
                ? chosen
                  ? 'Withdraw'
                  : 'Attack with'
                : id === link
                  ? 'Cancel pairing for'
                  : link
                    ? 'Pair with'
                    : plan.pairedWith(id)
                      ? 'Unblock'
                      : 'Assign'
          const lunging = effects.some(
            (e) => e.source === id && (e.type === 'attack' || e.type === 'block'),
          )
          const engaged = effects.some(
            (e) => (e.target === id || e.source === id) && ['block', 'damage', 'shield'].includes(e.type),
          )
          const effect = effects.findLast(
            (e) => e.target === id && ['damage', 'shield', 'grow', 'freeze', 'death'].includes(e.type),
          )
          const role = attackNo ? 'Attack ' + attackNo : blockNo ? 'Block ' + blockNo : ''
          // Quick playback groups the world rule and every artifact trigger.
          const growth =
            effect?.type === 'grow'
              ? effects.reduce(
                  (n, e) => (e.target === id && e.type === 'grow' ? n + (e.amount ?? 0) : n),
                  0,
                )
              : 0
          const change =
            effect?.type === 'shield'
              ? 'Shield!'
              : effect?.type === 'damage'
                ? '−' + effect.amount
                : effect?.type === 'grow'
                  ? '+' + growth + '/+' + growth
                  : effect?.type === 'freeze'
                    ? 'Frozen'
                    : ''
          return (
            <button
              key={id}
              data-drop-target={id}
              disabled={busy}
              onClick={() => chooseUnit(unit, own)}
              onContextMenu={(e) => {
                e.preventDefault()
                look(id)
              }}
              aria-label={[
                action + ' ' + card.name,
                unit.attack + ' power',
                unit.health + ' health',
                traits,
                role,
                targeted && 'Target of ' + nextSpell.card.name,
                forecast,
              ]
                .filter(Boolean)
                .join(', ')}
              aria-pressed={reply ? undefined : chosen || id === link || !!plan.pairedWith(id)}
              className={[
                'wm-unit',
                lunging ? 'lunging' : '',
                engaged ? 'engaged' : '',
                active ? 'ready' : '',
                attackNo ? 'striking' : '',
                blockNo ? 'paired' : '',
                targeted ? 'wm-marked' : '',
                id === link || targetable ? 'wm-target' : '',
                unit.ward ? 'warded' : '',
                unit.frozen ? 'iced' : '',
                unit.tapped && !declared ? 'spent' : '',
                (casting !== null && !targetable) || (link && !active) ? 'unavailable' : '',
                effect?.type === 'damage' ? 'wm-hit' : effect?.type === 'death' ? 'falling' : '',
              ].join(' ')}
              style={
                {
                  '--affinity': hues[card.school],
                  gridColumn: attackers.length ? column + 1 : undefined,
                } as CSSProperties
              }
            >
              <FieldArt unit={unit} />
              <span className="wm-emblem">
                <SchoolIcon school={card.school} size={14} />
              </span>
              <span className="wm-status">
                {unit.ward && <ShieldCheck size={14} aria-label="Shield" />}
                {unit.frozen > 0 ? (
                  <Snowflake size={13} />
                ) : unit.tapped && !declared ? (
                  <Moon size={13} />
                ) : unit.sick ? (
                  <Clock3 size={13} />
                ) : null}
                {!role && <span>{status === 'Summoning sickness' ? 'New' : status}</span>}
              </span>
              {Ability && keyword && (
                <span className="wm-tag">
                  <Ability size={13} />
                  <span>{keywordName(keyword)}</span>
                </span>
              )}
              {role && (
                <span className="wm-order">
                  {attackNo ? <Sword size={13} /> : <Shield size={13} />}
                  <span>{attackNo ? 'Attack' : 'Block'}</span> {attackNo || blockNo}
                </span>
              )}
              <span className="wm-title">{card.name}</span>
              {forecast && (
                <span className={'wm-outcome ' + (forecast === 'Shield breaks' ? 'breaking' : '')}>
                  {forecast === 'Shield breaks' && <ShieldCheck size={12} />}
                  {forecast}
                </span>
              )}
              <span className="wm-stats">
                <b>{unit.attack}</b>
                <i />
                <b className={unit.health < unit.maxHealth ? 'hurt' : ''}>{unit.health}</b>
              </span>
              {change && (
                <span key={effect!.seq} className={'wm-splash ' + effect!.type}>
                  {change}
                </span>
              )}
            </button>
          )
        })}
      </div>
    )
  }
  const prompt =
    casting !== null
      ? hand[casting.index]?.name
      : reply
        ? myTurn
          ? 'Before damage'
          : 'Waiting for ' + foe.name
        : !myTurn
          ? phase === 'block'
            ? 'Waiting for blocks'
            : foe.name + '’s turn'
          : blocking
            ? link
              ? 'Pair creatures'
              : lethal
                ? 'Lethal damage'
                : 'Defend'
            : postcombat
              ? 'Second main phase'
              : 'Your turn'
  const promptDetail =
    casting !== null
      ? targetList.includes(foe.id)
        ? 'Choose enemy life or a gold target'
        : 'Choose a gold target'
      : reply
        ? myTurn
          ? 'Blocks locked · Reaction or pass'
          : 'Blocks locked · Before damage'
        : !myTurn
          ? postcombat
            ? 'Second main phase'
            : b.log.at(-1)
          : blocking
            ? link
              ? attackers.includes(link)
                ? 'Choose a glowing blocker'
                : 'Choose a glowing attacker'
              : !attackers.length
                ? 'All attacks stopped'
                : assigned.length
                  ? damage + ' through' + (healing ? ' · +' + healing + ' life' : '')
                  : plan.choices.size
                    ? 'Pair attacker and blocker'
                    : playable
                      ? 'Cast a defensive spell'
                      : 'No legal blocks'
            : attacking && swing.length
              ? swing.length + ' attacking · ' + power + ' power'
              : modern && !you.landPlayed && hand.some((c) => cardType(c) === 'Land')
                ? 'Play a land for mana'
                : ready.length
                  ? 'Select attackers'
                  : playable
                    ? postcombat
                      ? 'Cast or end turn'
                      : 'Drag or select a glowing card'
                    : 'Pass to your opponent'

  return (
    <section ref={drag.root} className="battle wm-board" data-pace={pace} aria-label="Duel">
      <Crest
        own={false}
        side={foe}
        effects={effects}
        modern={modern}
        targetable={targetList.includes(foe.id)}
        choose={() => casting && send({ ...casting, target: foe.id })}
        open={() => setPanel('other')}
      />
      <div className="wm-field" data-drop-zone="">
        {renderRow(foe, false)}
        {renderRow(you, true)}
      </div>
      <Crest
        own
        side={you}
        effects={effects}
        modern={modern}
        targetable={false}
        choose={() => {}}
        open={() => setPanel('own')}
      />
      <nav className="wm-tools" aria-label="Battle tools">
        <button
          onClick={() => setPanel('hand')}
          aria-label={'View all ' + hand.length + ' cards in your hand, ' + playable + ' playable'}
        >
          <GalleryHorizontalEnd size={18} />
          Hand {playable > 0 && !frame && <b>{playable} ready</b>}
        </button>
        <a
          href={'/how-to-play?table=' + v.code + '#observatory'}
          target="_blank"
          rel="noopener"
          aria-label="Duel guide"
        >
          <BookOpen size={18} />
          Guide
        </a>
        <button onClick={() => setPanel('journal')} aria-label="Battle log and concede">
          <ScrollText size={18} />
          Log
        </button>
        <button onClick={showBracket} aria-label="Tournament bracket">
          <Trophy size={18} />
          Bracket
        </button>
        <label className="wm-pace">
          <Gauge size={16} />
          <span>Replay</span>
          <ManaburnSelect
            value={pace}
            disabled={reduced}
            aria-label="Replay speed"
            aria-keyshortcuts="P"
            placement="top-end"
            triggerClassName="pace-trigger"
            onValueChange={(v) => changePace(v as Pace)}
          >
            <option value="normal">Normal</option>
            <option value="quick">Quick</option>
            <option value="instant">Direct</option>
            <option value="detailed">Detailed</option>
          </ManaburnSelect>
        </label>
      </nav>
      <aside className={'wm-commands ' + (myTurn ? 'priority' : '')} aria-live="polite">
        {frame ? (
          <>
            <div key={frame.event.seq} className={'wm-cue ' + frame.event.type}>
              {frame.event.card && (
                <span
                  className="wm-reveal"
                  style={{ '--tone': hues[frame.event.card.school] } as CSSProperties}
                >
                  <Art card={frame.event.card} />
                </span>
              )}
              <div>
                <b>{frame.title}</b>
                <small>{frame.line}</small>
              </div>
            </div>
            <button className="btn wm-skip" onClick={skip}>
              <SkipForward size={15} />
              Skip
            </button>
          </>
        ) : (
          <>
            {nextSpell && casting === null ? (
              <PendingSpells battle={b} inspect={inspect} />
            ) : (
              <div
                className={'wm-caption ' + (lethal && !link && casting === null ? 'danger' : '')}
                key={b.turn + phase + postcombat}
              >
                <span className="wm-turn" aria-label={'Turn ' + b.turn}>
                  Turn {b.turn}
                </span>
                <span>
                  <b>{prompt}</b>
                  <small>
                    {last?.type === 'fizzle' && !reply && !link && !swing.length && casting === null
                      ? stoppedSpell(last)
                      : promptDetail}
                  </small>
                </span>
              </div>
            )}
            {myTurn && (
              <div className="wm-choices">
                {casting !== null || link ? (
                  <button className="btn" onClick={cancel}>
                    <X size={16} />
                    Cancel
                  </button>
                ) : (
                  <>
                    {attacking && !!ready.length && (
                      <button
                        className="btn"
                        aria-label={
                          swing.length === ready.length ? 'Clear attackers' : 'Select all attackers'
                        }
                        disabled={busy}
                        onClick={() => setSwing(swing.length === ready.length ? [] : ready)}
                      >
                        {swing.length === ready.length ? 'Clear' : 'All'}
                      </button>
                    )}
                    {blocking && assigned.length > 0 && (
                      <button className="icon" disabled={busy} aria-label="Clear blocks" onClick={reset}>
                        <Undo2 size={18} />
                      </button>
                    )}
                    <button
                      className="btn primary"
                      disabled={busy}
                      onClick={answer}
                      title={
                        reply
                          ? 'Pass without casting a reaction'
                          : blocking
                            ? b.stack
                              ? 'Confirm blocks'
                              : 'Resolve combat'
                            : postcombat
                              ? 'End your turn'
                              : swing.length
                                ? 'Declare attackers'
                                : 'End your turn without attacking'
                      }
                    >
                      {blocking ? (
                        <Shield size={17} />
                      ) : attacking && swing.length ? (
                        <Swords size={17} />
                      ) : null}
                      {reply
                        ? 'Pass'
                        : blocking
                          ? assigned.length
                            ? 'Block'
                            : damage
                              ? 'Take ' + damage
                              : 'Continue'
                          : attacking && swing.length
                            ? 'Attack'
                            : 'End turn'}
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </aside>
      <div className="wm-hand" role="group" aria-label="Your hand">
        <div className="wm-cards">
          {!hand.length && <span className="wm-empty">Your hand is empty.</span>}
          {cards.map(({ card, i }, position) => {
            const offset = position - (hand.length - 1) / 2
            const live = legal[i]
            const land = modern && cardType(card) === 'Land'
            const preview = previews[i]
            const choices = live ? targets(b, i) : []
            const counter = nextSpell && choices.includes(UNDERTOW)
            const badge = counter ? 'Counter' : land ? 'Play land' : preview?.bonus
            const hint = frame
              ? undefined
              : !live
                ? unavailable(b, i)
                : counter
                  ? 'Undertow can counter ' + nextSpell.card.name + '.'
                  : (preview?.hint ?? undertowLimit(b, card))
            return (
              <button
                key={i + '-' + card.id}
                {...drag.bind({
                  key: String(i),
                  card,
                  targets: choices,
                  blocked: frame ? 'Wait for your decision or skip replay' : live ? undefined : hint,
                  hint: land
                    ? 'Release to play a ' + color(card.school) + ' land'
                    : 'Release to cast · ' + (modern ? costLabel(card, castCost(b, i)) : '{' + castCost(b, i) + '}'),
                })}
                data-hint={hint}
                className={'wm-inhand ' + (live ? 'live' : '')}
                aria-label={
                  'Inspect ' +
                  card.name +
                  ' · ' +
                  (modern
                    ? cardType(card) === 'Land'
                      ? colorName(card.school) + ' land'
                      : cardType(card) + ' · ' + costLabel(card, castCost(b, i))
                    : '{' + castCost(b, i) + '}') +
                  (live ? ' · playable' : '') +
                  (hint ? ' · ' + hint : '')
                }
                style={
                  {
                    '--tilt': Math.max(-7, Math.min(7, offset * 2)) + 'deg',
                    '--lower': Math.min(16, offset * offset * 1.5) + 'px',
                  } as CSSProperties
                }
                disabled={pendingAction}
                onClick={() => {
                  if (frame) return drag.reject(String(i), 'Wait for your decision or skip replay')
                  if (!live && hint) drag.reject(String(i), hint)
                  setCasting(null)
                  setDetail(i)
                }}
              >
                {live && badge && <span className="wm-land-hint">{badge}</span>}
                <CardFace card={card} cost={castCost(b, i)} />
              </button>
            )
          })}
        </div>
      </div>
      {panel === 'hand' && (
        <Modal title="Your hand" close={end}>
          {!hand.length ? (
            <p className="muted">Your hand is empty.</p>
          ) : (
            <>
              <p>
                {playable} of {hand.length} playable now
              </p>
              <div className="wm-library">
                {cards.map(({ card, i }) => (
                  <div key={i} className={legal[i] ? 'live' : ''}>
                    <CardRow
                      card={modern ? card : { ...card, cost: castCost(b, i) }}
                      click={() => {
                        end()
                        setCasting(null)
                        setDetail(i)
                      }}
                    />
                  </div>
                ))}
              </div>
            </>
          )}
        </Modal>
      )}
      {creature && <Detail unit={creature} card={creature.card} close={() => look(null)} />}
      {focused && detail !== null && (
        <Detail card={focused} close={end}>
          {!modern && focused.cost !== castCost(b, detail) && <p>Concord reduces the cost by 1 mana.</p>}
          {previews[detail] && <p className="gold">{previews[detail].hint}</p>}
          {canCast(b, detail) ? (
            <>
              {tideLimit && <p className="muted">{tideLimit}</p>}
              <ManaChoice
                key={detail + '-' + focused.id}
                battle={b}
                index={detail}
                disabled={busy}
                onCast={(lands, target) => cast(detail, lands, target)}
              />
            </>
          ) : (
            <p className="wm-play-reason" role="status">
              <CircleAlert size={18} aria-hidden="true" />
              {unavailable(b, detail)}
            </p>
          )}
        </Detail>
      )}
      {(panel === 'own' || panel === 'other') && (
        <Modal title={panel === 'own' ? 'Your field' : foe.name + '’s field'} close={end}>
          {(() => {
            const s = panel === 'own' ? you : foe
            return (
              <>
                <p>
                  {s.life} life · {s.deckSize} in deck · {s.handSize} in hand · {s.mana} mana
                </p>
                {!!s.fatigue && <p>Next draw costs {s.fatigue + 1} life.</p>}
                <h3>Creatures</h3>
                {!s.units.length && <p className="muted">No creatures in play.</p>}
                {s.units.map((u) => (
                  <CardRow
                    key={u.id}
                    card={{ ...u.card, power: u.attack, health: u.health }}
                    click={() => look(u.id)}
                  />
                ))}
                {!!s.permanents?.length && (
                  <>
                    <h3>Artifacts &amp; enchantments</h3>
                    {s.permanents.map((card, i) => (
                      <CardRow key={i} card={card} click={() => inspect(card)} />
                    ))}
                  </>
                )}
                {modern && (
                  <>
                    <h3>Lands</h3>
                    {!s.lands?.length && <p className="muted">No lands in play.</p>}
                    {s.lands?.map((c, i) => (
                      <button key={i} className="wm-land-row" onClick={() => inspect(c)}>
                        <SchoolIcon school={c.school} />
                        {c.name}
                        <b>{s.spent.includes(i) ? 'Exhausted' : 'Ready'}</b>
                      </button>
                    ))}
                  </>
                )}
                <h3>Discard pile</h3>
                {!s.grave.length && <p className="muted">The discard pile is empty.</p>}
                {s.grave
                  .slice()
                  .reverse()
                  .map((card, i) => (
                    <CardRow key={i} card={card} click={() => inspect(card)} />
                  ))}
              </>
            )
          })()}
        </Modal>
      )}
      {panel === 'journal' && (
        <Modal title="Battle log" close={end}>
          <Rule world={v.world!} />
          {b.mechanic && (
            <p>
              <b>{b.mechanic.name} this turn</b>
              <br />
              You {you.mechanicUsed ? 'triggered it' : 'haven’t triggered it'} · {foe.name}{' '}
              {foe.mechanicUsed ? 'triggered it' : 'hasn’t triggered it'}. Each creature with this ability
              adds its own bonus while on the battlefield.
            </p>
          )}
          <div className="wm-journal">
            {battleHistory(v.battle!)
              .slice()
              .reverse()
              .map((event, i) => (
                <p key={i}>{event}</p>
              ))}
          </div>
          <button className="btn wm-cast" onClick={() => setPanel('concede')}>
            <Flag size={16} />
            Concede duel
          </button>
        </Modal>
      )}
      {panel === 'concede' && (
        <Modal title="Concede this duel?" close={end}>
          <p>{foe.name} will win this match. The world stays in your archive.</p>
          <div className="row center">
            <button className="btn" onClick={() => send({ type: 'concede' })} disabled={busy}>
              Concede
            </button>
            <button className="btn primary" onClick={end}>
              Keep playing
            </button>
          </div>
        </Modal>
      )}
      {drag.layer}
    </section>
  )
}
