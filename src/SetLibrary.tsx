import { ruleNotation } from './manaCost'
import { reminders } from './reminders'
import { colors, colorName } from './colors'
import { memo, useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Crown, Search } from 'lucide-react'
import { cardType, legendary } from './edition'
import { ManaburnSelect } from './ManaburnSelect'
import { CardContext, CardFace, SchoolIcon, cardRules, costLabel, inkFor, keywordName } from './ui'
import { KEYWORDS, SCHOOLS, type Card, type Keyword, type School, type World } from './world'

export function SchoolGuide() {
  return (
    <div className="school-guide">
      <div className="school-key" aria-label="Five colors of mana">
        {SCHOOLS.map((school) => (
          <span key={school} style={{ color: inkFor(school) }}>
            <SchoolIcon school={school} size={17} />
            <b>{colorName(school)}</b>
          </span>
        ))}
      </div>
      <p>
        Each symbol costs one mana of its color. Pay the number with any mana, including colorless. Add 17
        basic lands to your 23 picks. Play one land per turn.
      </p>
    </div>
  )
}

const perPage = 12
const kinds = ['Creature', 'Reaction', 'Ritual', 'Artifact', 'Enchantment', 'Land']
const rarities = ['Common', 'Uncommon', 'Rare', 'Mythic']
// An exact query like Reach should find the creatures with that ability.
// Their reminder text also mentions Flying, which is a different ability.
const facets = new Set(
  [
    ...Object.values(colors),
    ...kinds,
    ...rarities,
    ...(Object.keys(KEYWORDS) as Keyword[]).flatMap((k) => [k, keywordName(k)]),
  ].map((w) => w.toLowerCase()),
)

// Index the public set once. A search or page change never fetches another snapshot.
export function indexSet(
  cards: Card[],
  modern: boolean,
  responses = true,
  factions?: string[],
  world?: World,
) {
  return cards
    .map((card, i) => {
      const kind = modern ? cardType(card) : card.kind === 'creature' ? 'Creature' : 'Spell'
      const type = modern && legendary(card) ? 'Legendary ' + kind : kind
      const cost = modern ? costLabel(card) : '{' + card.cost + '}'
      const rules = cardRules(card, modern, responses)
      const stats = card.kind === 'creature' ? card.power + ' power, ' + card.health + ' health' : ''
      return {
        card,
        kind,
        number: i + 1,
        label: ['Inspect ' + card.name, colorName(card.school), type, card.rarity, cost, stats, ruleNotation(rules)]
          .filter(Boolean)
          .join(', '),
        name: card.name.toLowerCase(),
        tags: [
          ...new Set((card.symbols?.length ? card.symbols : [card.school]).map((s) => colors[s])),
          ...reminders(card, world).map((r) => r.name),
          type,
          card.rarity,
          card.keyword,
          card.keyword && keywordName(card.keyword),
        ]
          .join(' ')
          .toLowerCase()
          .split(' '),
        text: [
          card.school,
          card.subtype,
          factions?.[SCHOOLS.indexOf(card.school)],
          type,
          card.rarity,
          card.keyword,
          rules,
          card.flavor,
        ]
          .join(' ')
          .toLowerCase(),
      }
    })
    .sort((a, b) => a.card.name.localeCompare(b.card.name))
}

