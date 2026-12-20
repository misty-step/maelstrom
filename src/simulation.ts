import { beginBell, best } from './bell'
import type { Beat, Group, Item, Option } from './bell/model'
import { Game, shuffle } from './bell/runtime'
import { decision, settle } from './bell/turn'
import { autoLands, basic, minimumSources, symbolsOf } from './edition'
import { completeEdition } from './editionSlots'
import { act, createRoom, joinRoom } from './engine'
import { draftChoice, recommend } from './strategy'
import { DraftEvidence, type FamilyHit } from './draftEvidence'
import { SCHOOLS, type World } from './world'

// One independently seeded draft supplies two rounds of four pairings. Play
// each pairing twice with the play/draw seats reversed and the same opening
// decks. Use a fresh PRNG per stream so longer games don't shift later trials.
const perDraft = 16
export function stream(seed: number) {
  seed >>>= 0
  return () => {
    // SplitMix32 output, never the raw state. Seeding each matchup from
    // consecutive raw LCG states gives every game a shifted copy of one shuffle.
    seed = (seed + 0x9e3779b9) >>> 0
    let z = Math.imul(seed ^ (seed >>> 16), 0x21f0aaad)
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97)
    return ((z ^ (z >>> 15)) >>> 0) / 2 ** 32
  }
}

const round = (n: number) => Math.round(n * 1000) / 1000
const ratio = (n: number, total: number) => (total ? round(n / total) : null)
const letter = (s: string) => 'ETBDA'[SCHOOLS.findIndex((school) => school === s)]
const lanes = SCHOOLS.flatMap((s, i) => SCHOOLS.slice(i + 1).map((t) => letter(s) + letter(t)))

// Games within a pod share decks. Estimate sampling error by independent
// draft, not by game, and withhold the estimate until eight pods contribute.
class Results {
  pods = new Map<number, { wins: number; games: number }>()
  games = 0
  wins = 0
  add(pod: number, won: boolean | 0.5) {
    const cluster = this.pods.get(pod) ?? { wins: 0, games: 0 }
    this.games++
    cluster.games++
    this.wins += Number(won)
    cluster.wins += Number(won)
    this.pods.set(pod, cluster)
  }
  report() {
    const { wins, games, pods } = this
    const n = pods.size
    const residual = Array.from(pods.values()).reduce(
      (sum, p) => sum + (p.wins - (p.games * wins) / games) ** 2,
      0,
    )
    const draftSE = n < 8 ? null : round(Math.sqrt((n * residual) / (n - 1)) / games)
    return { games, wins, rate: ratio(wins, games), drafts: n, draftSE }
  }
}

export function draft(world: World, seed: number, evidence: DraftEvidence) {
  const player = (i: number) => ({ id: String(i), name: 'Seat ' + i })
  const byId = new Map(world.cards.map((c) => [c.id, c]))
  const room = createRoom('TEST', player(0), false, seed)
  for (let i = 1; i < 8; i++) joinRoom(room, player(i))
  act(room, '0', { type: 'start' }, world)
  const pools = room.players.map(() => [] as World['cards'])
  for (let pick = 0; pick < 45; pick++)
    for (const [i, seat] of room.players.entries()) {
      const pack = seat.pack.map((id) => byId.get(id)!)
      const index = draftChoice(pack, pools[i], world.rule, room.edition, world.mechanic)
      if (pick % 15 === 0)
        evidence.opening(pack, pools[i], pools[(i + 1) % pools.length], index, room.edition)
      act(room, seat.id, { type: 'pick', index })
      pools[i].push(pack[index])
    }
  if (room.stage !== 'build') throw Error('Draft did not reach deck construction')
  return pools.map((pool, i) => {
    const picks = recommend(pool, world.rule, 23, world.mechanic).map((j) => pool[j])
    const sources = autoLands(picks)
    if (picks.length !== 23 || sources.length !== 17)
      throw Error('Deck does not have 23 spells and 17 lands')
    const lands = SCHOOLS.map((s) => ({ s, count: sources.filter((l) => l === s).length }))
    const lowSources = lands.some(
      ({ s, count }) =>
        count <
        minimumSources(
          picks.filter((c) => symbolsOf(c, s)),
          s,
        ),
    )
    const schools = lands.filter((l) => l.count).length
    const primary = lands
      .filter((l) => l.count)
      .sort((a, b) => b.count - a.count)
      .slice(0, 2)
    const lane = SCHOOLS.filter((s) => primary.some((l) => l.s === s))
      .map(letter)
      .join('')
    const deck = picks.concat(sources.map((s) => basic(world, s)))
    return {
      ...player(i),
      deck,
      lane,
      pool,
      picks,
      lowSources,
      schools,
      slots: new Set(picks.map((c) => c.bell!)),
    }
  })
}

