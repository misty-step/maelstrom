import { useState } from 'react'
import { Copy } from 'lucide-react'
import { basic } from './edition'
import { SCHOOLS, type World } from './world'
import type { View } from './engine'
import { colorName } from './colors'

export function decklist(world: World, ids: string[]) {
  const catalog = new Map([...world.cards, ...SCHOOLS.map((s) => basic(world, s))].map((c) => [c.id, c]))
  const counts = new Map<string, number>()
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  return [...counts]
    .flatMap(([id, count]) => {
      const card = catalog.get(id)
      return card ? [{ card, count }] : []
    })
    .sort((a, b) => (a.card.cost || 99) - (b.card.cost || 99) || a.card.name.localeCompare(b.card.name))
}

export function ChampionDeck({ v }: { v: View }) {
  const [copied, setCopied] = useState(false)
  if (v.stage !== 'complete' || !v.world || !v.winningDeck?.length) return null
  const list = decklist(v.world, v.winningDeck)
  const deck = list.map(({ count, card }) => count + ' ' + card.name).join('\n')
  return (
    <details className="victor-deck">
      <summary>Champion’s deck · {v.winningDeck.length} cards</summary>
      <ol>
        {list.map(({ card, count }) => (
          <li key={card.id}>
            <b>{count}</b> {card.name} <span>{card.cost || colorName(card.school)}</span>
          </li>
        ))}
      </ol>
      <button
        className="link"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(deck)
            setCopied(true)
          } catch {
            window.prompt('Copy deck', deck)
          }
        }}
      >
        <Copy size={15} />
        {copied ? 'Copied' : 'Copy deck'}
      </button>
    </details>
  )
}
