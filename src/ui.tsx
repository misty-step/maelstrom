import { useEffect, useRef, type ReactNode, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import {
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
  if ((editions as number[]).includes(seed))
    return '/art/worlds/' + seed + '/' + school + '-' + card.art + '.webp'
  // The first portrait is a named species in each edition. For the other slots
  // select among matching paintings while keeping the palette of the school.
  let roll = (seed ^ Math.imul(card.art + 23 * SCHOOLS.indexOf(card.school), 0x9e3779b9)) >>> 0
  roll = Math.imul(roll ^ (roll >>> 16), 0x7feb352d)
  const edition = card.art === 0 ? seed % 4 : (roll >>> 24) % 4
  return '/art/' + school + edition + '-' + card.art + '.webp'
}
export function Art({ card }: { card: Card }) {
  const roll = Array.from(card.id).reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) | 0, 13) >>> 0
  return (
    <span
      className="art"
      style={
        {
          '--shine-x': (roll % 88) + 6 + '%',
          '--shine-y': (roll % 30) + 4 + '%',
          '--tint': (roll % 21) - 10 + 'deg',
        } as CSSProperties
      }
    >
      <img alt="" width="440" height="440" loading="lazy" src={artPath(card)} draggable={false} />
    </span>
  )
}
export function CardFace({ card: c, cost }: { card: Card; cost?: number }) {
  return (
    <span className={'card-face ' + c.rarity} style={{ '--school': hues[c.school] } as CSSProperties}>
      <span className="portrait">
        <Art card={c} />
      </span>
      <span className={'cost ' + (cost != null && cost !== c.cost ? 'discount' : '')}>
        {cost ?? c.cost}
      </span>
      <span className="school">
        <SchoolIcon school={c.school} />
      </span>
      <span className="card-frame">
        <strong className={c.name.length > 22 ? 'long-name' : ''}>{c.name}</strong>
        <span className="kind">
          <i />
          {c.kind}
          <i />
        </span>
        <span
          className={'card-text ' + (c.keyword ? 'ability' : c.kind === 'creature' ? 'flavor' : 'effect')}
        >
          {c.keyword ? <b>{c.keyword}</b> : c.text}
        </span>
        <span className="rarity">
          <Gem />
        </span>
        {c.kind === 'creature' && (
          <span className="stats">
            <Swords />
            {c.power} <Shield />
            {c.health}
          </span>
        )}
      </span>
    </span>
  )
}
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
    return () => dlg.close()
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
}: {
  card: Card
  close: () => void
  children?: ReactNode
}) {
  return (
    <Modal title={card.name} close={close}>
      <div className="inspect">
        <CardFace card={card} />
      </div>
      <div className="row center meta">
        <SchoolIcon school={card.school} />
        {card.school} · {card.rarity} {card.kind}
      </div>
      {card.keyword && (
        <p>
          <b>{card.keyword}.</b> {KEYWORDS[card.keyword]}
        </p>
      )}
      {children}
    </Modal>
  )
}
export function Rule({ world }: { world: World }) {
  return (
    <div className="rule">
      <Sparkles size={22} />
      <p>
        <b>{world.ruleName}.</b> {world.ruleText}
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
  return (
    <button className={'card-row ' + (selected ? 'on' : '')} onClick={click}>
      <span className="mini">
        <Art card={card} />
      </span>
      <b>{card.cost}</b>
      <SchoolIcon school={card.school} />
      <span>{card.name}</span>
      <small>{card.kind === 'creature' ? card.power + ' / ' + card.health : 'Spell'}</small>
      <ChevronRight size={16} />
    </button>
  )
}