// Observe actual committed events even during automatic phase advancement.
// Game, decision and settle are the same resolver and choices used by stepBellBot.
class Match extends Game {
  casts = new Map<string, number[]>()
  familyHits: FamilyHit[] = []
  menus: {
    seat: string
    rewards: Set<string>
    slots: Set<number>
    chosen: string
    chosenSlot?: number
  }[] = []
  reached = new Set<string>()
  early = new Set<string>()
  events = 0
  responses = 0
  forks = 0
  actions = 0
  peakTriggers = 0
  scriptTriggers = 0
  scriptActivations = 0
  scriptResolutions = 0
  choices = 0
  alternatives = 0
  override record(beat: Beat) {
    if (++this.events > 6000) throw Error('Event limit exceeded')
    if (beat.kind === 'ability' && this.card(beat.n).script) this.scriptActivations++
    if (beat.kind === 'enter' && beat.n < 125 && beat.n % 25 !== 0 && this.isLand({ id: beat.id, n: beat.n, owner: beat.seat })) {
      const slots = this.casts.get(beat.seat) ?? []
      slots.push(beat.n)
      this.casts.set(beat.seat, slots)
    }
    if (beat.kind === 'cast' && beat.payment) {
      const slots = this.casts.get(beat.seat) ?? []
      slots.push(beat.n)
      this.casts.set(beat.seat, slots)
      if (this.d.turn <= 6) this.early.add(beat.seat)
      if (this.d.stack.length) this.responses++
    }
    super.record(beat)
  }
  override finish(item: Item) {
    // Count branches reaching resolution, including an effect that loses
    // its last target. A cast alone cannot establish use of a death trigger.
    if (item.mode === 'script' && item.data) {
      this.scriptResolutions++
      this.reached.add([item.source.n, ...item.data].join('/'))
    }
    super.finish(item)
  }
  override queue(group: Group, opt: Option) {
    if (opt.mode === 'script') {
      this.scriptTriggers++
      if (this.world.design?.families)
        this.peakTriggers = Math.max(
          this.peakTriggers,
          1 + this.d.stack.filter((i) => i.kind === 'trigger').length,
        )
      const slot = group.source.n
      const family = this.card(slot).script?.rules[Number(opt.data?.[0])]?.family
      if (family !== undefined) this.familyHits.push({ family, slot, controller: group.controller })
    }
    if (opt.mode === 'world-law') {
      // A trigger can be forced. Count each reward type and printed slot at
      // most once per menu, even when several copies of a creature are in play.
      const reward = (o: Option) => o.data?.[0] ?? this.world.bellLaw!.reward
      const issuer = (o: Option) => (o.data?.[1] ? this.unit(o.data[1])?.n : undefined)
      const slots = new Set<number>()
      for (const o of group.opts) {
        const slot = issuer(o)
        if (slot) slots.add(slot)
      }
      this.menus.push({
        seat: group.controller,
        rewards: new Set(group.opts.map(reward)),
        slots,
        chosen: reward(opt),
        chosenSlot: issuer(opt),
      })
      if (group.opts.length > 1) this.choices++
      if (opt.data?.[1]) this.alternatives++
    }
    super.queue(group, opt)
  }
  play() {
    while (!this.d.winner) {
      if (++this.actions > 2500 || this.d.turn > 120) throw Error('Game limit exceeded')
      const legal = decision(this)
      // Count different sources of spells or activated abilities. Extra
      // payment plans, pass buttons and repeated target menus don't qualify.
      let source: string | undefined
      for (const move of legal) {
        if (move.kind !== 'cast' && move.kind !== 'activate') continue
        if (source && source !== move.source) {
          this.forks++
          break
        }
        source = move.source
      }
      legal[best(legal)].go()
      settle(this)
    }
    return this.d.winner
  }
}

