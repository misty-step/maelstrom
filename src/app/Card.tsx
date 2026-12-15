import type { CSSProperties } from 'react'
import type { CardDef, CardView, Color, ManaCost } from '../mtg/types'
import { cardTypeLine } from '../mtg/render'
import { keywordName } from '../mtg/keywords'

export const COLOR_NAME: Record<Color, string> = {
  W: 'White',
  U: 'Blue',
  B: 'Black',
  R: 'Red',
  G: 'Green',
}

export function artPath(card: Pick<CardDef, 'art'>): string {
  return '/art/' + (card.art ?? 'observatory') + '.webp'
}

export function thumbnail(card: Pick<CardDef, 'art'>): string {
  const full = artPath(card)
  if (typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname)) return full
  return import.meta.env?.PROD ? full.replace('/art/', '/art/mini/') : full
}

export function frameClass(card: Pick<CardDef, 'colors' | 'types' | 'supertypes'>): string {
  if (card.types.includes('land')) return 'land'
  if (card.types.includes('artifact') && card.colors.length === 0) return 'artifact'
  if (card.colors.length > 1) return 'gold'
  return card.colors[0]?.toLowerCase() ?? 'artifact'
}

function pips(cost: ManaCost) {
  const parts: { key: string; text: string; kind: 'generic' | 'color' | 'colorless' | 'x' }[] = []
  if (cost.generic) parts.push({ key: 'g' + parts.length, text: String(cost.generic), kind: 'generic' })
  for (let i = 0; i < (cost.x ?? 0); i++) parts.push({ key: 'x' + i, text: 'X', kind: 'x' })
  for (const [index, pip] of cost.pips.entries()) parts.push({ key: 'p' + index, text: pip, kind: 'color' })
  for (let i = 0; i < (cost.colorless ?? 0); i++) parts.push({ key: 'c' + i, text: 'C', kind: 'colorless' })
  if (!parts.length) parts.push({ key: 'zero', text: '0', kind: 'generic' })
  return parts
}

export function ManaCostView({ cost, small = false }: { cost: ManaCost; small?: boolean }) {
  return (
    <span className={'mana-cost' + (small ? ' small' : '')} aria-label="Mana cost">
      {pips(cost).map((pip) => (
        <span key={pip.key} className={'mana-pip ' + pip.kind + (pip.kind === 'color' ? ' ' + pip.text.toLowerCase() : '')}>
          {pip.text}
        </span>
      ))}
    </span>
  )
}

function keywordsOf(card: CardDef | CardView): string[] {
  const view = card as CardView
  if (view.keywords?.length) return view.keywords
  return card.abilities.filter((a) => a.kind === 'keyword').map((a) => (a as Extract<typeof a, { kind: 'keyword' }>).keyword)
}

export function CardFace({
  card,
  small = false,
  selected = false,
  dim = false,
  onClick,
  note,
}: {
  card: CardDef | CardView
  small?: boolean
  selected?: boolean
  dim?: boolean
  onClick?: () => void
  note?: string
}) {
  const view = card as CardView
  const isLand = card.types.includes('land')
  const power = view.powerNow ?? card.power
  const toughness = view.toughnessNow ?? card.toughness
  const keywords = keywordsOf(card)
  return (
    <div
      className={
        'mtg-card ' +
        frameClass(card) +
        (card.supertypes.includes('legendary') ? ' legendary' : '') +
        (card.rarity ? ' ' + card.rarity : '') +
        (small ? ' small' : '') +
        (selected ? ' selected' : '') +
        (dim ? ' dim' : '') +
        (view.tapped ? ' tapped' : '') +
        (view.attacking ? ' attacking' : '') +
        (view.blocking ? ' blocking' : '')
      }
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={(event) => {
        if (onClick && (event.key === 'Enter' || event.key === ' ')) onClick()
      }}
      style={{ '--art': 'url(' + (small ? thumbnail(card) : artPath(card)) + ')' } as CSSProperties}
    >
      <div className="card-top">
        <span className="card-name">{card.name}</span>
        {!isLand && <ManaCostView cost={card.cost} small={small} />}
      </div>
      <div className="card-art" />
      <div className="card-type">{cardTypeLine(card)}</div>
      <div className="card-text">
        {keywords.length > 0 && (
          <span className="keyword-line">
            {keywords.map((keyword) => (
              <span key={keyword} className="keyword-chip">
                {keywordName(keyword)}
              </span>
            ))}
          </span>
        )}
        <span className="rules">{isLand && !card.text ? 'Tap for mana.' : card.text}</span>
        {card.flavor && <em>{card.flavor}</em>}
      </div>
      <div className="card-bottom">
        <span className="set-mark" title={card.set}>
          ◆
        </span>
        <span className="collector">
          {card.artist ?? 'Wild Magic Studio'}
          {card.collectorNumber ? ' · ' + card.collectorNumber : ''} · {card.rarity[0].toUpperCase()}
        </span>
        {power != null && toughness != null && card.types.includes('creature') && (
          <span className="pt">
            {power}/{toughness}
            {view.damage ? <i className="damage">{view.damage}</i> : null}
          </span>
        )}
      </div>
      {view.counters && Object.values(view.counters).some((n) => n > 0) && (
        <span className="counters">
          {Object.entries(view.counters)
            .filter(([, n]) => n > 0)
            .map(([counter, n]) => (counter === '-1/-1' ? '−' : '+') + n)
            .join(' ')}
        </span>
      )}
      {note && <span className="card-note">{note}</span>}
    </div>
  )
}

export function MiniCard({ card, onClick, selected, dim }: { card: CardDef | CardView; onClick?: () => void; selected?: boolean; dim?: boolean }) {
  return (
    <button className={'mini-card ' + frameClass(card) + (selected ? ' selected' : '') + (dim ? ' dim' : '')} onClick={onClick} type="button">
      <span className="mini-art" style={{ backgroundImage: 'url(' + thumbnail(card) + ')' }} />
      <span className="mini-body">
        <span className="mini-name">{card.name}</span>
        <span className="mini-type">{cardTypeLine(card)}</span>
        <span className="mini-stats">
          {card.types.includes('creature') ? card.power + '/' + card.toughness : card.types.includes('land') ? 'Land' : ''}
        </span>
      </span>
    </button>
  )
}
