import { bellView, best } from '../../src/bell'
import type { BellView, Face, Move, Side, Unit } from '../../src/bell/model'
import { Game } from '../../src/bell/runtime'
import { decision, settle } from '../../src/bell/turn'
import { project } from '../../src/bell/combat'
import { color } from '../../src/colors'
import type { World } from '../../src/world'

export type BypassReason =
  | 'single_option'
  | 'payment'
  | 'pending_trigger'
  | 'choice_resolution'
  | 'legend_rule'
  | 'assign_damage'
  | 'cleanup'
  | 'opening_bottom'
  | 'auto_land'
  | 'selecting_mid_step'
  | 'quiet_priority'

export type MacroCategory =
  | 'mulligan'
  | 'main_play'
  | 'instant_response'
  | 'combat_attack'
  | 'combat_block'

export type BlunderKind =
  | 'missed_lethal_attack'
  | 'missed_lethal_burn'
  | 'lethal_non_block'
  | 'suicidal_free_loss_attack'
  | 'wasted_creature_pass'
  | 'extreme_mulligan_blunder'

export interface BlunderEvent {
  kind: BlunderKind
  detail: string
}

export type MacroPlan =
  | { kind: 'single'; moveIndex: number; moveKind: Move['kind']; source?: string; targets?: string[] }
  | { kind: 'attack_plan'; attackerIds: string[] }
  | { kind: 'block_plan'; pairs: [string, string][] }

export interface MacroCandidate {
  id: string
  label: string
  detail: string
  plan: MacroPlan
  isHeuristicChoice: boolean
}

export type DecisionClassification =
  | {
      kind: 'bypass'
      reason: BypassReason
      moveIndex: number
      moveLabel: string
      legalCount: number
    }
  | {
      kind: 'macro'
      category: MacroCategory
      legalCount: number
      heuristicIndex: number
      candidates: MacroCandidate[]
    }

const MAX_MACRO_CANDIDATES = 8

function formatFace(f: Face, includeText = false): string {
  const c = f.card
  const stats = c.kind === 'creature' ? ` ${f.power}/${f.health}` : ''
  const dmg = f.damage > 0 ? ` (${f.damage} dmg)` : ''
  const flags: string[] = []
  if (f.traits.length) flags.push(f.traits.join(', '))
  if (f.tapped) flags.push('tapped')
  if (f.sick) flags.push('summoning-sick')
  if (f.freeze) flags.push('frozen')
  if (f.noBlock) flags.push('cannot-block')
  if (f.shield > 0) flags.push(`ward-${f.shield}`)
  const flagStr = flags.length ? ` [${flags.join('; ')}]` : ''
  const textStr = includeText && c.text ? ` — ${c.text}` : ''
  return `${c.name}${stats}${dmg}${flagStr}${textStr}`
}

function formatMana(c: { cost: number; symbols?: string[] }): string {
  const syms = c.symbols ?? []
  const generic = Math.max(0, c.cost - syms.length)
  const parts: string[] = []
  if (generic > 0 || syms.length === 0) parts.push(String(generic))
  if (syms.length) parts.push(syms.map((s) => color(s as never)).join('+'))
  return `${c.cost} mana (${parts.join(' + ')})`
}

function summarizeAvailableMana(view: BellView): string {
  const readyLands = view.me.field.filter(
    (f) => !f.tapped && (f.card.subtype === 'Basic land' || f.card.subtype?.includes('Land') || f.card.art === 23),
  )
  const totalLands = view.me.field.filter(
    (f) => f.card.subtype === 'Basic land' || f.card.subtype?.includes('Land') || f.card.art === 23,
  )
  const byColor = new Map<string, number>()
  for (const l of readyLands) {
    const col = color(l.card.school)
    byColor.set(col, (byColor.get(col) ?? 0) + 1)
  }
  const colorSummary = [...byColor.entries()].map(([k, v]) => `${v} ${k}`).join(', ')
  const pool = view.me.mana > 0 ? ` + ${view.me.mana} colorless banked` : ''
  return `${readyLands.length + view.me.mana} ready / ${totalLands.length + view.me.mana} total${colorSummary ? ` (${colorSummary})` : ''}${pool}`
}

function unitById(view: BellView, id: string): { owner: 'you' | 'opponent'; face: Face } | null {
  const mine = view.me.field.find((f) => f.id === id)
  if (mine) return { owner: 'you', face: mine }
  const theirs = view.foe.field.find((f) => f.id === id)
  if (theirs) return { owner: 'opponent', face: theirs }
  return null
}

function describeTarget(view: BellView, id: string): string {
  if (id === view.me.id) return `You (${view.me.life} life)`
  if (id === view.foe.id) return `Opponent (${view.foe.life} life)`
  const u = unitById(view, id)
  if (u) return `${u.owner === 'you' ? 'your' : "opponent's"} ${formatFace(u.face)}`
  const stackItem = view.stack.find((s) => s.id === id)
  if (stackItem) return `spell on stack: ${stackItem.card.name}`
  return id
}

