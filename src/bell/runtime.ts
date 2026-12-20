import { color } from '../colors'
import { cardType } from '../edition'
import { checkLaw, resolveLaw } from './law'
import type { Card, School, World } from '../world'
import type { Beat, BellDuel, Event, Group, Item, Option, Ref, Side, Unit } from './model'
import * as effects from './effects'

export const ref = (r: Ref): Ref => ({ id: r.id, n: r.n, owner: r.owner })
export const basic = (r: Ref) => r.n <= 125 && r.n % 25 === 0

export function shuffle<T>(items: T[], random: () => number = Math.random) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[items[i], items[j]] = [items[j], items[i]]
  }
}

export interface Payment {
  taps: string[]
  hours: number
  label: string
  score: number
}

/** Only data under d survives between requests. Methods never depend on object identity
 * in a previously stored world or client-supplied card attributes. */
export class Game {
  readonly cards: Map<number, Card>
  constructor(
    public d: BellDuel,
    public world: World,
  ) {
    this.cards = new Map([...world.cards, ...(world.extras ?? [])].map((c) => [c.bell!, c]))
  }
  uid() {
    return 'b' + (++this.d.seq).toString(36)
  }
  card(r: Ref | number): Card {
    return this.cards.get(typeof r === 'number' ? r : r.n)!
  }
  isLand(r: Ref): boolean {
    return basic(r) || cardType(this.card(r)) === 'Land'
  }
  side(id: string) {
    return this.d.sides.find((s) => s.id === id)!
  }
  foe(p: Side) {
    return this.d.sides.find((s) => s.id !== p.id)!
  }
  controller(r: Ref) {
    return this.d.sides.find((p) => p.field.some((u) => u.id === r.id)) ?? this.side(r.owner)
  }
  unit(id: string) {
    return (
      this.d.sides[0].field.find((u) => u.id === id) ?? this.d.sides[1].field.find((u) => u.id === id)
    )
  }
  main(p: Side) {
    return this.d.active === p.id && (this.d.phase === 'First main' || this.d.phase === 'Second main')
  }
  combat() {
    return [
      'Start of combat',
      'Attackers',
      'After attacks',
      'Blockers',
      'After blocks',
      'First strike',
      'Damage',
    ].includes(this.d.phase)
  }
  record(beat: Beat) {
    if ('payment' in beat && beat.payment && (beat.payment.taps.length || beat.payment.hours)) {
      // The next turn can refresh these same sources before the client sees a
      // new board. Snapshot the meter while this specific payment is current.
      const p = this.side(beat.seat)
      const sources = p.field.filter((u) => this.isLand(u) || this.prism(u))
      const { taps } = beat.payment
      beat.balance = {
        ready: p.mana + sources.filter((u) => !u.tapped && !taps.includes(u.id)).length,
        total: p.mana + sources.length,
      }
    }
    const moments = (this.d.moments ??= [])
    moments.push({ ...beat, seq: (moments.at(-1)?.seq ?? 0) + 1 })
    if (moments.length > 48) moments.shift()
  }
  publicTargets(ids?: string[]) {
    return (ids ?? []).filter(
      (id) => this.unit(id) || this.side(id) || this.d.stack.some((i) => i.id === id),
    )
  }
  log(msg: string) {
    this.d.log.push(msg)
    if (this.d.log.length > 28) this.d.log.shift()
  }
  private prism(u: Unit) {
    return u.n === 62 && !this.card(u).script
  }
  power(u: Unit) {
    return this.card(u).power + u.counters + u.dp
  }
  health(u: Unit) {
    let value = this.card(u).health + u.counters + u.dh
    if (!this.cards.get(114)?.script && this.card(u).kind === 'creature' && this.power(u) <= 2)
      for (const marshal of this.controller(u).field)
        if (marshal.n === 114 && marshal.id !== u.id) value++
    return value
  }
  has(u: Unit, k: string) {
    return (
      u.traits.includes(k) ||
      (this.card(u).script?.keywords ?? effects.traits(u.n, this.card(u).keyword)).includes(k) ||
      this.card(u).keyword === k ||
      (k === 'Vigilance' &&
        u.counters > 0 &&
        !this.cards.get(116)?.script &&
        this.controller(u).field.some((r) => r.n === 116 && r.id !== u.id))
    )
  }
  find(id: string): Ref | undefined {
    for (const p of this.d.sides)
      for (const zone of [p.field, p.hand, p.grave, p.exile, p.library]) {
        const r = zone.find((r) => r.id === id)
        if (r) return r
      }
  }
  take(id: string): Ref {
    for (const p of this.d.sides)
      for (const zone of [p.hand, p.grave, p.exile, p.library]) {
        const i = zone.findIndex((r) => r.id === id)
        if (i < 0) continue
        if (zone === p.grave) p.leftGrave = true
        const r = zone.splice(i, 1)[0]
        delete r.until
        return { ...r, id: this.uid() }
      }
    throw new Error('Card no longer available.')
  }
  lose(p: Side, amount: number, source?: Ref) {
    p.life -= amount
    this.record({ kind: 'hit', id: p.id, amount, source: source && this.unit(source.id)?.id })
  }
  gain(p: Side, n: number) {
    if (n > 0) {
      p.life += n
      this.record({ kind: 'heal', id: p.id, amount: n })
      p.gained = true
      this.log(`${p.name} gains ${n} life.`)
    }
  }
  draw(p: Side, n = 1) {
    for (let i = 0; i < n; i++) {
      const r = p.library.shift()
      if (!r) {
        p.failed = true
        break
      }
      p.hand.push(r)
      this.record({ kind: 'draw', seat: p.id })
    }
  }
  mill(p: Side, n: number) {
    p.grave.push(...p.library.splice(0, n))
  }
  shuffle(p: Side) {
    // The unrevealed cursor is saved with the library. Retrying a decision or
    // reloading cannot change which cards a mulligan or search would produce.
    shuffle(p.library, () => {
      let x = this.d.entropy
      x ^= x << 13
      x ^= x >>> 17
      x ^= x << 5
      return (this.d.entropy = x >>> 0) / 4294967296
    })
  }
  object(r: Ref, tapped = false, id = this.uid()): Unit {
    return {
      id,
      n: r.n,
      owner: r.owner,
      tapped,
      sick: this.card(r).kind === 'creature',
      counters: 0,
      damage: 0,
      dp: 0,
      dh: 0,
      traits: [],
      used: [],
      attack: false,
      blocked: false,
      blockedThisTurn: false,
      blocks: [],
      noBlock: false,
      freeze: false,
      shield: 0,
    }
  }
  enter(p: Side, r: Ref, tapped = false, spell?: Item) {
    const u = this.object(r, tapped)
    p.field.push(u)
    this.record({ kind: 'enter', seat: p.id, n: u.n, id: u.id })
    if (!basic(u) && u.n < 126) this.log(`${this.card(u).name} enters for ${p.name}.`)
    this.emit({ kind: 'enter', p, units: [u], spell })
    return u
  }
  token(p: Side, n: number) {
    return this.enter(p, { id: '', owner: p.id, n })
  }
  bottle(p: Side, n: number) {
    if (n <= 0) return
    const units = Array.from({ length: n }, () => this.token(p, 126))
    this.log(`${p.name} creates ${n} × ${this.card(126).name}.`)
    this.emit({ kind: 'bottle', p, units })
  }
  counter(u: Unit, n = 1, p = this.controller(u)) {
    if (n <= 0) return
    u.counters += n
    this.record({ kind: 'boost', id: u.id, amount: n })
    this.emit({ kind: 'counter', p, units: [u] })
  }

