import { type Keyword } from './world'
import type { Unit } from './duel'
import { trait, legendary, cardType, pips } from './edition'
import { flavor } from './flavor'

import {
  memo,
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  type ReactNode,
  type CSSProperties,
} from 'react'
import { createPortal } from 'react-dom'
import {
  Crown,
  Flame,
  Waves,
  Leaf,
  Moon,
  Sun,
  X,
  Sparkles,
  Gem,
  ChevronRight,
  Swords,
  Shield,
} from 'lucide-react'
import { KEYWORDS, SCHOOLS, type Card, type School, type World } from './world'
import { featuredSeed } from './featured'
import editions from './editions.json'
import { chime } from './audio'
export const sigils = { Ember: Flame, Tide: Waves, Bloom: Leaf, Dusk: Moon, Dawn: Sun }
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
  if (seed === featuredSeed) return '/art/observatory.webp'
  const school = SCHOOLS[(seed >>> 6) % SCHOOLS.length].toLowerCase()
  return '/art/' + school + ((seed >>> 14) % 4) + '-23.webp'
}
export function artPath(card: Card) {
  const seed = parseInt(card.id.split('-')[0], 36) || 0
  const school = card.school.toLowerCase()
  if (card.art < 23 && (editions as number[]).includes(seed))
    return '/art/worlds/' + seed + '/' + school + '-' + card.art + '.webp'
  if (card.painting === 'wonders') return '/art/wonders/' + school + '-' + card.art + '.webp'
  // The first portrait is a named species in each edition. For the other slots
  // select among matching paintings while keeping the palette of the school.
  let roll = (seed ^ Math.imul(card.art + 23 * SCHOOLS.indexOf(card.school), 0x9e3779b9)) >>> 0
  roll = Math.imul(roll ^ (roll >>> 16), 0x7feb352d)
  const edition = card.art === 0 ? seed % 4 : (roll >>> 24) % 4
  return '/art/' + school + edition + '-' + card.art + '.webp'
}
export function thumbnail(card: Card) {
  const full = artPath(card)
  return import.meta.env?.PROD ? full.replace('/art/', '/art/mini/') : full
}