function describeSingleMove(view: BellView, move: Move): { label: string; detail: string } {
  if (move.kind === 'pass') {
    return {
      label: move.label,
      detail: `Take no action right now (${move.label}).`,
    }
  }
  if (move.kind === 'keep' || move.kind === 'mulligan') {
    return {
      label: move.label,
      detail:
        move.kind === 'keep'
          ? `Keep current opening hand (${move.label}).`
          : `Mulligan: shuffle hand back, draw 7 fresh cards, then bottom 1 more card on keep (${move.label}).`,
    }
  }
  const handCard = move.source ? view.hand.find((h) => h.id === move.source) : undefined
  const fieldCard = move.source ? view.me.field.find((f) => f.id === move.source) : undefined
  const srcFace = handCard ?? fieldCard
  const targetStr = move.targets?.length
    ? ` targeting ${move.targets.map((t) => describeTarget(view, t)).join(', ')}`
    : ''
  if (srcFace) {
    const c = srcFace.card
    const verb = move.kind === 'activate' ? 'Activate' : 'Cast'
    const stats = c.kind === 'creature' ? ` ${srcFace.power}/${srcFace.health}` : ''
    const traits = srcFace.traits.length ? ` [${srcFace.traits.join(', ')}]` : ''
    const text = c.text ? ` — ${c.text}` : ''
    const cost = move.kind === 'cast' ? ` (${formatMana({ cost: srcFace.cost, symbols: c.symbols })})` : ''
    const label = `${verb} ${c.name}${targetStr}`
    return {
      label,
      detail: `${verb} ${c.name}${cost}${stats}${traits}${targetStr}${text}`,
    }
  }
  return { label: move.label, detail: move.label }
}

/** Dry-run simulate stepBellBot's heuristic Attackers selection to extract exact attacker IDs. */
function heuristicAttackIds(g: Game): string[] {
  const clone = new Game(structuredClone(g.d), g.world)
  const ids: string[] = []
  for (let guard = 0; guard < 40; guard++) {
    if (!clone.d.selecting || clone.d.phase !== 'Attackers') break
    const moves = decision(clone)
    const chosen = moves[best(moves)]
    if (chosen.kind === 'attack' && chosen.source) {
      const idx = ids.indexOf(chosen.source)
      if (idx >= 0) ids.splice(idx, 1)
      else ids.push(chosen.source)
    }
    chosen.go()
    if (chosen.kind === 'pass') break
  }
  return ids.sort()
}

/** Verify an attack formation is 100% legal via exact engine decision(g) steps on a clone. */
function verifyAttackPlan(g: Game, attackerIds: string[]): boolean {
  const clone = new Game(structuredClone(g.d), g.world)
  for (const id of attackerIds) {
    const moves = decision(clone)
    const hit = moves.find((m) => m.kind === 'attack' && m.source === id && m.label.startsWith('Attack'))
    if (!hit) return false
    hit.go()
  }
  const finalMoves = decision(clone)
  const confirm = finalMoves.find((m) => m.kind === 'pass')
  if (!confirm) return false
  confirm.go()
  return !clone.d.selecting
}

/** Dry-run simulate stepBellBot's heuristic Blockers selection to extract exact [blockerId, attackerId] pairs. */
function heuristicBlockPairs(g: Game): [string, string][] {
  const clone = new Game(structuredClone(g.d), g.world)
  const pairs: [string, string][] = []
  for (let guard = 0; guard < 60; guard++) {
    if (!clone.d.selecting || clone.d.phase !== 'Blockers') break
    const moves = decision(clone)
    const chosen = moves[best(moves)]
    if (chosen.kind === 'block' && chosen.source && chosen.targets?.[0]) {
      const key = `${chosen.source}->${chosen.targets[0]}`
      const idx = pairs.findIndex(([b, a]) => `${b}->${a}` === key)
      if (idx >= 0) pairs.splice(idx, 1)
      else pairs.push([chosen.source, chosen.targets[0]])
    }
    chosen.go()
    if (chosen.kind === 'pass') break
  }
  return pairs.sort((x, y) => `${x[0]}:${x[1]}`.localeCompare(`${y[0]}:${y[1]}`))
}

/** Verify a block formation is 100% legal via exact engine decision(g) steps and compute public combat projection. */
function verifyBlockPlan(
  g: Game,
  seat: string,
  pairs: [string, string][],
): { valid: boolean; projection: string[]; incomingToMe: number } {
  const clone = new Game(structuredClone(g.d), g.world)
  for (const [bId, aId] of pairs) {
    const moves = decision(clone)
    const hit = moves.find(
      (m) => m.kind === 'block' && m.source === bId && m.targets?.[0] === aId && m.label.startsWith('Block'),
    )
    if (!hit) return { valid: false, projection: [], incomingToMe: 0 }
    hit.go()
  }
  const finalMoves = decision(clone)
  const confirm = finalMoves.find((m) => m.kind === 'pass')
  if (!confirm) return { valid: false, projection: [], incomingToMe: 0 }
  const incoming: Record<string, number> = {}
  const projection = project(clone, seat, incoming)
  confirm.go()
  if (clone.d.selecting) return { valid: false, projection: [], incomingToMe: 0 }
  return { valid: true, projection, incomingToMe: incoming[seat] ?? 0 }
}

function canUnitBlock(g: Game, b: Unit, a: Unit): boolean {
  return (
    g.card(b).kind === 'creature' &&
    !b.tapped &&
    !b.noBlock &&
    (b.n !== 63 || !!g.card(b).script || g.power(a) > 2) &&
    (!g.has(a, 'Flying') || g.has(b, 'Flying') || g.has(b, 'Reach') || g.has(b, 'Guard'))
  )
}

function hasActiveShield(g: Game, u: Unit): boolean {
  return g.has(u, 'Shield') && !u.used.includes('shield')
}

function lethalNeeded(g: Game, attacker: Unit, defender: Unit): number {
  return g.has(attacker, 'Venom') ? 1 : Math.max(0, g.health(defender) - defender.damage)
}