  // Sources see the same pre-leave snapshot. Targets see the surviving battlefield.
  remove(units: Unit[], how: 'die' | 'sacrifice' | 'return' | 'exile'): Ref[] {
    const wanted = new Set(units.map((u) => u.id))
    const result: Ref[] = []
    const old = this.d.sides.map((p) => ({
      p,
      before: p.field,
      removed: p.field.filter((u) => wanted.has(u.id)),
    }))
    for (const { p, removed } of old) {
      p.field = p.field.filter((u) => !wanted.has(u.id))
      for (const u of removed) {
        this.record({ kind: 'leave', seat: p.id, n: u.n, id: u.id, how })
        if (u.n < 126) {
          const r = { id: this.uid(), n: u.n, owner: u.owner }
          const owner = this.side(u.owner)
          const zone = how === 'return' ? owner.hand : how === 'exile' ? owner.exile : owner.grave
          zone.push(r)
          result.push(r)
        }
        if (u.n !== 126)
          this.log(
            `${this.card(u).name} ${how === 'sacrifice' ? 'is sacrificed' : how === 'die' ? 'is destroyed' : how === 'return' ? 'returns to hand' : 'is banished'}.`,
          )
      }
      if (how === 'sacrifice' && removed.length) p.sacrificed = true
      if ((how === 'die' || how === 'sacrifice') && removed.some((u) => this.card(u).kind === 'creature'))
        p.died = true
    }
    for (const { p, before, removed } of old) {
      if (!removed.length) continue
      if (how === 'sacrifice') this.emit({ kind: 'sacrifice', p, units: removed, before })
      const creatures = removed.filter((u) => this.card(u).kind === 'creature')
      if (creatures.length && how !== 'exile')
        this.emit({ kind: how === 'return' ? 'return' : 'die', p, units: creatures, before })
    }
    for (const { removed } of old)
      for (const u of removed) {
        if (u.keep && this.find(u.keep.id)) this.enter(this.side(u.keep.owner), this.take(u.keep.id))
      }
    return result
  }

