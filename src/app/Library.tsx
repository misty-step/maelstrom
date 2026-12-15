import { useMemo, useState } from 'react'
import type { CardDef, Color, SetDef } from '../mtg/types'
import { COLORS } from '../mtg/types'
import { CardFace, COLOR_NAME } from './Card'

type Kind = 'all' | 'creature' | 'spell' | 'enchantment' | 'artifact' | 'land'

export function Library({ set, onBack }: { set: SetDef; onBack: () => void }) {
  const [color, setColor] = useState<Color | 'all'>('all')
  const [kind, setKind] = useState<Kind>('all')
  const [query, setQuery] = useState('')
  const [inspect, setInspect] = useState<CardDef | null>(null)
  const cards = useMemo(
    () =>
      set.cards.filter((card) => {
        if (color !== 'all' && !card.colors.includes(color) && !card.identity.includes(color)) return false
        if (kind === 'creature' && !card.types.includes('creature')) return false
        if (kind === 'spell' && !card.types.some((type) => type === 'instant' || type === 'sorcery')) return false
        if (kind === 'enchantment' && !card.types.includes('enchantment')) return false
        if (kind === 'artifact' && !card.types.includes('artifact')) return false
        if (kind === 'land' && !card.types.includes('land')) return false
        if (query && !card.name.toLowerCase().includes(query.toLowerCase())) return false
        return true
      }),
    [set, color, kind, query],
  )
  return (
    <section className="library">
      <header className="library-head">
        <div>
          <span className="eyebrow">Card library · {set.cards.length} cards</span>
          <h1>{set.name}</h1>
          <p>{set.lore}</p>
        </div>
        <button className="btn" onClick={onBack}>Back</button>
      </header>
      <div className="factions">
        {COLORS.map((c) => (
          <span key={c} className={'faction ' + c}>
            <b>{COLOR_NAME[c]}</b> {set.factions[c]}
          </span>
        ))}
      </div>
      <div className="mechanics">
        {set.mechanics.map((mechanic) => (
          <div key={mechanic.id} className="mechanic">
            <b>{mechanic.name}</b>
            <span>{mechanic.reminder}</span>
          </div>
        ))}
      </div>
      <div className="filters">
        <div className="filter-row">
          <button className={'chip' + (color === 'all' ? ' active' : '')} onClick={() => setColor('all')}>All colors</button>
          {COLORS.map((c) => (
            <button key={c} className={'chip ' + c + (color === c ? ' active' : '')} onClick={() => setColor(c)}>
              {COLOR_NAME[c]}
            </button>
          ))}
        </div>
        <div className="filter-row">
          {(['all', 'creature', 'spell', 'enchantment', 'artifact', 'land'] as Kind[]).map((value) => (
            <button key={value} className={'chip' + (kind === value ? ' active' : '')} onClick={() => setKind(value)}>
              {value === 'all' ? 'All types' : value[0].toUpperCase() + value.slice(1)}
            </button>
          ))}
          <input className="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search the set" />
        </div>
      </div>
      <div className="gallery">
        {cards.map((card) => (
          <CardFace key={card.id} card={card} small onClick={() => setInspect(card)} />
        ))}
      </div>
      {inspect && (
        <div className="inspect" onClick={() => setInspect(null)}>
          <div onClick={(event) => event.stopPropagation()}>
            <CardFace card={inspect} />
            <button className="btn full" onClick={() => setInspect(null)}>Close</button>
          </div>
        </div>
      )}
    </section>
  )
}