function isFreeLossAttack(g: Game, attacker: Unit, blockers: Unit[]): boolean {
  const legalBlockers = blockers.filter((b) => canUnitBlock(g, b, attacker))
  if (!legalBlockers.length) return false
  if (g.has(attacker, 'Menace') && legalBlockers.length < 2) return false
  if (g.has(attacker, 'Menace')) {
    // Menace requires 2 blockers; treat as free loss only if a pair survives with both alive while killing attacker
    let survivingKillers = 0
    for (const b of legalBlockers) {
      const aKillsB = !hasActiveShield(g, b) && g.power(attacker) >= lethalNeeded(g, attacker, b)
      if (!aKillsB) survivingKillers++
    }
    const combinedPower = legalBlockers.reduce((sum, b) => sum + g.power(b), 0)
    return survivingKillers >= 2 && !hasActiveShield(g, attacker) && combinedPower >= g.health(attacker) - attacker.damage
  }
  return legalBlockers.some((b) => {
    const aKillsB = !hasActiveShield(g, b) && g.power(attacker) >= lethalNeeded(g, attacker, b)
    const bKillsA = !hasActiveShield(g, attacker) && g.power(b) >= lethalNeeded(g, b, attacker)
    return bKillsA && !aKillsB
  })
}

function buildAttackCandidates(g: Game, seat: string, moves: Move[]): MacroCandidate[] {
  const me = g.side(seat)
  const foe = g.foe(me)
  const readyIds = moves.filter((m) => m.kind === 'attack' && m.source).map((m) => m.source!)
  const readyUnits = readyIds.map((id) => g.unit(id)!).filter(Boolean)
  const positiveUnits = readyUnits.filter((u) => g.power(u) > 0)
  const enemyBlockers = foe.field.filter((u) => g.card(u).kind === 'creature' && !u.tapped && !u.noBlock)

  const hIds = heuristicAttackIds(g)
  const hKey = hIds.join(',')

  const rawSets: string[][] = []
  const seen = new Set<string>()
  const addSet = (ids: string[]) => {
    const sorted = [...new Set(ids)].sort()
    const key = sorted.join(',')
    if (seen.has(key)) return
    if (!verifyAttackPlan(g, sorted)) return
    seen.add(key)
    rawSets.push(sorted)
  }

  // Always include: Skip attacks, Heuristic plan, All positive attackers, Safe/evasive attackers
  addSet([])
  addSet(hIds)
  addSet(positiveUnits.map((u) => u.id))

  const safeUnits = positiveUnits.filter((u) => !isFreeLossAttack(g, u, enemyBlockers))
  addSet(safeUnits.map((u) => u.id))

  const evasiveUnits = positiveUnits.filter(
    (u) =>
      g.has(u, 'Flying') ||
      g.has(u, 'Menace') ||
      g.has(u, 'Vigilance') ||
      enemyBlockers.filter((b) => canUnitBlock(g, b, u)).length === 0,
  )
  addSet(evasiveUnits.map((u) => u.id))

  // For small boards (1-3 attackers), include individual subsets up to cap
  if (positiveUnits.length <= 3) {
    const total = 1 << positiveUnits.length
    for (let mask = 1; mask < total && rawSets.length < MAX_MACRO_CANDIDATES; mask++) {
      const sub = positiveUnits.filter((_, idx) => (mask & (1 << idx)) !== 0).map((u) => u.id)
      addSet(sub)
    }
  } else {
    // Include single highest-power attacker and top-2 attackers
    const byPow = [...positiveUnits].sort((a, b) => g.power(b) - g.power(a))
    if (byPow[0]) addSet([byPow[0].id])
    if (byPow.length >= 2) addSet([byPow[0].id, byPow[1].id])
  }

  // Deterministically sort by size then IDs (neutral order — never puts heuristic always first!)
  rawSets.sort((a, b) => a.length - b.length || a.join(',').localeCompare(b.join(',')))
  const capped = rawSets.slice(0, MAX_MACRO_CANDIDATES)
  if (!capped.some((s) => s.join(',') === hKey)) {
    capped[capped.length - 1] = hIds
  }

  return capped.map((ids, idx) => {
    const units = ids.map((id) => g.unit(id)!)
    const totalPower = units.reduce((sum, u) => sum + g.power(u), 0)
    const names = units.map((u) => {
      const tr = [
        ...(g.card(u).script?.keywords ?? []),
        ...(g.card(u).keyword ? [g.card(u).keyword] : []),
        ...u.traits,
      ]
      const uniqueTr = [...new Set(tr)]
      return `${g.card(u).name} (${g.power(u)}/${g.health(u)}${uniqueTr.length ? ' ' + uniqueTr.join('/') : ''})`
    })
    const remainingBlockers = me.field.filter(
      (u) => g.card(u).kind === 'creature' && !u.tapped && !u.noBlock && (!ids.includes(u.id) || g.has(u, 'Vigilance')),
    )
    const label = ids.length === 0 ? 'Skip attacks' : `Attack with ${units.map((u) => g.card(u).name).join(' + ')}`
    const detail =
      ids.length === 0
        ? `Hold all creatures back to defend (${remainingBlockers.length} untapped blockers kept ready).`
        : `Attack with ${names.join(', ')} (${totalPower} total power vs ${enemyBlockers.length} untapped enemy blocker${enemyBlockers.length === 1 ? '' : 's'}; leaves ${remainingBlockers.length} untapped defender${remainingBlockers.length === 1 ? '' : 's'}).`
    return {
      id: `opt_${idx}`,
      label,
      detail,
      plan: { kind: 'attack_plan', attackerIds: ids },
      isHeuristicChoice: ids.join(',') === hKey,
    }
  })
}