  /** A single simultaneous damage batch. Shield prevents the entire packet. */
  batch(hits: { target: string; amount: number; source?: Ref; controller?: Side }[], combat = false) {
    const shielded = new Set<string>()
    const connected = new Map<string, Unit[]>()
    for (const { target, amount, source, controller } of hits) {
      if (amount <= 0) continue
      const u = this.unit(target)
      const player = this.side(target)
      let n = amount
      if (u) {
        if (shielded.has(target)) continue
        if (this.has(u, 'Shield') && !u.used.includes('shield')) {
          u.used.push('shield')
          shielded.add(target)
          this.record({ kind: 'guard', id: target, amount })
          this.log(`${this.card(u).name} prevents the damage.`)
          continue
        }
        const absorbed = Math.min(u.shield, n)
        if (absorbed) this.record({ kind: 'guard', id: target, amount: absorbed })
        u.shield -= absorbed
        n -= absorbed
        if (!n) continue
        u.damage += n
        this.record({ kind: 'hit', id: target, amount: n, source: source && this.unit(source.id)?.id })
      } else if (player) {
        this.lose(player, n, source)
        this.log(`${player.name} takes ${n}${source ? ' from ' + this.card(source).name : ''}.`)
      } else continue
      const attacker = source && this.unit(source.id)
      if (attacker) {
        if (u && this.has(attacker, 'Venom')) u.venom = true
        if (this.has(attacker, 'Lifesteal')) this.gain(this.controller(attacker), n)
        if (combat && player) {
          const p = this.controller(attacker)
          const group = connected.get(p.id) ?? []
          group.push(attacker)
          connected.set(p.id, group)
        }
      } else if (source && controller) {
        // A death trigger or an ability that outlived its source still deals
        // damage with that card's printed traits. Use its triggering seat.
        const keys = this.card(source).script?.keywords
        if (u && keys?.includes('Venom')) u.venom = true
        if (keys?.includes('Lifesteal')) this.gain(controller, n)
      }
    }
    for (const [id, units] of connected) this.emit({ kind: 'damage', p: this.side(id), units })
  }
  damage(target: string, n: number, source?: Ref, controller?: Side) {
    this.batch([{ target, amount: n, source, controller }])
  }

  trigger(p: Side, source: Ref, opts: Option[], scriptIndex?: number) {
    if (scriptIndex !== undefined)
      this.d.pending.push({ controller: p.id, source: ref(source), opts, scriptIndex })
    else if (opts.length) this.d.pending.push({ controller: p.id, source: ref(source), opts })
  }
  emit(e: Event) {
    const { p, kind, units } = e
    for (const u of e.before ?? p.field) effects.triggers(this, p, u, e)
    if (kind === 'upkeep')
      for (const r of p.grave)
        if (r.n === 22 && !this.card(r).script)
          effects.triggers(this, p, { ...this.objectVirtual(r), id: r.id }, e)
    if (kind === 'cast' && p.jarUntil.length)
      effects.triggers(this, p, this.objectVirtual({ id: 'jar', n: 67, owner: p.id }), e)
    checkLaw(this, e)
  }
  private objectVirtual(r: Ref): Unit {
    return this.object(r, false, r.id)
  }
  choose(p: Side, item: Item, opts: Option[]) {
    if (opts.length) this.d.choice = { player: p.id, item, opts }
  }
  queue(group: Group, opt: Option) {
    const { source, controller } = group
    const stackId = this.uid()
    this.record({
      kind: 'trigger',
      stackId,
      source: this.unit(source.id)?.id,
      seat: controller,
      n: source.n,
      targets: this.publicTargets(opt.targets),
    })
    this.d.stack.push({
      ...opt,
      id: stackId,
      source,
      controller,
      kind: 'trigger',
      second: false,
      hour: false,
    })
    this.d.pending.splice(this.d.pending.indexOf(group), 1)
  }
  copy(item: Item, opt: Option) {
    const stackId = this.uid()
    this.d.stack.push({ ...item, ...opt, id: stackId, kind: 'spell', copy: true })
    this.record({
      kind: 'cast',
      stackId,
      seat: item.controller,
      n: item.source.n,
      targets: this.publicTargets(opt.targets ?? item.targets),
    })
    this.log(`${this.card(item.source).name} is copied.`)
  }
  cancel(item: Item, hand = false) {
    const idx = this.d.stack.findIndex((i) => i.id === item.id)
    if (idx < 0) return
    this.d.stack.splice(idx, 1)
    this.record({
      kind: 'cancel',
      stackId: item.id,
      seat: item.controller,
      n: item.source.n,
      targets: [],
    })
    const p = this.side(item.source.owner)
    if (item.kind === 'spell' && !item.copy)
      (hand ? p.hand : p.grave).push({ ...item.source, id: this.uid() })
    this.log(`${this.card(item.source).name} ${hand ? 'returns to hand' : 'is countered'}.`)
  }
  finish(item: Item) {
    const p = this.side(item.controller)
    const c = this.card(item.source)
    if (item.mode === 'world-law' || item.mode === 'law-bottom') return resolveLaw(this, p, item)
    if (
      item.kind === 'spell' &&
      (c.kind === 'creature' || (c.subtype !== 'Sorcery' && c.subtype !== 'Instant'))
    ) {
      this.enter(p, item.source, false, item)
      return
    }
    effects.resolve(this, item)
    // A suspended spell is still resolving, unavailable for graveyard retrieval.
    if (!this.d.choice && item.kind === 'spell' && !item.copy)
      this.side(item.source.owner).grave.push({ ...item.source, id: this.uid() })
  }
  chooseOption(opt: Option) {
    const { item } = this.d.choice!
    delete this.d.choice
    this.finish({ ...item, ...opt, kind: 'choice' })
    if (!this.d.choice && item.kind === 'spell' && !item.copy)
      this.side(item.source.owner).grave.push({ ...item.source, id: this.uid() })
    if (this.d.choice) {
      // Preserve the resolving spell across nested decisions.
      const next = this.d.choice as NonNullable<BellDuel['choice']>
      if (item.kind === 'spell') next.item.kind = 'spell'
    }
  }

