import type { Game } from './runtime'
import type { Event, Item, Option, Side } from './model'
import type { Invocation } from '../world'
import { castOf, outcome } from './words'

export function checkLaw(g: Game, { p, kind, units, spell }: Event) {
  const w = g.world,
    law = w.bellLaw
  if (!law || p.law) return
  const matches = {
    solo: kind === 'attack' && units.length === 1,
    homecoming: kind === 'return' && units.some((u) => u.n < 126),
    response: kind === 'cast' && g.d.active !== p.id,
    raid: kind === 'attack' && units.length >= 2,
    sale: kind === 'sacrifice',
    bottle: kind === 'bottle',
    pair: kind === 'cast' && p.spells === 2,
    inherit: kind === 'counter',
    loss: kind === 'die',
    hit: kind === 'damage',
    guard: kind === 'block',
    craft: kind === 'cast' && !!spell && g.card(spell.source).kind === 'spell',
    muster: kind === 'enter' && units.some((u) => u.n === 127 || u.n === 128),
    titan: kind === 'enter' && units.some((u) => g.card(u).kind === 'creature' && g.power(u) >= 4),
  }
  if (!matches[law.event]) return
  // Consume the opportunity *before* the reward can cause more events.
  p.law = true
  const source = spell?.source ?? units[0]
  if (!w.design?.commission) {
    g.trigger(p, source, [{ label: w.ruleName, mode: 'world-law' }])
    return
  }
  const cast = castOf(w)
  const option = (reward: Invocation, id?: string): Option => {
    const u = id && g.unit(id)
    const self = reward === 'grow' || reward === 'ready'
    const subject = u ? g.card(u).name : ''
    const label = outcome(reward, cast).replace('this creature', subject)
    return {
      label: w.ruleName + ' · ' + (subject && !self ? subject + ' · ' : '') + label,
      mode: 'world-law',
      data: id ? [reward, id] : [reward],
      ...(self && id ? { targets: [id] } : {}),
      score:
        reward === 'grow'
          ? 3
          : reward === 'ready' && u && u.tapped
            ? 3
            : reward === 'drain' && g.foe(p).life === 1
              ? 10
              : reward === 'study' && !p.library.length
                ? -10
                : reward === 'discount' && (!p.hand.length || g.d.active !== p.id)
                  ? 0
                  : reward === 'summon'
                    ? 2
                    : 1,
    }
  }
  const choices = [option(law.reward)]
  for (const u of p.field) {
    const alternative = g.card(u).invocation
    if (alternative) choices.push(option(alternative, u.id))
  }
  g.trigger(p, source, choices)
}

export function resolveLaw(g: Game, p: Side, item: Item) {
  if (item.mode === 'law-bottom') {
    const selected = p.hand.find((c) => c.id === item.data?.[0])
    if (selected) p.library.push(g.take(selected.id))
    return
  }
  const reward = (item.data?.[0] as Invocation | undefined) ?? g.world.bellLaw?.reward
  if (!g.world.design?.commission) g.log(g.world.ruleName + ' resolves.')
  switch (reward) {
    case 'heal':
      g.gain(p, 2)
      break
    case 'hour':
      g.bottle(p, 1)
      break
    case 'drain':
      g.lose(g.foe(p), 1)
      break
    case 'mill':
      g.mill(p, 2)
      break
    case 'summon':
      g.token(p, 127)
      break
    case 'discount':
      p.nextReduction++
      break
    case 'study': {
      g.draw(p)
      if (p.failed) break
      g.choose(
        p,
        item,
        p.hand.map((c) => ({
          label: 'Bottom ' + g.card(c).name,
          data: [c.id],
          mode: 'law-bottom',
          score: g.card(c).art === 23 ? (p.field.length >= 5 ? 8 : 0) : g.card(c).cost,
        })),
      )
      break
    }
    case 'grow':
    case 'ready': {
      const u = p.field.find((c) => c.id === item.data?.[1])
      if (!u) {
        g.log(g.world.ruleName + ' lost its recipient.')
        break
      }
      if (reward === 'grow') g.counter(u)
      else {
        u.tapped = false
        u.dp++
        u.dh++
        g.record({ kind: 'boost', id: u.id, amount: 1 })
      }
    }
  }
}