function buildBlockCandidates(g: Game, seat: string, moves: Move[]): MacroCandidate[] {
  const me = g.side(seat)
  const foe = g.foe(me)
  const attackers = foe.field.filter((u) => u.attack).sort((a, b) => g.power(b) - g.power(a))
  const blockers = me.field.filter((u) => g.card(u).kind === 'creature' && !u.tapped && !u.noBlock)

  const hPairs = heuristicBlockPairs(g)
  const pairKey = (pairs: [string, string][]) =>
    [...pairs]
      .map(([b, a]) => `${b}->${a}`)
      .sort()
      .join('|')
  const hKey = pairKey(hPairs)

  type ValidPlan = { pairs: [string, string][]; projection: string[]; incomingToMe: number }
  const validPlans: ValidPlan[] = []
  const seen = new Set<string>()
  const addPlan = (pairs: [string, string][]) => {
    const sorted = [...pairs].sort((x, y) => `${x[0]}:${x[1]}`.localeCompare(`${y[0]}:${y[1]}`))
    const key = pairKey(sorted)
    if (seen.has(key)) return
    const check = verifyBlockPlan(g, seat, sorted)
    if (!check.valid) return
    seen.add(key)
    validPlans.push({ pairs: sorted, projection: check.projection, incomingToMe: check.incomingToMe })
  }

  // 1. No blocks (take the attack)
  addPlan([])
  // 2. Heuristic block plan
  addPlan(hPairs)

  // 3. Maximum life preservation greedy blocks (block biggest attackers first, double-blocking Menace if needed)
  {
    const used = new Set<string>()
    const maxBlock: [string, string][] = []
    for (const a of attackers) {
      const need = g.has(a, 'Menace') ? 2 : 1
      const avail = blockers
        .filter((b) => !used.has(b.id) && canUnitBlock(g, b, a))
        .sort((x, y) => {
          // Prefer blockers that kill or survive, else smallest chump blocker
          const xSurv = hasActiveShield(g, x) || g.power(a) < lethalNeeded(g, a, x) ? 1 : 0
          const ySurv = hasActiveShield(g, y) || g.power(a) < lethalNeeded(g, a, y) ? 1 : 0
          if (ySurv !== xSurv) return ySurv - xSurv
          return g.power(x) + g.health(x) - (g.power(y) + g.health(y))
        })
      if (avail.length >= need) {
        for (let k = 0; k < need; k++) {
          used.add(avail[k].id)
          maxBlock.push([avail[k].id, a.id])
        }
      }
    }
    addPlan(maxBlock)
  }

  // 4. Profitable / trade-only blocks (never chump-block)
  {
    const used = new Set<string>()
    const profBlock: [string, string][] = []
    for (const a of attackers) {
      if (g.has(a, 'Menace')) continue
      const avail = blockers
        .filter((b) => !used.has(b.id) && canUnitBlock(g, b, a))
        .filter((b) => {
          const bKillsA = !hasActiveShield(g, a) && g.power(b) >= lethalNeeded(g, b, a)
          const aKillsB = !hasActiveShield(g, b) && g.power(a) >= lethalNeeded(g, a, b)
          return !aKillsB || (bKillsA && g.card(a).cost >= g.card(b).cost)
        })
        .sort((x, y) => g.power(y) - g.power(x))
      if (avail[0]) {
        used.add(avail[0].id)
        profBlock.push([avail[0].id, a.id])
      }
    }
    addPlan(profBlock)
  }

  // 5. Individual single-block alternatives from legal moves (up to cap)
  const legalBlockMoves = moves.filter((m) => m.kind === 'block' && m.source && m.targets?.[0])
  for (const m of legalBlockMoves) {
    if (validPlans.length >= MAX_MACRO_CANDIDATES) break
    addPlan([[m.source!, m.targets![0]]])
  }

  // Neutral deterministic sort by number of blocks then key
  validPlans.sort((a, b) => a.pairs.length - b.pairs.length || pairKey(a.pairs).localeCompare(pairKey(b.pairs)))
  const capped = validPlans.slice(0, MAX_MACRO_CANDIDATES)
  if (!capped.some((p) => pairKey(p.pairs) === hKey)) {
    const hCheck = verifyBlockPlan(g, seat, hPairs)
    capped[capped.length - 1] = { pairs: hPairs, projection: hCheck.projection, incomingToMe: hCheck.incomingToMe }
  }

  return capped.map((plan, idx) => {
    const label =
      plan.pairs.length === 0
        ? `Take all damage (${plan.incomingToMe} damage)`
        : `Block: ${plan.pairs.map(([bId, aId]) => `${g.card(g.unit(bId)!).name} -> ${g.card(g.unit(aId)!).name}`).join(', ')}`
    const projText = plan.projection.length ? ` | Combat preview: ${plan.projection.join('; ')}` : ''
    const detail = `${label}. Life after combat: ${me.life - plan.incomingToMe} (from ${me.life}).${projText}`
    return {
      id: `opt_${idx}`,
      label,
      detail,
      plan: { kind: 'block_plan', pairs: plan.pairs },
      isHeuristicChoice: pairKey(plan.pairs) === hKey,
    }
  })
}

