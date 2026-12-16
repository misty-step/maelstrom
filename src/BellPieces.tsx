import { color } from './colors'
import { bankHelp } from './bell/words'
import type { World } from './world'
import { memo, type CSSProperties } from 'react'
import {
  Bolt,
  Check,
  ChevronsUp,
  CirclePlus,
  Crown,
  Eye,
  Feather,
  Flame,
  Gem,
  Heart,
  HeartPulse,
  Hourglass,
  Layers,
  Link,
  Lock,
  Moon,
  Mountain,
  Orbit,
  Plus,
  RotateCw,
  Shield,
  ShieldCheck,
  ShieldOff,
  Skull,
  Snowflake,
  Sparkles,
  SquareStack,
  Sunrise,
  Sunset,
  Swords,
  Target,
  Timer,
  VenetianMask,
  WandSparkles,
  Wind,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { Art, hues, SchoolIcon, useCardPreview } from './ui'
import { cardType } from './edition'
import type { BellView, Face, Board, Phase, Spend } from './bell/model'
import type { Card, School } from './world'

export const schoolStyle = (c: Card) => ({ '--school': hues[c.school] }) as CSSProperties
export const land = (f: Face) => cardType(f.card) === 'Land'
const prism = (f: Face) => f.card.bell === 62 && !f.card.script
export const source = (f: Face) => land(f) || prism(f)
export const available = (b: Board) => b.field.filter((f) => source(f) && !f.tapped)
const traits: Record<string, LucideIcon> = {
  Flying: Feather,
  Haste: Zap,
  Trample: ChevronsUp,
  Reach: Target,
  Menace: VenetianMask,
  Venom: Skull,
  Lifesteal: HeartPulse,
  Vigilance: Eye,
  Ambush: Moon,
  Shield: ShieldCheck,
  Guard: Shield,
  'Double strike': Swords,
  'First strike': Wind,
}

export const Marks = memo(function Marks({ f, status }: { f: Face; status: string }) {
  const preview = useCardPreview(f.card, { status, keywords: f.traits })
  const badges: [LucideIcon, string, string?][] = []
  if (f.tapped) badges.push([RotateCw, 'Exhausted', 'spent'])
  if (f.freeze) badges.push([Snowflake, 'Skips its next refresh', 'cold'])
  if (f.sick && f.card.kind === 'creature') badges.push([Timer, 'Summoning sickness', 'cold'])
  if (f.noBlock) badges.push([ShieldOff, 'Cannot block', 'hot'])
  if (f.holding) badges.push([Link, 'Holding a banished card'])
  if (f.used.includes('activate')) badges.push([Check, 'Activated this turn'])
  if (f.card.script?.rules.some((r) => r.family !== undefined && f.used.includes(r.when)))
    badges.push([Sparkles, 'Ability triggered this turn', 'boon'])
  if (f.card.bell === 126) badges.push([Hourglass, 'Bottled until your next first main phase'])
  if (prism(f)) badges.push([Gem, 'One mana of any color'])
  if (f.shield > 0) badges.push([ShieldCheck, 'Prevent the next ' + f.shield + ' damage', 'cold'])
  for (const t of f.traits) badges.push([traits[t] ?? Sparkles, t, f.temporary.includes(t) ? 'boon' : ''])
  return (
    <span ref={preview} className="piece-marks">
      {badges.map(([Icon, title, tone]) => (
        <span key={title} className={tone} aria-label={title}>
          <Icon size={13} />
          {Icon === ShieldCheck && title !== 'Shield' && f.shield}
        </span>
      ))}
    </span>
  )
})

export function Forecast({ d, id }: { d: BellView; id: string }) {
  const n = d.incoming?.[id]
  return n ? (
    <span
      className="hit-count"
      aria-label={n + ' incoming damage'}
      title={n + ' incoming damage before responses'}
    >
      <Flame size={13} />−{n}
    </span>
  ) : null
}

export function Paid({ plan, me }: { plan: Spend; me: Board }) {
  return (
    <i className="paid-pips" aria-label="Payment">
      {Array.from({ length: plan.hours }, (_, i) => (
        <Hourglass key={i} size={15} />
      ))}
      {plan.taps.map((id) => {
        const f = me.field.find((u) => u.id === id)
        return !f ? null : prism(f) ? (
          <Gem key={id} size={15} />
        ) : (
          <SchoolIcon key={id} school={f.card.school} size={16} />
        )
      })}
    </i>
  )
}

// Explain the shortfall in the printed price. Legality and the actual payment
// choices come from the resolver, including any non-mana costs.
export function shortfall(f: Face, b: Board) {
  const pool = available(b)
  const missing: School[] = []
  for (const s of f.card.symbols ?? []) {
    let i = pool.findIndex((u) => land(u) && u.card.school === s)
    if (i === -1) i = pool.findIndex(prism)
    if (i < 0) missing.push(s)
    else pool.splice(i, 1)
  }
  return { missing, generic: Math.max(0, f.cost - (f.card.symbols?.length ?? 0) - b.mana - pool.length) }
}

export function handStatus(f: Face, b: Board, ready: boolean) {
  if (ready) return { hint: 'Playable now', mark: land(f) ? <Mountain /> : <WandSparkles /> }
  if (land(f))
    return {
      hint: b.land ? 'Already played a land' : 'Wait for your main phase',
      mark: b.land ? <Lock /> : <Timer />,
    }
  const { missing, generic } = shortfall(f, b)
  if (!missing.length && !generic)
    return { hint: 'Enough mana · waiting for timing, a target or another cost', mark: <Timer /> }
  const needs = [...new Set(missing)].map(
    (s) => missing.filter((k) => k === s).length + ' ' + color(s) + ' mana',
  )
  if (generic) needs.push(generic + ' more mana of any kind')
  return {
    hint: 'Need ' + needs.join(' and '),
    mark: (
      <>
        <Plus size={12} />
        {generic || ''}
        {missing.map((s, i) => (
          <SchoolIcon key={i} school={s} size={13} />
        ))}
      </>
    ),
  }
}

function Counter({
  Icon,
  count,
  label,
  id,
}: {
  Icon: LucideIcon
  count: number
  label: string
  id: string
}) {
  return (
    <span data-piece={id} title={count + ' ' + label} aria-label={count + ' ' + label}>
      <Icon size={15} />
      {count}
    </span>
  )
}

function sourceStatus(f: Face) {
  return (
    (f.tapped ? 'Exhausted' : 'Ready') +
    (prism(f) ? ' · 1 mana of any color' : ' · 1 ' + color(f.card.school) + ' mana')
  )
}

const SourceArt = memo(function SourceArt({ f }: { f: Face }) {
  const preview = useCardPreview(f.card, { status: sourceStatus(f) })
  return prism(f) ? (
    <span ref={preview}>
      <Gem size={20} />
    </span>
  ) : (
    <span ref={preview} className="terrain-art">
      <Art card={f.card} />
    </span>
  )
})

export function Seat({
  d,
  b,
  paying,
  targets,
  details,
  zone,
  guide,
}: {
  d: BellView
  b: Board
  paying?: Spend
  targets: string[]
  details: (f: Face) => void
  zone: () => void
  guide: () => void
}) {
  const own = b.id === d.me.id
  const lands = b.field.filter(land)
  const sources = b.field.filter(source)
  const ready = available(b)
  const mana = ready.length + b.mana
  const landOpen = own && d.legal.some((m) => m.kind === 'play')
  const canLand = d.active === b.id && !b.land
  const title =
    mana +
    ' mana available · ' +
    ready.length +
    (ready.length === 1 ? ' ready source' : ' ready sources') +
    (b.mana ? ' + ' + b.mana + ' temporary colorless mana' : '')
  return (
    <section
      className={
        'bell-seat ' +
        (own ? 'friendly ' : 'rival ') +
        (d.priority === b.id ? 'lit ' : '') +
        (targets.includes(b.id) ? 'targeted' : '')
      }
      aria-label={own ? 'You' : b.name}
    >
      <div
        className={'life' + (d.stack.at(-1)?.targets.includes(b.id) ? ' pending-target' : '')}
        data-piece={b.id}
      >
        <Heart size={26} strokeWidth={1.4} />
        {b.life}
        <Forecast d={d} id={b.id} />
      </div>
      <div className="player-sign">
        <strong>{own ? 'You' : b.name}</strong>
        <div>
          <Counter id={'grip-' + b.id} Icon={SquareStack} count={b.hand} label="in hand" />
          <Counter id={'deck-' + b.id} Icon={Layers} count={b.library} label="left in deck" />
        </div>
      </div>
      <div className={'bank ' + (paying?.hours ? 'using ' : '')}>
        <button
          title={title + ' · How mana works'}
          className="bank-amount"
          data-piece={'bank-' + b.id}
          onClick={guide}
          aria-label={title + ' · How mana works'}
        >
          <span>
            <Gem size={17} />
            {mana}
            <i>/{sources.length + b.mana}</i>
          </span>
          <small>Mana</small>
        </button>
        <div className="land-row" aria-label={lands.filter((f) => !f.tapped).length + ' available lands'}>
          {lands.map((f) => (
            <button
              key={f.id}
              data-piece={f.id}
              data-school={f.card.school}
              className={
                'terrain ' +
                (f.tapped ? 'spent ' : '') +
                (paying?.taps.includes(f.id) ? 'using ' : '') +
                (targets.includes(f.id) ? 'targeted' : '')
              }
              style={schoolStyle(f.card)}
              onClick={() => details(f)}
              aria-label={f.card.name + ' · ' + sourceStatus(f)}
            >
              <SourceArt f={f} />
              <i>
                <SchoolIcon school={f.card.school} size={17} />
              </i>
              {f.tapped && <RotateCw className="turned" size={12} />}
            </button>
          ))}
          {sources
            .filter((f) => !land(f))
            .map((f) => (
              <button
                key={f.id}
                className={
                  'prism ' + (f.tapped ? 'spent ' : '') + (paying?.taps.includes(f.id) ? 'using' : '')
                }
                aria-label={f.card.name + ' · ' + sourceStatus(f)}
                onClick={() => details(f)}
              >
                <SourceArt f={f} />
              </button>
            ))}
          {b.mana > 0 && (
            <span
              data-piece={'hours-' + b.id}
              className="time-mana"
              title={b.mana + ' colorless mana · expires at the end of this phase'}
            >
              <Hourglass size={17} />
              {b.mana}
            </span>
          )}
          {b.reduction > 0 && (
            <span
              className="time-mana"
              title={
                'The next spell this turn costs ' +
                b.reduction +
                ' less mana. Only the numbered part can be reduced.'
              }
            >
              <Bolt size={15} />−{b.reduction}
            </span>
          )}
          {(own || !lands.length) && (
            <button
              className={'terrain-slot ' + (landOpen ? 'open' : '')}
              title={
                landOpen
                  ? 'Play a land from your hand'
                  : b.land
                    ? 'Land played this turn'
                    : canLand
                      ? 'One land per turn in either main phase'
                      : 'Land plays open on your turn'
              }
              onClick={guide}
            >
              <Mountain size={17} />
              {landOpen ? <CirclePlus size={14} /> : b.land ? <Check size={14} /> : <Lock size={12} />}
            </button>
          )}
        </div>
      </div>
      <button className="grave" onClick={zone} title="Discard pile and void">
        <Counter id={'grave-' + b.id} Icon={Skull} count={b.grave.length} label="in discard pile" />
        <Counter id={'exile-' + b.id} Icon={Orbit} count={b.exile.length} label="in the Void" />
      </button>
    </section>
  )
}

const steps: [LucideIcon, Phase[]][] = [
  [Sunrise, ['Upkeep', 'Draw']],
  [Mountain, ['First main']],
  [Swords, ['Start of combat', 'Attackers', 'After attacks']],
  [Shield, ['Blockers', 'After blocks']],
  [Flame, ['First strike', 'Damage']],
  [WandSparkles, ['Second main']],
  [Sunset, ['End step', 'Cleanup']],
]
export function TurnDial({ d }: { d: BellView }) {
  const active = steps.findIndex(([, phases]) => phases.includes(d.phase))
  const mine = d.active === d.me.id
  return (
    <div className="bell-divider" data-piece="center">
      <span className="whose">
        <Crown size={14} />
        {mine ? 'Your turn' : d.foe.name + '’s turn'} · {d.turn}
      </span>
      <div className="steps">
        {steps.map(([Icon, phases], i) => (
          <span
            key={i}
            title={phases.join(' · ')}
            className={i === active ? 'now' : i < active ? 'past' : ''}
            aria-current={i === active ? 'step' : undefined}
          >
            <Icon size={15} />
          </span>
        ))}
      </div>
      <strong>{d.phase}</strong>
      <span className="spell-count" title="Spells cast this turn">
        <Sparkles size={14} />
        {mine ? d.me.spells : d.foe.spells}
      </span>
    </div>
  )
}

export function ManaGuide({ me, world }: { me: Board; world?: World }) {
  const bank = bankHelp(world)
  const example = me.field.find(land)
  const s = example?.card.school ?? 'Ember'
  return (
    <section className="mana-guide">
      <p>
        <Mountain /> Play one land from your hand in either main phase while the stack is empty. It can
        pay for a spell immediately.
      </p>
      <p>
        <Gem /> The meter shows available mana over total sources. Each upright land gives one mana. A
        spent land normally readies on your next turn.
      </p>
      <p>
        <SchoolIcon school={s} /> A {color(s)} symbol needs <b>one {color(s)} mana</b>. With a 2 beside
        it, pay three mana in all. The extra two can be any color or colorless. A discount reduces only
        the number.
      </p>
      {bank && (
        <p>
          <Hourglass /> {bank}
        </p>
      )}
      <div className="legend">
        {[
          [Timer, 'New creature or waiting'],
          [RotateCw, 'Exhausted'],
          [Snowflake, 'Skips refresh'],
          [ShieldOff, 'Cannot block'],
          [ShieldCheck, 'Protected'],
          [Link, 'Holds a card'],
          [Plus, 'Missing mana'],
          [Flame, 'Incoming damage'],
        ].map(([icon, label]) => {
          const Icon = icon as LucideIcon
          return (
            <span key={String(label)}>
              <Icon />
              {String(label)}
            </span>
          )
        })}
      </div>
    </section>
  )
}
