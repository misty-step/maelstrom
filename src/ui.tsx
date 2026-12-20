import { colorName } from './colors'
import { reminders } from './reminders'
import { castOf, lawExampleCard, lawExample } from './bell/words'
import { abilityText } from './bell/script'
import { familyText, type Family } from './families'
import { previewFor } from './preview'
import { foilTier } from './foil'
import { printed, cardRules, cardRuleSegments, costLabel, type RuleSegment } from './rules'
export { keywordName, keywordText, costLabel, cardRules, cardRuleSegments } from './rules'
import type { Unit } from './duel'
import { legendary, cardType, pips } from './edition'
import { flavor } from './flavor'

import {
  memo,
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from 'react'
import { createPortal } from 'react-dom'
import {
  Crown,
  Triangle,
  Orbit,
  Hexagon,
  Diamond,
  Asterisk,
  X,
  Sparkles,
  Gem,
  ChevronRight,
  Swords,
  Shield,
  ScrollText,
} from 'lucide-react'
import { SCHOOLS, type Card, type School, type World } from './world'
import { featuredSeed } from './featured'
import { printId } from './prints'
import { draftHint } from './mechanic'
import { chime } from './audio'
export const sigils = { Ember: Triangle, Tide: Orbit, Bloom: Hexagon, Dusk: Diamond, Dawn: Asterisk }
export const hues = {
  Ember: '#ff857d',
  Tide: '#7ecdfb',
  Bloom: '#8bd996',
  Dusk: '#c8bfdd',
  Dawn: '#fff8e5',
}
// Text and icons sit on paper or on slate. Effects and illustrations keep the full luminous palette.
const paperHues = {
  Ember: '#a03123',
  Tide: '#12528a',
  Bloom: '#22613a',
  Dusk: '#493666',
  Dawn: '#6a5021',
}
export const inkFor = (school: School) => 'light-dark(' + paperHues[school] + ',' + hues[school] + ')'
export function SchoolIcon({
  school,
  size = 18,
  bright = false,
}: {
  school: School
  size?: number
  bright?: boolean
}) {
  const Icon = sigils[school]
  return (
    <Icon
      size={size}
      color={bright ? hues[school] : inkFor(school)}
      fill={school === 'Dusk' ? '#12101e' : 'none'}
      strokeWidth={1.8}
      aria-label={colorName(school)}
    />
  )
}
export function Sigil({ size = 40 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      className="sigil"
    >
      {Array.from({ length: 11 }, (_, i) => (
        <path
          key={i}
          transform={'rotate(' + (i * 360) / 11 + ' 50 50)'}
          fill="currentColor"
          d="M49 4 C77 6 94 37 75 60 Q90 21 49 4Z"
        />
      ))}
    </svg>
  )
}
export function Ornament() {
  return (
    <div className="ornament" aria-hidden>
      <i />
      <Sigil size={32} />
      <i />
    </div>
  )
}
export function coverArt(seed: number) {
  if (seed === 130013) return '/art/bell/night.webp'
  if (seed === featuredSeed) return '/art/observatory.webp'
  const school = SCHOOLS[(seed >>> 6) % SCHOOLS.length].toLowerCase()
  return '/art/' + school + ((seed >>> 14) % 4) + '-23.webp'
}
export function artPath(card: Card) {
  if (card.sheet) return '/api/paintings/' + card.sheet.id
  return '/art/' + printId(card) + '.webp'
}
export function thumbnail(card: Card) {
  const full = artPath(card)
  if (full.startsWith('/art/covers/')) return full.replace('.webp', '-thumb.webp')
  return import.meta.env?.PROD ? full.replace('/art/', '/art/mini/') : full
}

export const Art = memo(function Art({ card, full = false }: { card: Card; full?: boolean }) {
  if (card.sheet) {
    const { tile } = card.sheet
    // Show the inner square of one of 24 panels. A small inset hides gutters.
    const x = tile % 6,
      y = Math.floor(tile / 6)
    return (
      <span className="art atlas">
        <span
          style={{
            backgroundImage: 'url(' + artPath(card) + ')',
            backgroundPosition: x * 20 + '% ' + (y * 100) / 3 + '%',
          }}
        />
      </span>
    )
  }
  return (
    <span
      className="art"
      style={
        full
          ? {
              backgroundImage: 'url(' + thumbnail(card) + ')',
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }
          : undefined
      }
    >
      <img
        alt=""
        width={full ? 440 : 224}
        height={full ? 440 : 224}
        decoding="async"
        loading={full ? 'eager' : 'lazy'}
        src={full ? artPath(card) : thumbnail(card)}
        draggable={false}
      />
    </span>
  )
})
function typeLabel(c: Card, modern: boolean) {
  if (c.bell && c.kind === 'creature' && c.subtype)
    return c.subtype.startsWith('Legendary') ? c.subtype : 'Creature · ' + c.subtype
  return modern ? (legendary(c) ? 'Legendary ' : '') + cardType(c) : c.kind
}

export function ManaCost({
  card,
  cost,
  modern = true,
  compact = false,
}: {
  card: Card
  cost?: number
  modern?: boolean
  compact?: boolean
}) {
  const effectiveCost = cost ?? card.cost
  const isLand = modern && cardType(card) === 'Land'
  const isToken = Boolean(card.bell && card.bell > 125)
  const accessible = modern ? costLabel(card, effectiveCost) : effectiveCost + ' mana'
  if (isToken) {
    return (
      <span className={'mana-cost-inline token-tag' + (compact ? ' compact' : '')} aria-label="Token">
        Token
      </span>
    )
  }
  if (isLand) {
    return (
      <span
        className={'mana-cost-inline' + (compact ? ' compact' : '')}
        role="img"
        aria-label={accessible}
      >
        <span
          className="mana-pip school"
          style={{ '--school': hues[card.school] } as CSSProperties}
          aria-hidden="true"
        >
          <SchoolIcon school={card.school} size={compact ? 11 : 14} bright />
        </span>
        <span className="mana-land-label" aria-hidden="true">
          Land
        </span>
      </span>
    )
  }
  const required = modern ? (card.symbols ?? Array.from({ length: pips(card) }, () => card.school)) : []
  const generic = Math.max(0, effectiveCost - required.length)
  const discounted = cost != null && cost !== card.cost
  return (
    <span
      className={
        'mana-cost-inline' + (compact ? ' compact' : '') + (discounted ? ' discount' : '')
      }
      role="img"
      aria-label={accessible}
    >
      {(generic > 0 || required.length === 0) && (
        <span className="mana-pip generic" aria-hidden="true">
          {generic}
        </span>
      )}
      {required.map((s, i) => (
        <span
          key={i}
          className="mana-pip school"
          style={{ '--school': hues[s] } as CSSProperties}
          aria-hidden="true"
        >
          <SchoolIcon school={s} size={compact ? 11 : 14} bright />
        </span>
      ))}
    </span>
  )
}

export function CardRules({
  segments,
  surface = 'notes',
}: {
  segments: RuleSegment[]
  surface?: 'face' | 'notes'
}) {
  const mechClass = surface === 'face' ? 'law-name' : 'rule-mechanic'
  return (
    <span className={'card-rules ' + surface}>
      {segments.map((seg, idx) => {
        switch (seg.kind) {
          case 'keywords':
            return (
              <span key={idx} className="rule-line rule-keywords">
                {seg.keywords.map((kw, ki) => (
                  <b key={ki} className="rule-kw">
                    {kw}
                  </b>
                ))}
              </span>
            )
          case 'family':
            return (
              <span key={idx} className="rule-line rule-family">
                <b className={mechClass}>{seg.name}</b>
                {' — '}
                {seg.trigger ? (
                  <>
                    <span className="rule-trigger-clause">{seg.trigger}</span>, {seg.effect}
                  </>
                ) : (
                  seg.effect
                )}
              </span>
            )
          case 'triggered':
            return (
              <span key={idx} className="rule-line rule-triggered">
                <b className="rule-trigger">{seg.trigger}</b>, {seg.effect}
              </span>
            )
          case 'activated':
          case 'mana':
            return (
              <span key={idx} className="rule-line rule-activated">
                <b className="rule-cost">{seg.cost}</b>
                {' → '}
                {seg.effect}
              </span>
            )
          default:
            return (
              <span key={idx} className="rule-line rule-plain">
                {seg.body}
              </span>
            )
        }
      })}
    </span>
  )
}

type LiveInfo = { status?: string; keywords?: string[]; cost?: number }
function CardNotes({
  card,
  live = {},
}: {
  card: Card
  live?: LiveInfo
  compact?: boolean
}) {
  const { modern, world, responses = true } = useContext(CardContext)
  const type = modern ? cardType(card) : null
  const segments = cardRuleSegments(card, world, modern, responses)
  const terms = reminders(card, world, live.keywords)
  const cost = live.cost ?? card.cost
  const mechanics: { name: string; body: string }[] = [...terms]
  if (type === 'Reaction') {
    mechanics.push({
      name: 'Reaction',
      body: card.bell
        ? 'Cast whenever you have priority, including on your opponent’s turn.'
        : responses
          ? 'Cast in your main phase, in response to a spell, before you block or after blocks are locked.'
          : 'Cast during your main phase or before you block.',
    })
  } else if (type === 'Ritual') {
    mechanics.push({ name: 'Ritual', body: 'Cast during your main phase.' })
  } else if (type === 'Land') {
    mechanics.push({
      name: 'Land',
      body: 'Play one land per turn. Lands ready at the start of your turn.',
    })
  } else if ((!card.bell || card.bell <= 125) && (type === 'Artifact' || type === 'Enchantment')) {
    mechanics.push({
      name: type,
      body: 'Cast during your main phase. Stays on the battlefield.',
    })
  }
  if (card.effect === 'frost' && type !== 'Artifact' && type !== 'Enchantment') {
    mechanics.push({ name: 'Frozen', body: 'Frozen creatures cannot attack or block.' })
  }
  return (
    <span className="card-notes">
      <span className="inspect-head">
        <span className="inspect-head-main">
          <ManaCost card={card} cost={cost} modern={modern} />
          {card.kind === 'creature' && (
            <span className="inspect-stats" aria-label={card.power + ' power, ' + card.health + ' health'}>
              <Swords size={13} aria-hidden="true" />
              {card.power}
              <Shield size={13} aria-hidden="true" />
              {card.health}
            </span>
          )}
        </span>
        <span className="inspect-type">{typeLabel(card, modern)}</span>
      </span>
      {live.status && <span className="field-status">{live.status}</span>}
      {segments.length > 0 && (
        <span className="inspect-rules">
          <CardRules segments={segments} surface="notes" />
        </span>
      )}
      {(card.invocation || card.signature) && world && (
        <span className="law-reminder">
          <b>{world.ruleName}</b>
          {world.ruleText}
          {card.invocation && (
            <span>
              While you control this creature, choose one reward when {world.ruleName} triggers.
              {world.bellLaw?.event === 'raid' || world.bellLaw?.event === 'solo'
                ? ' It doesn’t have to attack.'
                : ''}
            </span>
          )}
        </span>
      )}
      {mechanics.length > 0 && (
        <span className="inspect-mechanics">
          <span className="inspect-section-label">Mechanics &amp; Keywords</span>
          {mechanics.map(({ name, body }) => (
            <span key={name} className="timing">
              <b>{name}</b> {body}
            </span>
          ))}
        </span>
      )}
      {flavor(card, world) && <em className="inspect-flavor">{flavor(card, world)}</em>}
    </span>
  )
}

export function CardInspection({
  card,
  live,
  compact = false,
}: {
  card: Card
  live?: LiveInfo
  compact?: boolean
}) {
  const { world } = useContext(CardContext)
  return (
    <span className="reading" style={{ '--accent': inkFor(card.school) } as CSSProperties}>
      <span className="reading-print">
        <CardFace card={card} full cost={live?.cost} />
      </span>
      <span className="reading-notes">
        {world && <PrintMark card={card} world={world} />}
        <CardNotes card={card} live={live} compact={compact} />
      </span>
    </span>
  )
}

// The single floating preview is mounted outside the button’s React subtree.
// Carry the correct edition and world through that portal, including in admin.
export function useCardPreview(card: Card, live?: LiveInfo) {
  const context = useContext(CardContext)
  return previewFor(() => (
    <CardContext.Provider value={context}>
      <CardInspection compact card={card} live={live} />
    </CardContext.Provider>
  ))
}
export function fieldStatus(unit: Unit) {
  const state = unit.frozen
    ? 'Frozen. Cannot attack or block.'
    : unit.tapped
      ? 'Exhausted. Cannot block until it readies.'
      : unit.sick
        ? 'Summoning sickness. Can block, but cannot attack yet.'
        : 'Ready.'
  const protection = unit.ward
    ? ' Shield prevents the next hit.'
    : unit.card.keyword === 'Shield'
      ? ' Shield has broken.'
      : ''
  return unit.attack + ' power · ' + unit.health + ' health. ' + state + protection
}
export const FieldArt = memo(function FieldArt({ unit }: { unit: Unit }) {
  const c = unit.card
  const preview = useCardPreview(c, { status: fieldStatus(unit) })
  return (
    <span className="wm-art" ref={preview}>
      <Art card={c} />
    </span>
  )
})

export const CardFace = memo(function CardFace({
  card: c,
  cost,
  full = false,
}: {
  card: Card
  cost?: number
  full?: boolean
}) {
  const { modern, world, responses } = useContext(CardContext)
  const preview = useCardPreview(c, { cost })
  const isLegend = modern && legendary(c)
  const generic = (cost ?? c.cost) - (modern ? pips(c) : 0)
  const text = printed(c, modern, responses)
  const segments = full ? cardRuleSegments(c, world, modern, responses, true) : []
  const hasRules = Boolean(text && text.trim().length > 0)
  const type = typeLabel(c, modern)
  const isLand = modern && cardType(c) === 'Land'
  const isBasicLand = isLand && !isLegend
  const rarityText = isBasicLand ? 'Basic' : c.rarity[0].toUpperCase() + c.rarity.slice(1)
  const tier = foilTier(c, modern)
  const isFoil = tier !== null
  return (
    <span
      ref={full ? undefined : preview}
      className={
        'card-face ' +
        (full ? 'full ' : 'thumb ') +
        (c.bell ? 'authored ' : '') +
        c.rarity +
        (isLegend ? ' gilded' : '') +
        (isFoil ? ' foil foil-' + tier : ' matte')
      }
      data-rarity={c.rarity}
      data-finish={isFoil ? 'foil' : 'matte'}
      data-foil={tier ?? undefined}
      data-legendary={isLegend ? 'true' : undefined}
      style={{ '--school': hues[c.school] } as CSSProperties}
    >
      <span className="portrait">
        <Art card={c} full={full} />
        {isFoil && <span className="foil-sheen" aria-hidden="true" />}
        {isFoil && <span className="foil-glare" aria-hidden="true" />}
      </span>
      <span
        className={'payment-seal ' + (cost != null && cost !== c.cost ? 'discount' : '')}
        aria-label={modern ? costLabel(c, cost) : generic + ' mana'}
      >
        {generic > 0 && <b>{generic}</b>}
        {modern &&
          Array.from({ length: isLand ? 1 : pips(c) }, (_, i) => (
            <i key={i} style={{ '--school': hues[c.symbols?.[i] ?? c.school] } as CSSProperties}>
              <SchoolIcon school={c.symbols?.[i] ?? c.school} bright />
            </i>
          ))}
      </span>
      {!modern && (
        <span className="school">
          <SchoolIcon school={c.school} />
        </span>
      )}
      {isLegend && (
        <span className="legend-stamp">
          <Crown />
        </span>
      )}
      {c.kind === 'creature' && (
        <span className="stats">
          <Swords />
          {c.power} <Shield />
          {c.health}
        </span>
      )}
      <span className="card-frame">
        <strong className={c.name.length > 19 ? 'long-name' : ''}>{c.name}</strong>
        <span className={'kind ' + (isLegend ? 'regal' : '')}>{type}</span>
        {full ? (
          <>
            {segments.length > 0 ? (
              <span
                className={
                  'card-text ' + (text.length > 42 ? 'dense' : c.kind === 'creature' ? 'ability' : 'effect')
                }
              >
                <CardRules segments={segments} surface="face" />
              </span>
            ) : (
              <span className="card-text flavor">{flavor(c, world)}</span>
            )}
            <span className="rarity">
              <Gem />
              {rarityText}
            </span>
          </>
        ) : (
          <span className="thumb-pips">
            <span className="rarity-pip" title={rarityText} aria-label={rarityText + ' rarity'}>
              <Gem />
            </span>
            {hasRules && (
              <span className="rules-pip" title="Has rules text — inspect to read" aria-label="Has rules text">
                <ScrollText />
              </span>
            )}
          </span>
        )}
      </span>
      {isFoil && <span className="foil-bevel" aria-hidden="true" />}
    </span>
  )
})
export function Modal({
  title,
  close,
  children,
  wide = false,
  dismissOutside = true,
}: {
  title: string
  close?: () => void
  children: ReactNode
  wide?: boolean
  dismissOutside?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  // Close before React detaches the portal so native dialog focus restoration still runs.
  useLayoutEffect(() => {
    const dlg = ref.current!
    dlg.showModal()
    chime('open')
    return () => {
      dlg.close()
      chime('close')
    }
  }, [])
  return createPortal(
    <dialog
      className={'modal' + (wide ? ' wide' : '')}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close?.()
      }}
      onClick={(e) => {
        if (dismissOutside && e.target === e.currentTarget) close?.()
      }}
    >
      <div className="modal-box">
        <div className="modal-top">
          <h2>{title}</h2>
          {close && (
            <button className="icon" aria-label="Close" onClick={close}>
              <X />
            </button>
          )}
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  )
}
// A card keeps its number in the original set, even when duplicates are
// drafted or the gallery is sorted, filtered or viewed on another device.
export function PrintMark({ card, world }: { card: Card; world: World }) {
  const number = world.cards.findIndex((c) => c.id === card.id) + 1
  if (!number) return null
  return (
    <span className="print-mark">
      <Sigil size={17} />
      <span>{world.name}</span>
      <b>
        #{String(number).padStart(3, '0')} / {world.cards.length}
      </b>
    </span>
  )
}