export const Art = memo(function Art({ card, full = false }: { card: Card; full?: boolean }) {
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
function printed(c: Card, modern: boolean) {
  if (!modern) return c.kind === 'creature' ? (c.keyword ? keywordName(c.keyword) : '') : c.text
  const base = c.keyword ? keywordName(c.keyword) : ''
  const tag = (
    { 13: 'Gain 1 life per ally', 14: 'Death · draw two', 15: 'Other allies +1/+1' } as Record<
      number,
      string
    >
  )[c.art]
  if (c.kind === 'creature') return [base, tag].filter(Boolean).join(' · ')
  if (c.art === 19) return 'Draw one. First creature each turn gets +1/+1.'
  if (c.art === 20) return '1 damage on entry and on your turn’s noncreature spells.'
  if (c.art === 22) return shortEffect(c) + ' Draw per earlier ' + c.school + ' card.'
  return c.text
}
function shortEffect(c: Card) {
  const n = c.amount
  return (
    (
      {
        blast: 'Hit enemy units for ' + n + '.',
        burn: 'Deal ' + n + ' damage.',
        rally: 'All allies +' + n + '/+' + n + '.',
        heal: 'Heal ' + n + '.',
      } as Record<string, string>
    )[c.effect ?? ''] ?? c.text
  )
}
function typeLabel(c: Card, modern: boolean) {
  return modern ? (legendary(c) ? 'Legendary ' : '') + cardType(c) : c.kind
}
function CardNotes({ card, modern, world }: { card: Card; modern: boolean; world?: World | null }) {
  const rules = cardRules(card, modern)
  const type = modern ? cardType(card) : null
  return (
    <span className="card-notes">
      <span className="codex-type" style={{ color: hues[card.school] }}>
        {typeLabel(card, modern)} · {modern ? costLabel(card) : card.cost + ' mana'}
      </span>
      {rules && <span className="codex-text">{rules}</span>}
      {type === 'Instant' && <span className="timing">Cast on your turn or while defending.</span>}
      {type === 'Sorcery' && <span className="timing">Cast on your turn before combat.</span>}
      {type === 'Land' && (
        <span className="timing">
          Play one land per turn. Spent lands refresh at the start of your turn.
        </span>
      )}
      {(type === 'Artifact' || type === 'Enchantment') && (
        <span className="timing">Play on your turn. Stays in play.</span>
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
      ? 'Spent. Cannot block until refreshed.'
      : unit.sick
        ? 'Resting. Can block, but cannot attack yet.'
        : 'Ready.'
  const protection = unit.ward
    ? ' Shield prevents the next hit.'
    : unit.card.keyword === 'Shield'
      ? ' Shield has broken.'
      : ''
  return unit.attack + ' power · ' + unit.health + ' health. ' + state + protection
}
function usePeek() {
  const root = useRef<HTMLSpanElement>(null)
  const [where, set] = useState<{ x: number; y: number; host: HTMLElement } | null>(null)
  useEffect(() => {
    const el = root.current,
      button = el?.closest('button')
    if (!el || !button) return
    let timer = 0
    function clear() {
      window.clearTimeout(timer)
      set(null)
    }
    function wait(event: Event) {
      if (
        (event instanceof PointerEvent && event.pointerType !== 'mouse') ||
        (event.type === 'focus' && !button!.matches(':focus-visible'))
      )
        return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (
          !el!.isConnected ||
          button!.disabled ||
          (!button!.matches(':hover') && !button!.matches(':focus-visible')) ||
          (document.querySelector('dialog[open]') && !el!.closest('dialog'))
        )
          return
        const r = el!.getBoundingClientRect()
        const width = Math.min(292, window.innerWidth - 24)
        const side = r.right + width + 24 < window.innerWidth ? r.right + 12 : r.left - width - 12
        const x = side > 8 ? side : Math.max(12, Math.min(window.innerWidth - width - 12, r.left))
        const y = Math.max(10, Math.min(window.innerHeight - 300, r.top + (r.height - 196) / 2))
        set({ x, y, host: el!.closest('dialog') ?? document.body })
      }, 125)
    }
    button.addEventListener('pointerenter', wait)
    button.addEventListener('focus', wait)
    for (const name of ['pointerleave', 'blur', 'pointerdown', 'keydown'])
      button.addEventListener(name, clear)
    return () => {
      window.clearTimeout(timer)
      button.removeEventListener('pointerenter', wait)
      button.removeEventListener('focus', wait)
      for (const name of ['pointerleave', 'blur', 'pointerdown', 'keydown'])
        button.removeEventListener(name, clear)
    }
  }, [])
  useEffect(() => {
    if (!where) return
    const clear = () => set(null)
    window.addEventListener('scroll', clear, true)
    window.addEventListener('resize', clear)
    window.addEventListener('keydown', clear)
    return () => {
      window.removeEventListener('scroll', clear, true)
      window.removeEventListener('resize', clear)
      window.removeEventListener('keydown', clear)
    }
  }, [where])
  return { root, where }
}
export const FieldArt = memo(function FieldArt({ unit }: { unit: Unit }) {
  const { root, where } = usePeek()
  const { modern } = useContext(CardContext)
  const c = unit.card
  const rules = cardRules(c, modern)
  return (
    <span className="wm-art" ref={root}>
      <Art card={c} />
      {where &&
        createPortal(
          <span role="tooltip" className="card-peek" style={{ top: where.y, left: where.x }}>
            <strong>{c.name}</strong>
            <span className="card-notes">
              <span className="field-status">{fieldStatus(unit)}</span>
              {rules && (
                <span>
                  {c.keyword === 'Shield' ? 'Printed ability · ' : ''}
                  {rules}
                </span>
              )}
            </span>
          </span>,
          where.host,
        )}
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
  const { modern, world } = useContext(CardContext)
  const { root, where } = usePeek()
  const isLegend = modern && legendary(c)
  const generic = (cost ?? c.cost) - (modern ? pips(c) : 0)
  const text = printed(c, modern)
  const type = typeLabel(c, modern)
  const isLand = modern && c.art === 23
  return (
    <span
      ref={root}
      className={'card-face ' + c.rarity + (isLegend ? ' gilded' : '')}
      style={{ '--school': hues[c.school] } as CSSProperties}
    >
      <span className="portrait">
        <Art card={c} full={full} />
      </span>
      <span
        className={'payment-seal ' + (cost != null && cost !== c.cost ? 'discount' : '')}
        aria-label={modern ? costLabel(c) : generic + ' mana'}
      >
        {generic > 0 && <b>{generic}</b>}
        {modern &&
          Array.from({ length: isLand ? 1 : pips(c) }, (_, i) => (
            <i key={i}>
              <SchoolIcon school={c.school} />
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
            {text}
          </span>
        ) : (
          <span className="card-text flavor">{flavor(c, world)}</span>
        )}
        <span className="rarity">
          <Gem />
          {isLand ? 'Basic' : c.rarity}
        </span>
        {c.kind === 'creature' && (
          <span className="stats">
            <Swords />
            {c.power} <Shield />
            {c.health}
          </span>
        )}
      </span>
      {where &&
        createPortal(
          <span role="tooltip" className="card-peek" style={{ top: where.y, left: where.x }}>
            <strong>{c.name}</strong>
            <CardNotes card={c} modern={modern} world={world} />
          </span>,
          where.host,
        )}
    </span>
  )
})
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close?: () => void
  children: ReactNode
  wide?: boolean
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
        if (e.target === e.currentTarget) close?.()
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
      {unit && <p className="field-status">{fieldStatus(unit)}</p>}
      <CardNotes card={card} modern={modern} world={world} />
      {children}
    </Modal>
  )
}
export function Rule({ world }: { world: World }) {
  const { modern } = useContext(CardContext)
  const rule =
    modern && world.rule === 'tide'
      ? 'Draw an extra card when you play your third or sixth land.'
      : modern && world.rule === 'echo'
        ? 'When you play a second nonland card of a school in one turn, draw a card. Once per school.'
        : modern && world.rule === 'embers'
          ? 'Your first noncreature spell each turn deals 2 extra damage to your opponent.'
          : world.ruleText
  return (
    <div className="rule">
      <Sparkles size={22} />
      <p>
        <b>{world.ruleName}.</b> {rule}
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

export const CardContext = createContext<{ modern: boolean; world?: World | null }>({ modern: true })
export function keywordName(k: Keyword) {
  return k === 'Guard' ? 'Reach' : k === 'Venom' ? 'Deathtouch' : k === 'Lifesteal' ? 'Lifelink' : k
}
export function keywordText(k: Keyword) {
  return KEYWORDS[k].replace('Guard', 'Reach')
}
export function costLabel(c: Card) {
  if (cardType(c) === 'Land') return 'Land · free'
  const colored = pips(c)
  return colored + ' ' + c.school + (c.cost > colored ? ' + ' + (c.cost - colored) + ' any' : '')
}
export function cardRules(c: Card, modern = true) {
  const type = cardType(c)
  const ability = c.keyword ? keywordName(c.keyword) + ' · ' + keywordText(c.keyword) : ''
  const base =
    c.kind === 'creature' ? ability : modern && ['Artifact', 'Enchantment'].includes(type) ? '' : c.text
  return [base, modern ? trait(c) : ''].filter(Boolean).join(' ')
}
