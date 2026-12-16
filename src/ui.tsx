import { bankHelp, lawExample } from './bell/words'
import { previewFor } from './preview'
import { printed, cardRules, costLabel } from './rules'
export { keywordName, keywordText, costLabel, cardRules } from './rules'
import type { Unit } from './duel'
import { legendary, cardType, pips } from './edition'
import { flavor } from './flavor'

import {
  memo,
  createContext,
  useContext,
  useEffect,
  useRef,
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
} from 'lucide-react'
import { SCHOOLS, type Card, type School, type World } from './world'
import { featuredSeed } from './featured'
import { printId } from './prints'
import { draftHint } from './mechanic'
import { chime } from './audio'
export const sigils = { Ember: Triangle, Tide: Orbit, Bloom: Hexagon, Dusk: Diamond, Dawn: Asterisk }
export const hues = {
  Ember: '#ff9573',
  Tide: '#7ecdfb',
  Bloom: '#8bd996',
  Dusk: '#d1a2ff',
  Dawn: '#f7d27a',
}
export function SchoolIcon({ school, size = 18 }: { school: School; size?: number }) {
  const Icon = sigils[school]
  return <Icon size={size} color={hues[school]} strokeWidth={1.8} aria-label={school} />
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
      <g stroke="currentColor" strokeWidth="1.6">
        <circle cx="50" cy="50" r="34" />
        <circle cx="50" cy="50" r="30" strokeDasharray="1 4" />
        <path d="M16 16 50 34 84 16 66 50 84 84 50 66 16 84 34 50Z" />
      </g>
      <path fill="currentColor" d="M50 0 58 41 100 50 58 59 50 100 42 59 0 50 42 41Z" />
      <path d="M50 27 56 50 50 73 44 50Z" fill="#163540" />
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
function CardNotes({ card, modern, world }: { card: Card; modern: boolean; world?: World | null }) {
  const { responses = true } = useContext(CardContext)
  const rules = cardRules(card, modern, responses)
  const type = modern ? cardType(card) : null
  return (
    <span className="card-notes">
      <span className="codex-type" style={{ color: hues[card.school] }}>
        {typeLabel(card, modern)} · {modern ? costLabel(card) : card.cost + ' Flux'}
      </span>
      {rules && <span className="codex-text">{rules}</span>}
      {card.invocation && world && (
        <span className="timing law-reminder">
          <b>{world.ruleName}</b> · {world.ruleText} While this is in play, you can choose its effect in
          place of the usual reward.
        </span>
      )}
      {card.bell &&
        (/bottle|crack|hour/i.test(card.text) ||
          world?.extras?.some((t) => t.bell === 126 && card.text.includes(t.name))) && (
          <span className="timing">{bankHelp(world)}</span>
        )}
      {card.bell && /bequeath/i.test(card.text) && (
        <span className="timing">
          When this dies, put that many +1/+1 counters on another target creature you control.
        </span>
      )}
      {card.signature && world?.mechanic && (
        <span className="timing">
          <b>{world.ruleName}.</b> {world.ruleText}
        </span>
      )}
      {type === 'Reaction' && (
        <span className="timing">
          {card.bell
            ? 'Cast whenever you have priority, including on your opponent’s turn.'
            : responses
              ? 'Cast in your main phase, in response to a spell, before you block or after blocks are locked.'
              : 'Cast during your main phase or before you block.'}
        </span>
      )}
      {type === 'Ritual' && <span className="timing">Cast during your main phase.</span>}
      {type === 'Land' && (
        <span className="timing">Play one land per turn. Lands ready at the start of your turn.</span>
      )}
      {(!card.bell || card.bell <= 125) && (type === 'Artifact' || type === 'Enchantment') && (
        <span className="timing">Cast during your main phase. Stays on the battlefield.</span>
      )}
      {card.effect === 'frost' && type !== 'Artifact' && type !== 'Enchantment' && (
        <span className="timing">Frozen creatures cannot attack or block.</span>
      )}
      <em>{flavor(card, world)}</em>
    </span>
  )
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
  const { modern, world } = useContext(CardContext)
  const c = unit.card
  const preview = previewFor(() => {
    const rules = cardRules(c, modern)
    return (
      <>
        <strong>{c.name}</strong>
        <span className="card-notes">
          <span className="field-status">{fieldStatus(unit)}</span>
          {rules && (
            <span>
              {c.keyword === 'Shield' ? 'Printed ability · ' : ''}
              {rules}
            </span>
          )}
          {c.signature && world?.mechanic && <span className="timing">{world.ruleText}</span>}
        </span>
      </>
    )
  })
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
  const preview = full
    ? undefined
    : previewFor(() => (
        <>
          <strong>{c.name}</strong>
          <CardNotes card={c} modern={modern} world={world} />
        </>
      ))
  const isLegend = modern && legendary(c)
  const generic = (cost ?? c.cost) - (modern ? pips(c) : 0)
  const text = printed(c, modern, responses)
  const type = typeLabel(c, modern)
  const isLand = modern && c.art === 23
  return (
    <span
      ref={preview}
      className={'card-face ' + (c.bell ? 'authored ' : '') + c.rarity + (isLegend ? ' gilded' : '')}
      style={{ '--school': hues[c.school] } as CSSProperties}
    >
      <span className="portrait">
        <Art card={c} full={full} />
      </span>
      <span
        className={'payment-seal ' + (cost != null && cost !== c.cost ? 'discount' : '')}
        aria-label={modern ? costLabel(c) : generic + ' Flux'}
      >
        {generic > 0 && <b>{generic}</b>}
        {modern &&
          Array.from({ length: isLand ? 1 : pips(c) }, (_, i) => (
            <i key={i}>
              <SchoolIcon school={c.symbols?.[i] ?? c.school} />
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
        <span className={'kind ' + (isLegend ? 'regal' : '')}>
          <i />
          {type}
          <i />
        </span>
        {text ? (
          <span
            className={
              'card-text ' + (text.length > 42 ? 'dense' : c.kind === 'creature' ? 'ability' : 'effect')
            }
          >
            {c.invocation && world ? (
              <>
                <b className="law-name">{world.ruleName}</b>
                {text.slice(world.ruleName.length)}
              </>
            ) : (
              text
            )}
          </span>
        ) : (
          <span className="card-text flavor">{flavor(c, world)}</span>
        )}
        <span className="rarity">
          <Gem />
          {isLand ? 'Basic' : c.rarity}
        </span>
      </span>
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
  useEffect(() => {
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
    <div className="print-mark">
      <Sigil size={17} />
      <span>{world.name}</span>
      <b>
        #{String(number).padStart(3, '0')} / {world.cards.length}
      </b>
    </div>
  )
}

export function Detail({
  card,
  close,
  children,
  unit,
}: {
  card: Card
  unit?: Unit
  close: () => void
  children?: ReactNode
}) {
  const { modern, world } = useContext(CardContext)
  return (
    <Modal title={card.name} close={close}>
      <div className="inspect">
        <CardFace card={card} full />
      </div>
      {world && <PrintMark card={card} world={world} />}
      {unit && <p className="field-status">{fieldStatus(unit)}</p>}
      <CardNotes card={card} modern={modern} world={world} />
      {children}
    </Modal>
  )
}
export function Rule({ world }: { world: World }) {
  const { modern } = useContext(CardContext)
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
        ? 'When you play a second nonland card of a school in one turn, draw a card. Once per school.'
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
        {world.design?.commission && <span className="veil-guide">{lawExample(world)}</span>}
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
          <span key={s} title={s}>
            <SchoolIcon school={s} />
            {n[i]}
          </span>
        ))}
      </div>
      <div className="curve" aria-label="Flux curve">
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
  return (
    <button className={'card-row ' + (selected ? 'on' : '')} onClick={click}>
      <span className="mini">
        <Art card={card} />
      </span>
      <b title={modern ? costLabel(card) : undefined}>{card.cost || '–'}</b>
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