export function classifyDecision(g: Game, seat: string): DecisionClassification {
  const d = g.d
  const moves = decision(g)
  if (!moves.length) throw new Error('No legal decision available.')

  const hIdx = best(moves)

  // 1. Single-option steps: 100% deterministic bypass
  if (moves.length <= 1) {
    return { kind: 'bypass', reason: 'single_option', moveIndex: 0, moveLabel: moves[0].label, legalCount: moves.length }
  }

  // 2. Micro-steps explicitly bypassed deterministically in src/bell/
  if (d.payment) {
    return { kind: 'bypass', reason: 'payment', moveIndex: hIdx, moveLabel: moves[hIdx].label, legalCount: moves.length }
  }
  if (d.pending.length) {
    return {
      kind: 'bypass',
      reason: 'pending_trigger',
      moveIndex: hIdx,
      moveLabel: moves[hIdx].label,
      legalCount: moves.length,
    }
  }
  if (d.choice) {
    return {
      kind: 'bypass',
      reason: 'choice_resolution',
      moveIndex: hIdx,
      moveLabel: moves[hIdx].label,
      legalCount: moves.length,
    }
  }
  if (d.legend) {
    return {
      kind: 'bypass',
      reason: 'legend_rule',
      moveIndex: hIdx,
      moveLabel: moves[hIdx].label,
      legalCount: moves.length,
    }
  }
  if (d.assigning) {
    return {
      kind: 'bypass',
      reason: 'assign_damage',
      moveIndex: hIdx,
      moveLabel: moves[hIdx].label,
      legalCount: moves.length,
    }
  }
  if (d.phase === 'Cleanup') {
    return { kind: 'bypass', reason: 'cleanup', moveIndex: hIdx, moveLabel: moves[hIdx].label, legalCount: moves.length }
  }

  // 3. Opening phase: Keep/Mulligan is MACRO; bottoming after keep is deterministic micro-step
  if (d.phase === 'Opening') {
    const side = g.side(seat)
    if (side.kept) {
      return {
        kind: 'bypass',
        reason: 'opening_bottom',
        moveIndex: hIdx,
        moveLabel: moves[hIdx].label,
        legalCount: moves.length,
      }
    }
    const view = bellView(d, seat, g.world)
    const candidates: MacroCandidate[] = moves.map((m, idx) => {
      const desc = describeSingleMove(view, m)
      return {
        id: `opt_${idx}`,
        label: desc.label,
        detail: desc.detail,
        plan: { kind: 'single', moveIndex: idx, moveKind: m.kind, source: m.source, targets: m.targets },
        isHeuristicChoice: idx === hIdx,
      }
    })
    return {
      kind: 'macro',
      category: 'mulligan',
      legalCount: moves.length,
      heuristicIndex: candidates.findIndex((c) => c.isHeuristicChoice),
      candidates,
    }
  }

  // 4. Combat selection: one-shot MACRO formation at selecting.length === 0; mid-step toggles bypassed
  if (d.selecting) {
    if (d.selecting.length > 0) {
      return {
        kind: 'bypass',
        reason: 'selecting_mid_step',
        moveIndex: hIdx,
        moveLabel: moves[hIdx].label,
        legalCount: moves.length,
      }
    }
    if (d.phase === 'Attackers') {
      const candidates = buildAttackCandidates(g, seat, moves)
      if (candidates.length <= 1) {
        return { kind: 'bypass', reason: 'single_option', moveIndex: hIdx, moveLabel: moves[hIdx].label, legalCount: moves.length }
      }
      return {
        kind: 'macro',
        category: 'combat_attack',
        legalCount: moves.length,
        heuristicIndex: Math.max(0, candidates.findIndex((c) => c.isHeuristicChoice)),
        candidates,
      }
    }
    if (d.phase === 'Blockers') {
      const candidates = buildBlockCandidates(g, seat, moves)
      if (candidates.length <= 1) {
        return { kind: 'bypass', reason: 'single_option', moveIndex: hIdx, moveLabel: moves[hIdx].label, legalCount: moves.length }
      }
      return {
        kind: 'macro',
        category: 'combat_block',
        legalCount: moves.length,
        heuristicIndex: Math.max(0, candidates.findIndex((c) => c.isHeuristicChoice)),
        candidates,
      }
    }
  }

  // 5. Normal priority window: auto-play free land drop deterministically first (never waste LLM call on land drops)
  if (moves[hIdx].kind === 'play') {
    return {
      kind: 'bypass',
      reason: 'auto_land',
      moveIndex: hIdx,
      moveLabel: moves[hIdx].label,
      legalCount: moves.length,
    }
  }

  // 5b. Quiet non-macro priority windows (Upkeep, Draw, Start of combat, After attacks,
  // Damage, End step with empty stack, or responding to your own stack item) stay
  // 100% deterministic in src/bell/ to prevent multi-window instant/ability spam.
  const isMainWindow =
    d.active === seat && (d.phase === 'First main' || d.phase === 'Second main') && d.stack.length === 0
  const isCombatTrickWindow = d.phase === 'After blocks' && d.stack.length === 0
  const isOpponentStackResponse = d.stack.length > 0 && d.stack[d.stack.length - 1].controller !== seat
  if (!isMainWindow && !isCombatTrickWindow && !isOpponentStackResponse) {
    return {
      kind: 'bypass',
      reason: 'quiet_priority',
      moveIndex: hIdx,
      moveLabel: moves[hIdx].label,
      legalCount: moves.length,
    }
  }

  // 6. Non-trivial main-phase play/cast/target or combat-trick / opponent-stack response decision
  const view = bellView(d, seat, g.world)
  const deduped: { idx: number; move: Move; desc: { label: string; detail: string }; key: string }[] = []
  const seenKeys = new Set<string>()
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i]
    const desc = describeSingleMove(view, m)
    const srcCardId = m.source ? (g.find(m.source)?.n ?? m.source) : ''
    const targetSig = (m.targets ?? []).map((t) => {
      const u = g.unit(t)
      return u ? `${u.owner}:${u.n}:${g.power(u)}/${g.health(u)}:${u.damage}:${u.tapped ? 1 : 0}` : t
    }).join(',')
    const key = `${m.kind}|${srcCardId}|${m.label}|${targetSig}`
    if (seenKeys.has(key)) {
      // Preserve heuristic choice if the duplicate is what best() picked
      if (i === hIdx) {
        const existing = deduped.find((x) => x.key === key)
        if (existing) existing.idx = i
      }
      continue
    }
    seenKeys.add(key)
    deduped.push({ idx: i, move: m, desc, key })
  }

  if (deduped.length <= 1) {
    return { kind: 'bypass', reason: 'single_option', moveIndex: hIdx, moveLabel: moves[hIdx].label, legalCount: moves.length }
  }

  // If > MAX_MACRO_CANDIDATES, keep pass + heuristic + top-scoring distinct options, then sort neutrally
  let chosenPool = deduped
  if (deduped.length > MAX_MACRO_CANDIDATES) {
    const mustKeep = new Set<number>([hIdx])
    const passEntry = deduped.find((e) => e.move.kind === 'pass')
    if (passEntry) mustKeep.add(passEntry.idx)
    const ranked = [...deduped].sort((a, b) => b.move.score - a.move.score)
    const selected: typeof deduped = []
    for (const e of deduped) if (mustKeep.has(e.idx)) selected.push(e)
    for (const e of ranked) {
      if (selected.length >= MAX_MACRO_CANDIDATES) break
      if (!selected.some((s) => s.idx === e.idx)) selected.push(e)
    }
    chosenPool = selected
  }

  // Neutral alphabetical sort by kind + label so System 1 never sees heuristic-rank ordering
  chosenPool.sort((a, b) => a.move.kind.localeCompare(b.move.kind) || a.desc.label.localeCompare(b.desc.label))

  const candidates: MacroCandidate[] = chosenPool.map((entry, idx) => ({
    id: `opt_${idx}`,
    label: entry.desc.label,
    detail: entry.desc.detail,
    plan: {
      kind: 'single',
      moveIndex: entry.idx,
      moveKind: entry.move.kind,
      source: entry.move.source,
      targets: entry.move.targets,
    },
    isHeuristicChoice: entry.idx === hIdx,
  }))

  const category: MacroCategory =
    d.active === seat && (d.phase === 'First main' || d.phase === 'Second main') && d.stack.length === 0
      ? 'main_play'
      : 'instant_response'

  return {
    kind: 'macro',
    category,
    legalCount: moves.length,
    heuristicIndex: Math.max(0, candidates.findIndex((c) => c.isHeuristicChoice)),
    candidates,
  }
}

