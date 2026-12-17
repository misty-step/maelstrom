import { useState, type CSSProperties } from 'react'
import { ArrowRight, Check, ChevronRight, Layers, PackageOpen, Repeat } from 'lucide-react'
import { Art, CardFace } from './ui'
import { chime } from './audio'
import { remember, saved } from './briefStore'
import { PACK_SIZE, SEALED_PACKS, formatName, type Format } from './formats'
import type { Card } from './world'

export function FormatChoice({
  value = 'draft',
  change,
  busy,
}: {
  value?: Format
  change: (format: Format) => void
  busy: boolean
}) {
  return (
    <div role="group" aria-label="Game format" className="format-choice">
      {(['draft', 'sealed'] as const).map((format) => (
        <button
          key={format}
          type="button"
          disabled={busy}
          aria-pressed={value === format}
          onClick={() => change(format)}
        >
          <strong>
            {format === 'draft' ? <Repeat /> : <PackageOpen />}
            {formatName(format)}
            {value === format && <Check className="format-check" />}
          </strong>
          <span>{format === 'draft' ? 'Pass 3 packs' : 'Open 6 packs'}</span>
          <span>{format === 'draft' ? 'Pick 45 cards' : 'Keep all 90 cards'}</span>
        </button>
      ))}
    </div>
  )
}

export function SealedPacks({
  progressKey,
  pool,
  inspect,
  build,
}: {
  progressKey: string
  pool: Card[]
  inspect: (card: Card) => void
  build: () => void
}) {
  // Only pack positions live in this tab. The server owns every card.
  const [seen, mark] = useState(() => {
    const raw = saved(progressKey)
    if (!raw) return [0]
    const visits = raw.split(',').map(Number)
    return visits.length <= SEALED_PACKS &&
      visits.every((i) => Number.isInteger(i) && i >= 0 && i < SEALED_PACKS)
      ? visits
      : [0]
  })
  const pack = seen[seen.length - 1]
  function open(i: number) {
    if (i === pack) return
    const visits = [...seen.filter((index) => index !== i), i]
    mark(visits)
    remember(progressKey, visits.join(','))
    chime('deal')
  }
  const cards = pool.slice(pack * PACK_SIZE, (pack + 1) * PACK_SIZE)
  const next = Array.from({ length: SEALED_PACKS }, (_, i) => (pack + i + 1) % SEALED_PACKS).find(
    (i) => !seen.includes(i),
  )
  return (
    <main className="sealed">
      <header className="sealed-head">
        <div>
          <span>Sealed · {pool.length} cards</span>
          <h1>Your packs</h1>
        </div>
        <p>All six packs are yours. Inspect any card or start building with the whole pool.</p>
        <button className="btn primary" onClick={build}>
          <Layers />
          Build deck
          <ArrowRight />
        </button>
      </header>
      <div className="sealed-packs" role="group" aria-label="Your six packs">
        {Array.from({ length: SEALED_PACKS }, (_, i) => (
          <button
            key={i}
            aria-pressed={pack === i}
            aria-label={'Pack ' + (i + 1) + (seen.includes(i) ? ', viewed' : '')}
            onClick={() => open(i)}
          >
            {seen.includes(i) ? (
              <Art card={pool[i * PACK_SIZE]} />
            ) : (
              <i className="print-back" aria-hidden="true" />
            )}
            <span>
              <small>Pack </small>
              {i + 1}
            </span>
            {seen.includes(i) && <Check aria-hidden="true" />}
          </button>
        ))}
      </div>
      <div className="sealed-index">
        <span role="status">
          Pack {pack + 1} of {SEALED_PACKS} · {cards.length} cards
        </span>
        {next != null ? (
          <button className="link" onClick={() => open(next)}>
            Next pack <ChevronRight size={16} />
          </button>
        ) : (
          <span>
            <Check size={16} /> All packs viewed
          </span>
        )}
      </div>
      <div className="sealed-spread" key={pack}>
        {cards.map((card, i) => (
          <button
            key={i}
            style={{ '--index': i } as CSSProperties}
            onClick={() => inspect(card)}
            aria-label={'Inspect ' + card.name + ' · ' + card.rarity}
          >
            <CardFace card={card} />
          </button>
        ))}
      </div>
    </main>
  )
}