  /** Enumerate distinct payment patterns by school, avoiding exponential subsets
   * of interchangeable basics. Reserve rainbow sources for missing symbols. */
  plans(p: Side, cost: number, symbols: School[] = [], excludeId?: string): Payment[] {
    const groups = new Map<string, Unit[]>()
    let mana = p.mana
    for (const u of p.field)
      if (!u.tapped && u.id !== excludeId && (this.isLand(u) || this.prism(u))) {
        const school = this.prism(u) ? 'Prism' : this.card(u).school
        const group = groups.get(school) ?? []
        group.push(u)
        groups.set(school, group)
        mana++
      }
    if (mana < cost || cost < symbols.length) return []
    const mandatory: string[] = []
    for (const s of symbols) {
      const u = groups.get(s)?.shift() ?? groups.get('Prism')?.shift()
      if (!u) return []
      mandatory.push(u.id)
    }
    const generic = cost - symbols.length
    const hours = Math.min(generic, p.mana)
    const pool = [...groups.values()].filter((a) => a.length)
    const ways: Payment[] = []
    const take = (taps: string[], index: number, left: number) => {
      if (!left) {
        const paid = new Map<School | 'Prism', number>()
        for (const id of taps) {
          const u = this.unit(id)!
          const key = this.prism(u) ? 'Prism' : this.card(u).school
          paid.set(key, (paid.get(key) ?? 0) + 1)
        }
        const label = [
          ...(hours ? [hours + ' colorless'] : []),
          ...[...paid].map(([s, n]) => n + ' ' + (s === 'Prism' ? 'mana of any color' : color(s))),
        ].join(' + ')
        const score =
          8 -
          (paid.get('Prism') ?? 0) -
          [...groups].filter(
            ([s, g]) =>
              g.length &&
              g.every((u) => taps.includes(u.id)) &&
              p.hand.some((r) => this.card(r).symbols?.includes(s as School)),
          ).length
        ways.push({ taps, hours, label, score })
        return
      }
      if (index === pool.length) return
      const group = pool[index]
      for (let n = Math.min(left, group.length); n >= 0; n--)
        take([...taps, ...group.slice(0, n).map((u) => u.id)], index + 1, left - n)
    }
    take(mandatory, 0, generic - hours)
    return ways.sort((a, b) => b.score - a.score)
  }
  apply(p: Side, plan: Payment) {
    p.mana -= plan.hours
    if (plan.hours) p.spent = true
    for (const id of plan.taps) this.unit(id)!.tapped = true
  }
  pay(p: Side, n: number) {
    const plan = this.plans(p, n)[0]
    if (!plan) return false
    this.apply(p, plan)
    return true
  }
  canPay(p: Side, n: number) {
    return this.plans(p, n).length > 0
  }
}