/** Execute a validated MacroCandidate strictly through engine-enumerated decision(g) indices.
 * Guarantees 0% illegal moves by construction. */
export function executeMacroCandidate(g: Game, candidate: MacroCandidate): { engineSteps: number } {
  const { plan } = candidate
  if (plan.kind === 'single') {
    const moves = decision(g)
    const move = moves[plan.moveIndex]
    if (!move) throw new Error(`Illegal single move index ${plan.moveIndex} (legal=${moves.length})`)
    move.go()
    settle(g)
    return { engineSteps: 1 }
  }
  if (plan.kind === 'attack_plan') {
    let steps = 0
    for (const id of plan.attackerIds) {
      const moves = decision(g)
      const hit = moves.find((m) => m.kind === 'attack' && m.source === id && m.label.startsWith('Attack'))
      if (!hit) throw new Error(`Illegal attacker toggle for unit ${id}`)
      hit.go()
      steps++
    }
    const finalMoves = decision(g)
    const confirm = finalMoves.find((m) => m.kind === 'pass')
    if (!confirm) throw new Error('Illegal attack confirmation: no pass move available')
    confirm.go()
    settle(g)
    return { engineSteps: steps + 1 }
  }
  // block_plan
  let steps = 0
  for (const [bId, aId] of plan.pairs) {
    const moves = decision(g)
    const hit = moves.find(
      (m) => m.kind === 'block' && m.source === bId && m.targets?.[0] === aId && m.label.startsWith('Block'),
    )
    if (!hit) throw new Error(`Illegal blocker toggle ${bId} -> ${aId}`)
    hit.go()
    steps++
  }
  const finalMoves = decision(g)
  const confirm = finalMoves.find((m) => m.kind === 'pass')
  if (!confirm) throw new Error('Illegal block confirmation: no Lock blocks move available')
  confirm.go()
  settle(g)
  return { engineSteps: steps + 1 }
}

/** Build a strictly public-information board summary from bellView(d, seat, world).
 * Opponent hand cards and libraries are NEVER accessed or exposed. */
