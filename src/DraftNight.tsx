import { useContext, useMemo, useState, type CSSProperties } from 'react'
import { ArrowRight, ChevronRight, Crown } from 'lucide-react'
import { Art, PreviewArt, CardContext, Detail, Modal, SchoolIcon, Sigil, hues } from './ui'
import { cardLinks, manaCurve, manaDemand } from './draftAnalysis'
import { showcase } from './edition'
import type { Card, World } from './world'
import type { View } from './engine'

function Curve({ cards, candidate }: { cards: Card[]; candidate?: Card }) {
  const bins = manaCurve(cards, candidate)
  const scale = Math.max(3, ...bins.map((bin) => bin.creatures + bin.spells + Number(bin.added)))
  return (
    <span
      className="night-curve"
      role="img"
      aria-label={
        'Mana curve. ' +
        bins
          .map(
            ({ cost, creatures, spells, added }) =>
              cost +
              ' mana, ' +
              creatures +
              ' creatures, ' +
              spells +
              ' other spells' +
              (added ? ', plus this pick' : ''),
          )
          .join('. ')
      }
    >
      {bins.map(({ cost, creatures, spells, added }) => (
        <span key={cost} className={added ? 'would-add' : ''}>
          <b>
            {creatures + spells || (added ? '' : '–')}
            {added && <sup>+1</sup>}
          </b>
          <span className="mana-stack">
            <i style={{ height: (100 * creatures) / scale + '%' }} />
            <i style={{ height: (100 * spells) / scale + '%' }} />
            {added && <i style={{ height: 100 / scale + '%' }} />}
          </span>
          {cost}
        </span>
      ))}
    </span>
  )
}

type AnalysisProps = {
  cards: Card[]
  modern: boolean
  candidate?: Card
  draft?: boolean
}

export function DraftLens({ cards, modern, candidate, draft }: AnalysisProps) {
  const [open, setOpen] = useState(false)
  const [focus, inspect] = useState<Card | null>(null)
  const [expanded, expand] = useState(false)
  const families = useContext(CardContext).world?.design?.families
  const links = useMemo(
    () => cardLinks(cards, modern, candidate, families),
    [cards, modern, candidate, families],
  )
  const examples = expanded ? links : links.slice(0, 6)
  const first = examples[0]
  const partner = candidate && first && (first.first.id === candidate.id ? first.second : first.first)
  const creatures = cards.filter((c) => c.kind === 'creature')
  const early = creatures.filter((c) => c.cost <= 2).length
  const count = links.length + (links.length === 1 ? ' synergy' : ' synergies')
  const hint = partner
    ? 'With ' + partner.name
    : links.length
      ? count
      : early + (early === 1 ? ' early creature' : ' early creatures')
  const title = draft ? 'Your picks' : 'In your deck'
  const show = (card: Card) => (
    <button onClick={() => inspect(card)}>
      <span className="mini">
        <PreviewArt card={card} />
      </span>
      {card.name}
    </button>
  )
  return (
    <>
      <button
        type="button"
        className="draft-lens"
        aria-haspopup="dialog"
        onClick={() => {
          expand(false)
          setOpen(true)
        }}
        aria-label={
          'Mana curve and synergies · ' +
          title +
          (candidate ? ' with ' + candidate.name : '') +
          ' · ' +
          count
        }
      >
        <Curve cards={cards} candidate={candidate} />
        <span className="lens-caption">
          <span>
            Mana curve <ChevronRight size={14} />
          </span>
          <small>{hint}</small>
        </span>
      </button>
      {open && (
        <Modal title="Mana curve & synergies" close={() => setOpen(false)}>
          <section className="curve-details">
            <h3>
              {title} · {cards.length}
            </h3>
            {candidate && <p className="gold">+1 previews {candidate.name}</p>}
            <Curve cards={cards} candidate={candidate} />
            <div className="curve-key">
              <span>{creatures.length} creatures</span>
              <span>{cards.length - creatures.length} other spells</span>
            </div>
            <p>
              {early} {early === 1 ? 'creature costs' : 'creatures cost'} 2 mana or less.
            </p>
            {modern && (
              <>
                <h3>Colored mana symbols</h3>
                <div className="land-counts">
                  {manaDemand(cards, candidate).map(({ school, symbols, added }) => (
                    <span key={school}>
                      <SchoolIcon school={school} /> {symbols}
                      {added > 0 && <b className="gold">+{added}</b>}
                    </span>
                  ))}
                </div>
              </>
            )}
            <h3>{candidate ? 'With this pick' : 'Playing together'}</h3>
            {!links.length && (
              <p className="muted">
                {cards.length === 0
                  ? 'Pick a card to start looking for combinations.'
                  : candidate
                    ? 'No direct interaction found with your picks.'
                    : 'No direct interactions found yet.'}
              </p>
            )}
            {examples.map(({ first, second, reason }) => (
              <div className="card-link" key={first.id + ':' + second.id}>
                <div>
                  {show(first)}
                  <ArrowRight size={15} />
                  {show(second)}
                </div>
                <p>{reason}</p>
              </div>
            ))}
            {links.length > examples.length && (
              <button className="link" onClick={() => expand(true)}>
                See all {count}
              </button>
            )}
          </section>
          {focus && <Detail card={focus} close={() => inspect(null)} />}
        </Modal>
      )}
    </>
  )
}

// Use only printed cards actually present in the finished winner's deck.
// Older snapshots without a deck can still celebrate with the edition cover.
function ChampionSeal({ world, ids }: { world: World; ids?: string[] }) {
  const rarity = { mythic: 4, rare: 3, uncommon: 2, common: 1 }
  const pool = world.cards
    .filter((card) => ids?.includes(card.id))
    .sort((a, b) => rarity[b.rarity] - rarity[a.rarity])
  const cards = pool.length >= 3 ? [pool[1], pool[0], pool[2]] : showcase(world)
  return (
    <div className="champion-seal" aria-hidden>
      {cards.map((card) => (
        <span
          key={card.id}
          className="champion-print"
          style={{ '--tint': hues[card.school] } as CSSProperties}
        >
          <Art card={card} />
        </span>
      ))}
      <span className="crown-ring">
        <Sigil size={134} />
        <Crown size={49} />
      </span>
      <div className="victory-sparks">
        {Array.from({ length: 40 }, (_, n) => (
          <i
            key={n}
            style={
              {
                '--angle': n * 137.5 + 'deg',
                '--reach': 80 + ((n * 43) % 185) + 'px',
                '--lag': (n % 9) * 55 + 'ms',
                '--tint': n % 2 ? '#ffe9ab' : hues[cards[n % 3].school],
              } as CSSProperties
            }
          />
        ))}
      </div>
    </div>
  )
}

export function Coronation({ v }: { v: View }) {
  const won = v.me === v.champion
  const champion = v.players.find((p) => p.id === v.champion)
  const victories = v.bracket.filter((match) => match.b && match.winner === v.champion).length
  return (
    <header className="coronation">
      <ChampionSeal world={v.world!} ids={v.winningDeck} />
      <div className="final-verdict">
        {won ? 'Victory' : v.players.length === 2 ? 'Defeat' : 'Tournament complete'}
      </div>
      <h1>{champion?.name}</h1>
      <p>Champion of {v.world!.name}</p>
      <small>
        {v.players.length} players · {victories} {victories === 1 ? 'duel won' : 'duels won'}
      </small>
    </header>
  )
}