export function Detail({
  card,
  close,
  children,
  unit,
  live,
}: {
  card: Card
  live?: LiveInfo
  unit?: Unit
  close: () => void
  children?: ReactNode
}) {
  return (
    <Modal title={card.name} close={close} wide>
      <div className="inspect">
        <CardInspection card={card} live={unit ? { status: fieldStatus(unit) } : live} />
      </div>
      {children}
    </Modal>
  )
}
function RuleExample({
  world,
  card,
  inspect,
}: {
  world: World
  card: Card
  inspect?: (card: Card) => void
}) {
  const preview = useCardPreview(card)
  const example = lawExample(world)
  const index = example.indexOf(card.name)
  return (
    <span className="veil-guide">
      {inspect && index >= 0 ? (
        <>
          {example.slice(0, index)}
          <button
            className="rule-illustration"
            onClick={() => inspect(card)}
            aria-label={'Inspect ' + card.name}
          >
            <span ref={preview} className="rule-thumb">
              <Art card={card} />
            </span>
            {card.name}
          </button>
          {example.slice(index + card.name.length)}
        </>
      ) : (
        example
      )}
    </span>
  )
}
// Prefer ordinary cards beyond the cover. A card can have two abilities, so
// leave the shared example for the other row if it has fewer choices.
function examplesFor(world: World, families: Family[]) {
  const preview = new Set(world.design?.preview)
  const groups = families.map((_, i) =>
    world.cards
      .filter((card) => card.script?.rules.some((r) => r.family === i))
      .sort(
        (a, b) =>
          Number(preview.has(a.id)) - Number(preview.has(b.id)) ||
          Number(b.rarity === 'common') - Number(a.rarity === 'common') ||
          a.text.length - b.text.length,
      ),
  )
  // Prefer distinct payoffs. Sorting by brevity alone often shows the
  // same small heal on four otherwise unrelated mechanics.
  const selected: string[] = []
  const payoffs: string[] = []
  function choose(i: number): boolean {
    if (i === groups.length) return true
    const choices = groups[i].map((card) => {
      const { modes } = card.script!.rules.find((r) => r.family === i)!
      const payoff = modes
        .map((m) => m.map((e) => e.effect).join('+'))
        .sort()
        .join('/')
      return { card, payoff }
    })
    choices.sort((a, b) => Number(payoffs.includes(a.payoff)) - Number(payoffs.includes(b.payoff)))
    for (const { card, payoff } of choices) {
      if (selected.includes(card.id)) continue
      selected.push(card.id)
      payoffs.push(payoff)
      if (choose(i + 1)) return true
      selected.pop()
      payoffs.pop()
    }
    return false
  }
  choose(0)
  return { groups, selected }
}