export function buildPublicStateSummary(
  g: Game,
  seat: string,
  world: World,
  category: MacroCategory,
  candidates: MacroCandidate[],
): string {
  const view = bellView(g.d, seat, world)
  const lines: string[] = []
  lines.push(`GAME: Maelstrom (MTG-style 1v1 limited card duel, 20 starting life, first to 0 life or empty library loses).`)
  lines.push(`SET: ${world.name} | Set Rule (${world.ruleName}): ${world.ruleText}`)
  lines.push(
    `STATE: Turn ${view.turn}, Phase: ${view.phase}, Active: ${view.active === view.me.id ? 'YOU' : 'OPPONENT'}, Decision: ${category}`,
  )
  lines.push(
    `LIFE & ZONES: You ${view.me.life} life (${view.me.hand} in hand, ${view.me.library} in deck, ${view.me.grave.length} in grave) | Opponent ${view.foe.life} life (${view.foe.hand} in hand, ${view.foe.library} in deck, ${view.foe.grave.length} in grave)`,
  )
  lines.push(`YOUR MANA: ${summarizeAvailableMana(view)}`)

  const myNonLands = view.me.field.filter(
    (f) => !(f.card.subtype === 'Basic land' || f.card.subtype?.includes('Land') || f.card.art === 23),
  )
  const foeNonLands = view.foe.field.filter(
    (f) => !(f.card.subtype === 'Basic land' || f.card.subtype?.includes('Land') || f.card.art === 23),
  )
  const foeReadyLands = view.foe.field.filter(
    (f) => !f.tapped && (f.card.subtype === 'Basic land' || f.card.subtype?.includes('Land') || f.card.art === 23),
  ).length

  lines.push(
    `YOUR BATTLEFIELD: ${myNonLands.length ? myNonLands.map((f) => formatFace(f, true)).join(' | ') : '(no creatures/permanents)'}`,
  )
  lines.push(
    `OPPONENT BATTLEFIELD (${foeReadyLands} untapped lands): ${foeNonLands.length ? foeNonLands.map((f) => formatFace(f, true)).join(' | ') : '(no creatures/permanents)'}`,
  )

  if (view.stack.length) {
    lines.push(
      `STACK (top resolves first): ${[...view.stack]
        .reverse()
        .map(
          (s) =>
            `${s.controller === view.me.id ? 'Your' : "Opponent's"} ${s.card.name}${s.targets.length ? ` -> ${s.targets.map((t) => describeTarget(view, t)).join(', ')}` : ''} (${s.card.text})`,
        )
        .join(' ; ')}`,
    )
  }

  if (category === 'combat_block') {
    const attackers = view.foe.field.filter((f) => f.attack)
    lines.push(`INCOMING ATTACKERS: ${attackers.map((f) => formatFace(f, true)).join(' | ')}`)
  }

  const handSummary = view.hand
    .map((h) => {
      const isLand = h.card.subtype === 'Basic land' || h.card.subtype?.includes('Land') || h.card.art === 23
      return isLand
        ? `${h.card.name} (Land, ${color(h.card.school)})`
        : `${h.card.name} (${formatMana({ cost: h.cost, symbols: h.card.symbols })}${h.card.kind === 'creature' ? `, ${h.power}/${h.health}` : `, ${h.card.subtype ?? 'Spell'}`}${h.traits.length ? `, ${h.traits.join('/')}` : ''}${h.card.text ? `: ${h.card.text}` : ''})`
    })
    .join(' | ')
  lines.push(`YOUR HAND (${view.hand.length}): ${handSummary || '(empty)'}`)

  lines.push(`LEGAL OPTIONS (choose strictly by strategic win probability):`)
  for (const c of candidates) {
    lines.push(`- ${c.id}: ${c.detail}`)
  }

  return lines.join('\n')
}