type Seat = ReturnType<typeof draft>[number]
export function deal(world: World, a: Seat, b: Seat, seed: number, reverse: boolean) {
  const d = beginBell(a, b, world, stream(seed))
  if (reverse) {
    d.sides.reverse()
    d.active = d.priority = b.id
    d.log = [b.name + ' plays first.']
  }
  return new Match(d, world)
}

function replayDeal(a: Seat, b: Seat, seed: number, reverse: boolean) {
  return (variant: World) => {
    const replay = deal(variant, a, b, seed, reverse)
    replay.play()
    return replay.familyHits
  }
}

// Optional offline observations. Keep the verbose individual deals and
// card records out of the live editor's context and the player's room.
export type TrialGame = {
  pod: number
  draftSeed: number
  gameSeed: number
  first: string
  second: string
  winner: 'first' | 'second' | 'draw'
}
export type TrialCard = {
  slot: number
  picked: number
  decks: number
  casts: number
  games: number
  wins: number
}
export function simulate(
  world: World,
  games: number,
  seed: number,
  trial?: { games: TrialGame[]; cards: TrialCard[] },
) {
  if (!Number.isInteger(games) || games < 1 || games > 10000) throw Error('Choose 1 to 10000 games')
  if (!Number.isSafeInteger(seed)) throw Error('Use an integer seed')
  if (!completeEdition(world)) throw Error('Simulation needs an authored edition with 120 distinct slots')
  const cards = new Map(
    world.cards.map((c) => [
      c.bell!,
      { slot: c.bell!, picked: 0, decks: 0, casts: 0, games: 0, wins: 0 },
    ]),
  )
  const pairs = new Map(
    lanes.map((lane) => {
      const commons = world.cards.filter(
        (c) =>
          c.rarity === 'common' &&
          lane.includes(letter(c.school)) &&
          c.symbols?.every((s) => lane.includes(letter(s))),
      )
      const support = new Set(commons.filter((c) => c.lanes?.includes(lane)).map((c) => c.bell!))
      return [
        lane,
        {
          decks: 0,
          record: new Results(),
          early: commons.filter((c) => c.cost <= 2 && c.kind === 'creature').length,
          support,
          seen: new Set<number>(),
          taggedCasts: 0,
          taggedGames: 0,
          lawGames: 0,
          choiceGames: 0,
        },
      ]
    }),
  )
  const evidence = new DraftEvidence(world)
  const first = new Results()
  // Pair records can conceal a color that struggles across several partners.
  // Only count matchups where one deck has that color among its two main lands.
  const colors = SCHOOLS.map((school) => ({ school, code: letter(school), record: new Results() }))
  const random = stream(seed)
  const nextSeed = () => Math.floor(random() * 2 ** 32)
  const law = {
    triggers: 0,
    games: 0,
    choices: 0,
    alternatives: 0,
    choiceGames: 0,
    variedGames: 0,
    commonChoiceGames: 0,
    bothPlayersGames: 0,
  }
  const rewards = new Map<string, { reward: string; offered: number; chosen: number }>()
  const issuers = new Map<number, { slot: number; reward: string; offered: number; chosen: number }>()
  for (const card of world.cards)
    if (card.invocation)
      issuers.set(card.bell!, { slot: card.bell!, reward: card.invocation, offered: 0, chosen: 0 })
  const reached = new Set<string>()
  const abilities = { triggersQueued: 0, activations: 0, resolutionAttempts: 0 }
  const decks = { total: 0, splash: 0, lowSources: 0, fewerThanSixEarlyCreatures: 0 }
  const turns: number[] = []
  const peaks: number[] = []
  const failures: { game: number; draftSeed: number; reason: string }[] = []
  let drafts = 0,
    draws = 0,
    actions = 0,
    forks = 0,
    responses = 0,
    slow = 0,
    mono = 0
  for (let start = 0; start < games; start += perDraft) {
    const draftSeed = nextSeed()
    const order = stream(nextSeed())
    const deals = Array.from({ length: perDraft / 2 }, nextSeed)
    const failed = (game: number, error: unknown, state = '') => {
      if (failures.length < 5)
        failures.push({
          game,
          draftSeed,
          reason: (error instanceof Error ? error.message : 'Unknown error') + state,
        })
    }
    let seats: ReturnType<typeof draft>
    try {
      seats = draft(world, draftSeed, evidence)
    } catch (error) {
      failed(start + 1, error)
      continue
    }
    drafts++
    shuffle(seats, order)
    for (const seat of seats) {
      decks.total++
      decks.splash += Number(seat.schools > 2)
      decks.lowSources += Number(seat.lowSources)
      decks.fewerThanSixEarlyCreatures += Number(
        seat.picks.filter((c) => c.kind === 'creature' && c.cost <= 2).length < 6,
      )
      const stats = pairs.get(seat.lane)
      if (stats) stats.decks++
      else mono++
      for (const card of seat.pool) cards.get(card.bell!)!.picked++
      for (const n of seat.slots) cards.get(n)!.decks++
    }
    for (let i = 0; i < perDraft && i + start < games; i++) {
      const match = Math.floor(i / 2)
      const a = seats[match % 4]
      const b = seats[4 + ((match + Math.floor(match / 4)) % 4)]
      let g: Match | undefined
      try {
        const reverse = !!(i % 2)
        g = deal(world, a, b, deals[match], reverse)
        const d = g.d
        const winner = g.play()
        evidence.played(g.familyHits, a, b, replayDeal(a, b, deals[match], reverse))
        for (const { code, record } of colors) {
          const inA = a.lane.includes(code)
          if (inA === b.lane.includes(code)) continue
          record.add(start, winner === 'draw' ? 0.5 : winner === (inA ? a.id : b.id))
        }
        if (trial)
          trial.games.push({
            pod: start / perDraft,
            draftSeed,
            gameSeed: deals[match],
            first: reverse ? b.lane : a.lane,
            second: reverse ? a.lane : b.lane,
            winner: winner === 'draw' ? 'draw' : d.sides[0].id === winner ? 'first' : 'second',
          })
        first.add(start, d.sides[0].id === winner)
        draws += Number(winner === 'draw')
        turns.push(d.turn)
        peaks.push(g.peakTriggers)
        actions += g.actions
        forks += g.forks
        responses += g.responses
        slow += 2 - g.early.size
        for (const branch of g.reached) reached.add(branch)
        abilities.triggersQueued += g.scriptTriggers
        abilities.activations += g.scriptActivations
        abilities.resolutionAttempts += g.scriptResolutions
        law.triggers += g.menus.length
        law.choices += g.choices
        law.alternatives += g.alternatives
        law.games += Number(g.menus.length > 0)
        law.choiceGames += Number(g.choices > 0)
        law.variedGames += Number(g.menus.some((m) => m.rewards.size > 1))
        let commonChoice = false
        const triggered = new Set<string>(),
          choosing = new Set<string>()
        for (const menu of g.menus) {
          triggered.add(menu.seat)
          if (menu.rewards.size > 1) choosing.add(menu.seat)
          for (const reward of menu.rewards) {
            const tally = rewards.get(reward) ?? { reward, offered: 0, chosen: 0 }
            tally.offered++
            tally.chosen += Number(menu.chosen === reward)
            rewards.set(reward, tally)
          }
          for (const slot of menu.slots) {
            const issuer = issuers.get(slot)
            if (!issuer) continue
            if (
              menu.rewards.size > 1 &&
              issuer.reward !== world.bellLaw?.reward &&
              g.card(slot).rarity === 'common'
            )
              commonChoice = true
            issuer.offered++
            issuer.chosen += Number(slot === menu.chosenSlot)
          }
        }
        law.commonChoiceGames += Number(commonChoice)
        law.bothPlayersGames += Number(triggered.size === 2)
        for (const seat of [a, b]) {
          const pair = pairs.get(seat.lane)
          const casts = g.casts.get(seat.id) ?? []
          let tagged = false
          for (const n of casts) {
            const sample = cards.get(n)
            if (sample) sample.casts++
            if (pair?.support.has(n)) {
              tagged = true
              pair.seen.add(n)
              pair.taggedCasts++
            }
          }
          if (pair) {
            pair.record.add(start, seat.id === winner)
            pair.taggedGames += Number(tagged)
            pair.lawGames += Number(triggered.has(seat.id))
            pair.choiceGames += Number(choosing.has(seat.id))
          }
          for (const n of seat.slots) {
            const sample = cards.get(n)!
            sample.games++
            sample.wins += Number(seat.id === winner)
          }
        }
      } catch (error) {
        failed(start + i + 1, error, g ? ' at turn ' + g.d.turn + ' ' + g.d.phase : '')
      }
    }
  }
  const completed = turns.length
  turns.sort((a, b) => a - b)
  peaks.sort((a, b) => a - b)
  const quantile = (q: number) => turns[Math.ceil(completed * q) - 1] ?? null
  const rows = Array.from(cards.values())
  trial?.cards.push(...rows)
  const branches = world.cards.flatMap(
    (c) =>
      c.script?.rules.flatMap((r, i) =>
        r.modes.map((_, j) => ({
          slot: c.bell!,
          timing: r.when,
          branch: j + 1,
          seen: reached.has([c.bell, i, j].join('/')),
          casts: cards.get(c.bell!)!.casts,
        })),
      ) ?? [],
  )

  // Only credit a tagged common when a drafter actually plays it in the
  // named pair. Casting a splash in a different deck cannot validate a lane.
  const stats = Array.from(pairs, ([lane, p]) => ({
    lane,
    decks: p.decks,
    early: p.early,
    tagged: p.support.size,
    taggedSlots: p.seen.size,
    taggedCasts: p.taggedCasts,
    taggedGames: p.taggedGames,
    lawGames: p.lawGames,
    choiceGames: p.choiceGames,
    exampleSlots: Array.from(p.support)
      .filter((n) => !p.seen.has(n))
      .slice(0, 3),
    ...p.record.report(),
  }))
  const issuerTallies = Array.from(issuers.values()).map((c) => ({
    ...c,
    casts: cards.get(c.slot)!.casts,
  }))
  const overlooked = issuerTallies
    .filter((c) => c.casts && !c.chosen)
    .sort((a, b) => b.casts - a.casts)
    .slice(0, 5)
  const rates = stats.flatMap((p) => (p.rate === null || p.draftSE === null ? [] : [p.rate]))
  const warnings: string[] = []
  if (completed < games) warnings.push('Inspect failures before publication.')
  if (drafts < 8) warnings.push('Small probe. Repeat on more independent draft pods before balancing.')
  if (decks.lowSources * 4 > decks.total)
    warnings.push(
      'Over a quarter of decks miss the builder’s source minimum. Review double costs and splashes.',
    )
  if (world.bellLaw && !law.games) warnings.push('The set rule never triggered. Check common enablers.')
  if (issuers.size && law.games && !law.variedGames)
    warnings.push(
      'The rule triggered but never offered distinct rewards. Check which creatures can be in play by the trigger.',
    )
  if (issuers.size && !law.commonChoiceGames)
    warnings.push(
      'No common offered a distinct reward. Check its cost and whether it survives until the rule triggers.',
    )
  if (law.variedGames && !law.alternatives)
    warnings.push(
      'Bots always kept the default reward. Check tied bot scores before changing incentives.',
    )
  if (slow > completed * 0.4)
    warnings.push('Over 20% of seats cast nothing through turn six. Check costs and sources.')
  for (const row of stats) {
    if (row.early < 3) warnings.push(row.lane + ' has fewer than three cheap common creatures.')
    if (issuers.size && !row.tagged) warnings.push(row.lane + ' has no common tagged for its strategy.')
    else if (row.tagged && row.drafts >= 3 && !row.taggedGames)
      warnings.push(
        row.lane +
          ' decks cast none of their tagged commons. Inspect slots ' +
          row.exampleSlots.join(', ') +
          '.',
      )
    if (drafts >= 8 && !row.decks) warnings.push(row.lane + ' went undrafted by the bots.')
    if (
      row.rate !== null &&
      row.draftSE !== null &&
      Math.abs(row.rate - 0.5) > Math.max(0.1, 2 * row.draftSE)
    )
      warnings.push('Review ' + row.lane + ' balance across seeds and with human drafters.')
  }
  const sampled = rows.filter((c) => c.decks >= 8 && c.games > 0)
  // Associations with inclusion in the starting deck avoid the survivor
  // bias of measuring games where a late bomb actually made it onto the stack.
  const leaders = sampled.sort((a, b) => b.wins / b.games - a.wins / a.games)
  const evidenceReport = evidence.report()
  if (evidenceReport.replayError)
    warnings.push('Inspect missing-card replays. ' + evidenceReport.replayError)
  for (const f of evidenceReport.families) {
    if (!f.games) warnings.push(f.name + ' never triggered. Check the condition and legal targets.')
    else if (!f.commonSlots)
      warnings.push(f.name + ' never triggered on a common. Check cost and support.')
    const without = f.withoutBusiest
    if (without.baselineGames && !without.games && without.baselineLeaderGames)
      warnings.push(
        f.name +
          ' disappeared when leading cards lost their family text. Check slot ' +
          f.busiestSlot +
          ' and its alternatives.',
      )
  }
  return {
    simulatorVersion: evidenceReport.families.length ? 3 : 2,
    ...evidenceReport,
    seed,
    games,
    drafts,
    completed,
    failed: games - completed,
    failures,
    draws,
    firstSeat: first.report(),
    turns: {
      mean: ratio(
        turns.reduce((a, b) => a + b, 0),
        completed,
      ),
      median: quantile(0.5),
      p90: quantile(0.9),
    },
    decisions: {
      actions,
      multiSourceMenus: forks,
      ...(world.design?.families
        ? {
            simultaneousTriggers: {
              p90: peaks[Math.ceil(peaks.length * 0.9) - 1] ?? 0,
              max: peaks.at(-1) ?? 0,
            },
          }
        : {}),
      spellsInResponse: responses,
      noCastByTurnSix: ratio(slow, 2 * completed),
    },
    law: { ...law, rewards: Array.from(rewards.values()), issuers: issuerTallies, overlooked },
    abilities,
    decks,
    monoDecks: mono,
    pairs: stats,
    colorsWithoutMirrors: colors.map(({ school, record }) => {
      const { wins: points, ...stats } = record.report()
      return { school, points, ...stats }
    }),
    pairSpread: rates.length < 2 ? null : round(Math.max(...rates) - Math.min(...rates)),
    cards: {
      drafted: rows.filter((c) => c.picked).length,
      inDecks: rows.filter((c) => c.decks).length,
      cast: rows.filter((c) => c.casts).length,
      scriptBranches: {
        total: branches.length,
        reached: branches.filter((b) => b.seen).length,
        unseenOnCastCards: branches
          .filter((b) => !b.seen && b.casts > 0)
          .sort((a, b) => b.casts - a.casts)
          .slice(0, 5),
      },
      stranded: rows
        .filter((c) => c.games && !c.casts)
        .sort((a, b) => b.games - a.games)
        .slice(0, 5),
      passedOver: rows
        .filter((c) => c.picked && !c.decks)
        .sort((a, b) => b.picked - a.picked)
        .slice(0, 5),
      highestDeckWinRates: leaders.slice(0, 4),
      lowestDeckWinRates: leaders.slice(-4).reverse(),
    },
    warnings,
  }
}