function FamilyExample({ card, inspect }: { card: Card; inspect: (card: Card) => void }) {
  const preview = useCardPreview(card)
  return (
    <button
      className="rule-illustration"
      onClick={() => inspect(card)}
      aria-label={'Inspect ' + card.name}
    >
      <span ref={preview} className="rule-thumb">
        <Art card={card} />
      </span>
      {card.name}
    </button>
  )
}

function FamilyGuide({
  world,
  families,
  inspect,
}: {
  world: World
  families: Family[]
  inspect?: (card: Card) => void
}) {
  const [detail, show] = useState<Card>()
  const { groups, selected } = examplesFor(world, families)
  const [ids, select] = useState(selected)
  const cast = castOf(world)
  return (
    <section className="rule family-guide" aria-label="Set mechanics">
      <strong>{world.design?.hook ?? world.ruleText}</strong>
      <span>Each card has its own payoff. Choose Next to see another.</span>
      {families.map((family, i) => {
        const cards = groups[i]
        const at = cards.findIndex((c) => c.id === ids[i])
        const card = cards[at]
        const rule = card?.script?.rules.find((r) => r.family === i)
        const next = cards
          .slice(at + 1)
          .concat(cards.slice(0, at))
          .find((c) => !ids.includes(c.id))
        return (
          <article key={i}>
            <div>
              <b>{family.name}</b>
              <small>
                {cards.length} {cards.length === 1 ? 'card' : 'cards'}
              </small>
            </div>
            <em>{family.story}</em>
            {card && rule ? (
              <>
                <div>
                  <FamilyExample card={card} inspect={inspect ?? show} />
                  {next && (
                    <button
                      className="another-example"
                      aria-label={'Next ' + family.name + ' example'}
                      onClick={() => select(ids.map((id, j) => (j === i ? next.id : id)))}
                    >
                      Next <ChevronRight size={15} />
                    </button>
                  )}
                </div>
                <span aria-live="polite">
                  {familyText(family)}, {abilityText(rule, cast)}.
                </span>
              </>
            ) : (
              <span>{familyText(family)}, the card’s effect triggers.</span>
            )}
          </article>
        )
      })}
      {detail && <Detail card={detail} close={() => show(undefined)} />}
    </section>
  )
}