/** Deterministic, objective obvious-blunder detector applied identically to every arm (A, B, C). */
export function detectObviousBlunders(
  g: Game,
  seat: string,
  category: MacroCategory,
  chosen: MacroCandidate,
  candidates: MacroCandidate[],
): BlunderEvent[] {
  const blunders: BlunderEvent[] = []
  const me: Side = g.side(seat)
  const foe: Side = g.foe(me)

  if (category === 'mulligan' && chosen.plan.kind === 'single') {
    const lands = me.hand.filter((r) => g.isLand(r))
    const spells = me.hand.filter((r) => !g.isLand(r))
    const landColors = new Set(lands.map((r) => g.card(r).school))
    const earlyPlayable = spells.some(
      (r) => g.card(r).cost <= 3 && (g.card(r).symbols ?? []).every((s) => landColors.has(s)),
    )
    if (chosen.plan.moveKind === 'keep' && me.mulligans === 0 && (lands.length === 0 || lands.length >= 7)) {
      blunders.push({
        kind: 'extreme_mulligan_blunder',
        detail: `Kept a ${lands.length}-land 7-card opening hand at 0 mulligans.`,
      })
    } else if (
      chosen.plan.moveKind === 'mulligan' &&
      lands.length >= 3 &&
      lands.length <= 4 &&
      earlyPlayable
    ) {
      blunders.push({
        kind: 'extreme_mulligan_blunder',
        detail: `Mulliganed a balanced ${lands.length}-land hand with on-color early play(s).`,
      })
    }
  }

  if (category === 'combat_attack' && chosen.plan.kind === 'attack_plan') {
    const enemyBlockers = foe.field.filter((u) => g.card(u).kind === 'creature' && !u.tapped && !u.noBlock)
    // Guaranteed unblockable lethal check across candidate attack formations
    const guaranteedDamage = (ids: string[]) => {
      const units = ids.map((id) => g.unit(id)!).filter(Boolean)
      // Unblockable attackers always connect; for blockable attackers, enemy can block at most enemyBlockers.length creatures
      const unblockable = units.filter((u) => {
        const b = enemyBlockers.filter((e) => canUnitBlock(g, e, u))
        return b.length === 0 || (g.has(u, 'Menace') && b.length < 2)
      })
      const blockable = units
        .filter((u) => !unblockable.includes(u))
        .sort((a, b) => g.power(b) - g.power(a))
      const guaranteedThrough = blockable.slice(enemyBlockers.length)
      return (
        unblockable.reduce((s, u) => s + g.power(u), 0) +
        guaranteedThrough.reduce((s, u) => s + g.power(u), 0)
      )
    }

    const bestGuaranteed = Math.max(
      ...candidates
        .filter((c) => c.plan.kind === 'attack_plan')
        .map((c) => guaranteedDamage(c.plan.kind === 'attack_plan' ? c.plan.attackerIds : [])),
    )
    const chosenGuaranteed = guaranteedDamage(chosen.plan.attackerIds)
    if (bestGuaranteed >= foe.life && chosenGuaranteed < foe.life) {
      blunders.push({
        kind: 'missed_lethal_attack',
        detail: `Passed up guaranteed lethal attack (${bestGuaranteed} unblockable/overflow damage vs ${foe.life} foe life; chose ${chosenGuaranteed}).`,
      })
    }

    // Suicidal free-loss attack: attacking with a creature that dies for free (0-for-1) when attack is not lethal
    if (chosenGuaranteed < foe.life && chosen.plan.attackerIds.length > 0) {
      const attackers = chosen.plan.attackerIds.map((id) => g.unit(id)!).filter(Boolean)
      // Only flag when attacker count <= enemyBlockers.length so opponent can cleanly eat it without taking lethal overflow
      if (attackers.length <= enemyBlockers.length) {
        const suicidal = attackers.filter((a) => isFreeLossAttack(g, a, enemyBlockers))
        if (suicidal.length > 0 && !g.has(suicidal[0], 'Vigilance')) {
          blunders.push({
            kind: 'suicidal_free_loss_attack',
            detail: `Attacked with ${g.card(suicidal[0]).name} (${g.power(suicidal[0])}/${g.health(suicidal[0])}) into an untapped blocker that kills it for free.`,
          })
        }
      }
    }
  }

  if (category === 'combat_block' && chosen.plan.kind === 'block_plan') {
    const chosenCheck = verifyBlockPlan(g, seat, chosen.plan.pairs)
    if (chosenCheck.incomingToMe >= me.life) {
      const survivable = candidates.some((c) => {
        if (c.plan.kind !== 'block_plan') return false
        const res = verifyBlockPlan(g, seat, c.plan.pairs)
        return res.valid && res.incomingToMe < me.life
      })
      if (survivable) {
        blunders.push({
          kind: 'lethal_non_block',
          detail: `Took ${chosenCheck.incomingToMe} lethal combat damage at ${me.life} life when a surviving block existed.`,
        })
      }
    }
  }

  if ((category === 'main_play' || category === 'instant_response') && chosen.plan.kind === 'single') {
    // Check missed direct lethal burn to opponent
    const lethalBurnCandidate = candidates.find((c) => {
      if (c.plan.kind !== 'single' || c.plan.moveKind !== 'cast') return false
      if (!c.plan.targets?.includes(foe.id)) return false
      const clone = new Game(structuredClone(g.d), g.world)
      const ms = decision(clone)
      const mv = ms[c.plan.moveIndex]
      if (!mv) return false
      mv.go()
      // Auto-resolve the stack if opponent has no immediate response or check direct spell effect
      const preLife = clone.side(foe.id).life
      if (preLife <= 0) return true
      // Resolve just this spell in isolation on clone to check lethal burn
      if (clone.d.stack.length === 1) {
        const item = clone.d.stack.pop()!
        clone.finish(item)
        return clone.side(foe.id).life <= 0
      }
      return false
    })
    if (lethalBurnCandidate && lethalBurnCandidate.id !== chosen.id && chosen.plan.moveKind === 'pass') {
      blunders.push({
        kind: 'missed_lethal_burn',
        detail: `Passed instead of casting lethal direct damage (${lethalBurnCandidate.label}) against opponent at ${foe.life} life.`,
      })
    }

    // Check wasted creature pass in Second main with no Instant/Ambush/activated ability to hold mana open for
    // (Passing First main to attack for lethal or cast in Second main is valid sequencing, not a blunder.)
    if (category === 'main_play' && g.d.phase === 'Second main' && chosen.plan.moveKind === 'pass') {
      const castableCreature = candidates.find((c) => {
        if (c.plan.kind !== 'single' || c.plan.moveKind !== 'cast' || !c.plan.source) return false
        const r = g.find(c.plan.source)
        return r && g.card(r).kind === 'creature'
      })
      const hasInstantOrActivated =
        me.hand.some((r) => {
          const card = g.card(r)
          return (
            card.subtype === 'Instant' ||
            card.script?.keywords.includes('Ambush') ||
            card.text.includes('Ambush')
          )
        }) ||
        candidates.some((c) => c.plan.kind === 'single' && c.plan.moveKind === 'activate')
      if (castableCreature && !hasInstantOrActivated) {
        blunders.push({
          kind: 'wasted_creature_pass',
          detail: `Passed Second main with unspent mana and castable creature (${castableCreature.label}) while holding no instant-speed plays.`,
        })
      }
    }
  }

  return blunders
}