type Entry = ReturnType<typeof indexSet>[number]
type Filters = { legends?: boolean; school: School | ''; kind: string; rarity: string }
const all: Filters = { legends: false, school: '', kind: '', rarity: '' }
// Filters live in the address so reload, back and a shared link keep the view.
const params = { school: 'color', kind: 'type', rarity: 'rarity', legends: 'legendary', query: 'q' } as const
export function readFilters(search: string) {
  const q = new URLSearchParams(search)
  const school = q.get(params.school) as School
  return {
    query: q.get(params.query) ?? '',
    filters: {
      legends: q.get(params.legends) === '1',
      school: SCHOOLS.includes(school) ? school : '',
      kind: q.get(params.kind) ?? '',
      rarity: q.get(params.rarity) ?? '',
    } as Filters,
  }
}
export function writeFilters(search: string, query: string, filters: Filters) {
  const q = new URLSearchParams(search)
  const set = (name: string, value: string) => (value ? q.set(name, value) : q.delete(name))
  set(params.query, query)
  set(params.school, filters.school)
  set(params.kind, filters.kind)
  set(params.rarity, filters.rarity)
  set(params.legends, filters.legends ? '1' : '')
  return q.size ? '?' + q : ''
}
const mechanic = (kind: string) => kind === 'tokens' || kind === 'signature' || kind.startsWith('family-')
export function browse(index: Entry[], search: string, filters: Filters, page: number) {
  const words = search.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const matches = index.filter(
    ({ card, kind, name, text, tags, number }) =>
      (!filters.legends || legendary(card)) &&
      (!filters.school || card.school === filters.school || card.symbols?.includes(filters.school)) &&
      (!filters.kind ||
        (filters.kind === 'signature'
          ? !!(card.signature || card.invocation)
          : filters.kind === 'tokens'
            ? (card.bell ?? 0) > 125
            : filters.kind.startsWith('family-')
              ? card.script?.rules.some(
                  (r) => r.family !== undefined && filters.kind === 'family-' + r.family,
                )
              : kind === filters.kind)) &&
      (!filters.rarity || card.rarity === filters.rarity) &&
      words.every((word) => {
        if (/^#\d+$/.test(word)) return number === Number(word.slice(1))
        if (name.includes(word)) return true
        return facets.has(word) ? tags.includes(word) : text.includes(word)
      }),
  )
  const count = matches.length
  const last = Math.max(0, Math.ceil(count / perPage) - 1)
  const current = Math.min(page, last)
  const start = current * perPage
  return { count, current, last, start, cards: matches.slice(start, start + perPage) }
}

interface Props {
  world: World
  inspect: (card: Card) => void
}

const Painting = memo(function Painting({ item, inspect }: { item: Entry; inspect: Props['inspect'] }) {
  return (
    <button className="set-painting" aria-label={item.label} onClick={() => inspect(item.card)}>
      <CardFace card={item.card} />
    </button>
  )
})

export function SetLibrary({ world, inspect }: Props) {
  const { modern, responses } = useContext(CardContext)
  const factions = world.design?.factions
  const families = world.design?.families
  const index = useMemo(
    () => indexSet(world.cards, modern, responses, factions, world),
    [world, modern, responses, factions],
  )
  const tokens = useMemo(
    () => indexSet(world.extras?.filter((c) => c.bell! > 125) ?? [], modern, responses),
    [world.extras, modern, responses],
  )
  const [initial] = useState(() => readFilters(globalThis.location?.search ?? ''))
  const [filters, setFilters] = useState(initial.filters)
  const [query, setQuery] = useState(initial.query)
  useEffect(() => {
    const url = location.pathname + writeFilters(location.search, query, filters) + location.hash
    if (url !== location.pathname + location.search + location.hash) history.replaceState(history.state, '', url)
  }, [query, filters])
  const [page, setPage] = useState(0)
  const anchor = useRef<HTMLDivElement>(null)
  const search = useDeferredValue(query)
  const { count, current, last, start, cards } = useMemo(
    () => browse(filters.kind === 'tokens' ? tokens : index, search, filters, page),
    [index, tokens, search, filters, page],
  )
  const filtered = !!(query || filters.legends || filters.school || filters.kind || filters.rarity)
  function filter(change: Partial<Filters>) {
    setFilters({ ...filters, ...change })
    setPage(0)
  }
  function reset() {
    setQuery('')
    filter(all)
  }
  function turn(next: number, fromBottom: boolean) {
    setPage(next)
    if (fromBottom) {
      anchor.current?.focus({ preventScroll: true })
      anchor.current?.scrollIntoView({ block: 'start' })
    }
  }
  const pager = (fromBottom: boolean) => (
    <div className="set-pager">
      <button
        aria-label="Previous page"
        disabled={current === 0}
        onClick={() => turn(current - 1, fromBottom)}
      >
        <ChevronLeft size={18} />
      </button>
      <span aria-live={fromBottom ? 'off' : 'polite'}>
        {count ? (
          <>
            {start + 1}–{start + cards.length} of {count}
          </>
        ) : (
          '0 cards'
        )}
      </span>
      <button
        aria-label="Next page"
        disabled={current === last}
        onClick={() => turn(current + 1, fromBottom)}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  )
  return (
    <section className="set-library" aria-label="Card gallery">
      <div className="set-heading" ref={anchor} tabIndex={-1}>
        <h3>Card gallery</h3>
        {pager(false)}
      </div>
      <div className="set-controls">
        <div className="set-lookup">
          <label className="set-search">
            <Search size={18} />
            <input
              type="search"
              aria-label="Search this set"
              placeholder="Search cards"
              title={factions ? 'Name, faction, ability or #001' : 'Name, color, ability or #001'}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(0)
              }}
            />
          </label>
          {modern && index.some(({ card }) => legendary(card)) && (
            <button
              className="set-legends"
              aria-pressed={!!filters.legends}
              onClick={() => filter({ legends: !filters.legends })}
            >
              <Crown size={17} aria-hidden /> Legendary
            </button>
          )}
        </div>
        <ManaburnSelect
          value={mechanic(filters.kind) ? '' : filters.kind}
          aria-label="Filter by card type"
          onValueChange={(kind) => filter({ kind })}
        >
          <option value="">All types</option>
          {(modern ? kinds : ['Creature', 'Spell']).map((kind) => (
            <option key={kind}>{kind}</option>
          ))}
        </ManaburnSelect>
        {(families?.length || world.mechanic || world.design?.commission) && (
          <ManaburnSelect
            value={mechanic(filters.kind) ? filters.kind : ''}
            aria-label="Filter by set mechanic or tokens"
            onValueChange={(kind) => filter({ kind })}
          >
            <option value="">All mechanics</option>
            {families?.length ? (
              families.map((family, i) => (
                <option key={i} value={'family-' + i}>
                  {family.name}
                </option>
              ))
            ) : (
              <option value="signature">{world.ruleName} creatures</option>
            )}
            {world.design?.commission && tokens.length > 0 && (
              <option value="tokens">Tokens · {tokens.length}</option>
            )}
          </ManaburnSelect>
        )}
        <ManaburnSelect
          value={filters.rarity}
          aria-label="Filter by rarity"
          onValueChange={(rarity) => filter({ rarity })}
        >
          <option value="">All rarities</option>
          {rarities.map((r) => (
            <option key={r} value={r.toLowerCase()}>
              {r}
            </option>
          ))}
        </ManaburnSelect>
      </div>
      <div
        className={'set-schools' + (factions ? ' by-faction' : '')}
        role="group"
        aria-label="Filter by color"
      >
        <button aria-pressed={!filters.school} onClick={() => filter({ school: '' })}>
          All
        </button>
        {SCHOOLS.map((school, i) => (
          <button
            key={school}
            aria-pressed={filters.school === school}
            onClick={() => filter({ school: filters.school === school ? '' : school })}
            style={{ color: inkFor(school) }}
          >
            <span>
              <SchoolIcon school={school} size={16} /> {colorName(school)}
            </span>
            {factions?.[i] && <small>{factions[i]}</small>}
          </button>
        ))}
        <button className="set-reset" disabled={!filtered} onClick={reset}>
          Clear filters
        </button>
      </div>
      {count ? (
        <div className="set-grid" aria-busy={query !== search}>
          {cards.map((item) => (
            <Painting key={item.card.id} item={item} inspect={inspect} />
          ))}
        </div>
      ) : (
        <p className="set-empty">No cards match. Try another name or clear your filters.</p>
      )}
      {last > 0 && pager(true)}
    </section>
  )
}
