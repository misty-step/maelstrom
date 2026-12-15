// Draft-only model. Card prose and art have no authority over picks or play.
export const schools = { E: 'Ember', T: 'Tide', B: 'Bloom', D: 'Dusk', A: 'Dawn' }
export const guilds = {
  ET: [
    'The second bell',
    'Cast two cheap spells in the same turn. Sometimes the strongest turn starts with a spell you chose to keep yesterday.',
    'Pocket the Rain',
    'Wick Acrobat',
    'Flicker Juggler',
    'Make them use a trick on your turn. Their count starts over when the turn changes.',
  ],
  EB: [
    'Tomorrow on credit',
    'Save Hours for the first main phase. Land a huge creature early, then spend the next turn protecting it.',
    'Borrow Soil',
    'Escrow Beetle',
    'Redglass Leviathan',
    'Return the expensive threat to hand after the Hours expire. The lands alone may not be enough.',
  ],
  ED: [
    'The breakage business',
    'Turn one sale into two triggers. Break an Hour in combat, then sacrifice something else on their turn to collect twice.',
    'Doomsday Appraiser',
    'The Buyback',
    'Kiln Runner',
    'Remove the collector before the first payment. A spent Hour never comes back.',
  ],
  EA: [
    'Three in the street',
    'Put three bodies into combat. Tiny workers can carry the whole team over a larger blocker.',
    'Receipt Folder',
    'Cinder Usher',
    'Buy the Applause',
    'Trim the third attacker before attacks. After declaration, taking one away is too late.',
  ],
  TB: [
    'Glass gardens',
    'Hold an Hour through your end step for value. Use it for a large spell tomorrow, or spend it tonight to save a creature.',
    'Bottle Diver',
    'Lockgate Turtle',
    'Read the Runoff',
    'Force a rescue before their end step, when their last Hour is worth a card.',
  ],
  TD: [
    'Drowned records',
    'Stock your graveyard with options. Reuse a cheap spell or creature and turn the withdrawal into a flying attacker.',
    'Canal Listener',
    'Names for Sale',
    'Tomorrow’s Witness',
    'Keep up pressure so the archivist has no spare turn to retrieve an answer.',
  ],
  TA: [
    'The late show',
    'Leave mana open. Save a valuable creature, redeploy it on their turn, then win above the stalls.',
    'Bellhop',
    'Gilded Glider',
    'Doorway Angel',
    'Offer a harmless attack first. Commit the real threat after the rescue spell.',
  ],
  BD: [
    'Living inheritance',
    'Trade away bodies while keeping their power on the field. Each spare creature is also an insurance policy.',
    'Seed-Money Mouse',
    'Bridgevine Stag',
    'Hollow Auctioneer',
    'Remove the heir while Bequeath is waiting to resolve, or exile the donor instead.',
  ],
  BA: [
    'The graft parade',
    'Spread counters for a wide attack or move them all onto one evasive threat. Switch plans after blocks.',
    'Bellboy of Brass',
    'Plum-Stall Keeper',
    'The Long Graft',
    'Hold removal until the transfer is announced. Losing either endpoint stops it.',
  ],
  DA: [
    'Paper afterlife',
    'Fold a small army. Moths race in the air, trade to drain life, or pay a sacrifice cost before they disappear.',
    'Receipt Folder',
    'Moth Undertaker',
    'Graveyard Shift',
    'Return the tokens to hand to erase them without a death. Save exile for a payoff.',
  ],
}
export const pairs = Object.keys(guilds)
export function parseSheets(sheets) {
  const cards = []
  for (const [i, school] of [...Object.keys(schools), 'token'].entries()) {
    const lines = sheets[i].trim().split(/\r?\n/)
    if (lines.length !== (i === 5 ? 3 : 25)) throw Error('Bad sheet ' + school)
    for (const [slot, line] of lines.entries()) {
      const [name, cost, type, stats, text, tags, scene, flavor] = line.split('|')
      const rarity =
        i === 5
          ? 'Token'
          : slot === 24
            ? 'Basic'
            : slot < 12
              ? 'Common'
              : slot < 18 || slot >= 22
                ? 'Uncommon'
                : slot === 21
                  ? 'Mythic'
                  : 'Rare'
      const colors = [...new Set(cost.replace(/[0-9]/g, ''))].join('') || (i === 5 ? '' : school)
      const mv = Array.from(cost, (c) => Number(c) || 1).reduce((a, b) => a + b, 0)
      const lanes = tags.split(' ').filter((x) => pairs.includes(x))
      if (
        !name ||
        !flavor ||
        !text ||
        !scene ||
        (mv && !lanes.length) ||
        lanes.some((l) => ![...colors].every((k) => l.includes(k)))
      )
        throw Error('Bad design: ' + line)
      cards.push({
        id: cards.length + 1,
        name,
        cost,
        colors,
        mv,
        type,
        stats,
        text,
        lanes,
        scene,
        flavor,
        rarity,
        creature: stats !== '-',
      })
    }
  }
  return cards
}
export function random(seed) {
  return () => {
    let n = (seed = (seed + 0x6d2b79f5) | 0)
    n = Math.imul(n ^ (n >>> 15), n | 1)
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61)
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296
  }
}
export function mix(list, rng) {
  const a = list.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
const byRank = new WeakMap()
export function deal(set, rng) {
  if (!byRank.has(set)) {
    const sheet = {}
    for (const c of set) (sheet[c.rarity] ??= []).push(c)
    byRank.set(set, sheet)
  }
  const sheet = byRank.get(set)
  const high = sheet[rng() < 0.125 ? 'Mythic' : 'Rare']
  const order = mix(sheet.Common, rng),
    chosen = [],
    seen = {}
  for (const c of order)
    if (!seen[c.colors]) {
      seen[c.colors] = 1
      chosen.push(c)
    }
  for (const c of order) {
    if (chosen.length === 11) break
    if (!chosen.includes(c) && seen[c.colors] < 4) {
      seen[c.colors]++
      chosen.push(c)
    }
  }
  return [
    high[Math.floor(rng() * high.length)],
    ...mix(sheet.Uncommon, rng).slice(0, 3),
    ...mix(chosen, rng),
  ]
}
export const fits = (card, lane) => [...card.colors].every((k) => lane.includes(k))
export function ratings(pool) {
  const weight = { E: 0, T: 0, B: 0, D: 0, A: 0 },
    score = Object.fromEntries(pairs.map((k) => [k, 0]))
  for (const c of pool) {
    if (c.colors.length === 1) weight[c.colors]++
    for (const k of c.lanes) score[k] += c.colors.length === 2 ? 2.3 : 0.42
  }
  return pairs.map((k) => [k, weight[k[0]] + weight[k[1]] + score[k]]).sort((a, b) => b[1] - a[1])
}
const interaction = new Set([
  'Throw a Spark',
  'Shatter the Clock',
  'Ferry Back',
  'Cancel the Sale',
  'Pollen Duel',
  'Cut the Thread',
  'Unmake the Guest',
  'Close the Gate',
  'Keep the Peace',
  'Rest in Pieces',
  'Foreclose',
])
const premium = { Common: 0, Uncommon: 0.48, Rare: 1.12, Mythic: 1.4 }
function quality(c) {
  return (
    premium[c.rarity] +
    (interaction.has(c.name) ? 0.79 : 0) +
    (c.creature ? 0.49 : 0) +
    (c.mv <= 3 ? 0.32 : 0)
  )
}
// Other seats read only their own pool and the current pack. Noise breaks ties
// and keeps equally plausible picks from collapsing into one universal order.
export function choose(pack, pool, rng) {
  const ranked = ratings(pool),
    commit = Math.min(1, pool.length / 10)
  // Sample equal options. A fixed order previously favored the first school in the list.
  const tied = ranked.filter(([, s]) => Math.abs(s - ranked[0][1]) < 1e-8)
  const lean = tied[Math.floor(rng() * tied.length)][0]
  const early = pool.filter((c) => c.creature && c.mv <= 2 && fits(c, lean)).length
  const finish = pool.filter((c) => c.creature && c.mv >= 5 && fits(c, lean)).length
  let best = -Infinity,
    at = 0
  for (let i = 0; i < pack.length; i++) {
    const c = pack[i]
    const pull = ranked.find(([lane]) => fits(c, lane))[1]
    const need =
      c.creature && fits(c, lean)
        ? c.mv <= 2 && early < 5
          ? 0.45
          : c.mv >= 5 && finish < 2
            ? 0.85
            : 0
        : 0
    const score =
      quality(c) +
      commit * need +
      commit *
        ((fits(c, lean) ? 1.45 : 0) +
          (c.lanes.includes(lean) ? 0.85 : 0) +
          (1.2 * pull) / (ranked[0][1] || 1)) +
      (c.colors.length > 1 ? (c.lanes.includes(lean) && pool.length ? 1.3 : -0.6) : 0) +
      rng() * 1.5
    if (score > best) {
      best = score
      at = i
    }
  }
  return at
}
export function table(set, seed) {
  const rng = random(seed),
    seatRng = random(seed ^ 0x56bb157)
  const pools = Array.from({ length: 8 }, () => [])
  const open = () => pools.map(() => deal(set, rng))
  let packs = open(),
    n = 0
  return {
    pools,
    get count() {
      return n
    },
    get pack() {
      return packs[0]
    },
    pick(index) {
      if (!Number.isInteger(index) || !packs[0][index]) throw Error('No such pick')
      const seats = packs.map((p, i) => (i === 0 ? index : choose(p, pools[i], seatRng)))
      for (let i = 0; i < 8; i++) pools[i].push(packs[i].splice(seats[i], 1)[0])
      const step = n >= 15 && n < 30 ? -1 : 1
      n++
      if (n % 15 === 0) {
        if (n < 45) packs = open()
      } else packs = packs.map((_, i) => packs[(i + 8 + step) % 8])
    },
  }
}
export function buildDeck(pool) {
  // Select the pair that can actually field a full deck, before tuning its plan.
  const ranking = ratings(pool)
  const lane = ranking.find(([k]) => pool.filter((c) => fits(c, k)).length >= 23)?.[0] || ranking[0][0]
  const mark = pool.map((card, i) => ({
    card,
    i,
    score: quality(card) + (card.lanes.includes(lane) ? 0.7 : 0) + (fits(card, lane) ? 10 : 0),
  }))
  mark.sort((a, b) => b.score - a.score)
  const main = []
  const take = (predicate, limit) => {
    for (const { card, i } of mark) {
      if (!limit || main.length === 23) break
      if (!main.includes(i) && predicate(card)) {
        main.push(i)
        limit--
      }
    }
  }
  take((c) => fits(c, lane) && c.creature && c.mv <= 2, 5)
  take((c) => fits(c, lane) && interaction.has(c.name), 3)
  take((c) => fits(c, lane) && c.creature && c.mv >= 4, 3)
  take((c) => fits(c, lane) && c.creature, Math.max(0, 14 - main.filter((i) => pool[i].creature).length))
  take(() => true, 23)
  return { lane, main }
}
export function mana(spells) {
  const lands = Object.fromEntries(Object.keys(schools).map((k) => [k, 0]))
  const demand = { ...lands }
  for (const c of spells) for (const k of c.cost) if (k in lands) demand[k] += c.mv < 3 ? 1.45 : 1
  for (let i = 0; i < 17; i++) {
    const k = Object.keys(lands).sort(
      (a, b) => demand[b] / (lands[b] + 0.5) - demand[a] / (lands[a] + 0.5),
    )[0]
    lands[k]++
  }
  return lands
}