export function Rule({ world, inspect }: { world: World; inspect?: (card: Card) => void }) {
  const { modern } = useContext(CardContext)
  if (world.design?.families?.length)
    return <FamilyGuide key={world.id} world={world} families={world.design.families} inspect={inspect} />
  const example = world.design?.commission ? lawExampleCard(world) : undefined
  if (world.mechanic)
    return (
      <div className="rule set-mechanic">
        <Sparkles size={22} />
        <p>
          <b>{world.ruleName}.</b> {world.ruleText}
          <span className="veil-guide">{draftHint(world.mechanic)}</span>
        </p>
      </div>
    )
  const rule = world.bell
    ? world.ruleText
    : modern && world.rule === 'tide'
      ? 'Draw an extra card when you play your third or sixth land.'
      : modern && world.rule === 'echo'
        ? 'When you play a second nonland card of the same color in one turn, draw a card. Once per color.'
        : modern && world.rule === 'embers'
          ? 'When you cast your first noncreature spell each turn, deal 2 damage to your opponent.'
          : modern && world.rule === 'bloom'
            ? 'The first creature you cast each turn gets +1/+1 permanently.'
            : modern && world.rule === 'mist'
              ? 'The first creature you cast each turn gains Shield.'
              : world.ruleText
  return (
    <div className="rule">
      <Sparkles size={22} />
      <p>
        <b>{world.ruleName}.</b> {rule}
        {world.design?.ruleStory && (
          <span className="veil-guide">
            <em>{world.design.ruleStory}</em>
          </span>
        )}
        {example && <RuleExample world={world} card={example} inspect={inspect} />}
        {world.rule === 'mist' && (
          <span className="veil-guide">
            <b>Shield</b> prevents the next hit, then breaks. Two shielded creatures can clash and both
            survive.
          </span>
        )}
      </p>
    </div>
  )
}
export function Chart({ cards }: { cards: Card[] }) {
  const n = SCHOOLS.map((s) => cards.filter((c) => c.school === s).length)
  const curve = Array.from(
    { length: 7 },
    (_, i) => cards.filter((c) => (i === 6 ? c.cost >= 7 : c.cost === i + 1)).length,
  )
  return (
    <div className="chart">
      <div className="schools">
        {SCHOOLS.map((s, i) => (
          <span key={s} title={colorName(s)}>
            <SchoolIcon school={s} />
            {n[i]}
          </span>
        ))}
      </div>
      <div className="curve" aria-label="Mana curve">
        {curve.map((v, i) => (
          <span key={i} title={v + ' cards at cost ' + (i + 1)}>
            <b>{v || ' '}</b>
            <i style={{ height: 2 + (32 * v) / Math.max(...curve, 1) }} />
            {i === 6 ? '7+' : i + 1}
          </span>
        ))}
      </div>
    </div>
  )
}
export function CardRow({
  card,
  click,
  selected,
}: {
  card: Card
  click: () => void
  selected?: boolean
}) {
  const { modern } = useContext(CardContext)
  const preview = useCardPreview(card)
  return (
    <button className={'card-row ' + (selected ? 'on' : '')} onClick={click}>
      <span className="mini" ref={preview}>
        <Art card={card} />
      </span>
      <b aria-label={modern ? costLabel(card) : card.cost + ' mana'}>{card.cost || '–'}</b>
      <SchoolIcon school={card.school} />
      <span>{card.name}</span>
      <small>
        {card.kind === 'creature' ? card.power + ' / ' + card.health : modern ? cardType(card) : 'Spell'}
      </small>
      <ChevronRight size={16} />
    </button>
  )
}

export const CardContext = createContext<{ modern: boolean; world?: World | null; responses?: boolean }>({
  modern: true,
})
