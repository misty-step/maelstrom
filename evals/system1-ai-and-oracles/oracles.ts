import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import {
  fight,
  duelView,
  targets,
  canCast,
  type CombatAction,
  type Unit,
  type Duel,
} from '../../src/duel'
import { mechanicText, type Mechanic, type Signature } from '../../src/mechanic'
import { cardRules, costLabel, printed } from '../../src/rules'
import { generateWorld, type Card, type School } from '../../src/world'
import { landCard } from '../../src/edition'
import { designSet } from '../../src/designSet'
import { duel, recipes } from './game'

// Frozen, independently transcribed contract. Never use readyFor, combatBonus,
// worldDamage, payment or the engine's target list to compute an expectation.
const when = {
  land: 'you play a land',
  enter: 'a creature enters under your control',
  spell: 'you cast a noncreature spell',
  attack: 'you attack with one or more creatures',
  block: 'you block with one or more creatures',
  fall: 'a creature you control dies',
  answer: 'you cast a reaction while another spell is pending',
  second: 'you cast your second nonland card of the turn',
}
const gate = {
  always: '',
  company: 'you control at least two creatures',
  diverse: 'you control lands of at least two colors',
  behind: 'your life is no higher than your opponent’s',
  rich: 'you control at least four lands',
  grave: 'you have at least two cards in your discard pile',
}
const grants = {
  draw: ['draw a card', 0, 0, 1],
  mend: ['gain 3 life', 3, 0, 0],
  spark: ['deal 2 damage to your opponent', 0, -2, 0],
  drain: ['deal 1 damage to your opponent and gain 1 life', 1, -1, 0],
} as const
const base = generateWorld([], [], 9003)
const cards = base.cards
const find = (school: School, art: number) => cards.find((c) => c.school === school && c.art === art)!
const land = (school: School = 'Ember') => landCard(school, 9003)
const plain: Card = { ...find('Ember', 0), keyword: undefined, power: 1, health: 5, cost: 1 }
function body(id: string, signature?: Signature): Unit {
  const card: Card = {
    ...plain,
    signature,
    signatureName: 'Meridian',
    keyword: signature === 'spark' ? 'Lifesteal' : undefined,
  }
  return {
    id,
    card,
    attack: 1,
    health: 5,
    maxHealth: 5,
    tapped: false,
    sick: false,
    frozen: 0,
    ward: false,
  }
}
function start(m: Mechanic) {
  const g = duel(m)
  for (const s of g.sides) {
    s.deck = Array(10).fill(land())
    s.lands = [land(), land(), land(), land('Tide')]
    s.mana = s.maxMana = 4
    s.grave = [plain, plain]
  }
  return g
}
const play = (g: Duel, target?: string) => fight(g, g.priority, { type: 'cast', index: 0, target })
const end = (g: Duel) => fight(g, g.priority, { type: 'attack', attackers: [] })
function reject(g: Duel, action: CombatAction, id = g.priority) {
  const before = JSON.stringify(g)
  let refused = false
  try {
    fight(g, id, action)
  } catch (e) {
    if (!(e instanceof Error) || e instanceof TypeError) throw e
    refused = true
  }
  return refused && JSON.stringify(g) === before
}
function cite(file: string, fragment: string) {
  const path = 'src/' + file
  const lines = readFileSync('../../' + path, 'utf8').split('\n')
  const line = lines.findIndex((s) => s.includes(fragment))
  assert(line >= 0, fragment)
  return path + ':' + (line + 1)
}
const line = (fragment: string) => cite('duel.ts', fragment)
const eventLine = {
  land: "triggerWorld(duel, 'land'",
  enter: "triggerWorld(duel, 'enter'",
  attack: "triggerWorld(duel, 'attack'",
  block: "triggerWorld(duel, 'block'",
  fall: "triggerWorld(duel, 'fall'",
  spell: "triggerWorld(duel, 'spell'",
  answer: "triggerWorld(duel, 'answer'",
  second: "triggerWorld(duel, 'second'",
}
type Check = { label: string; want: string; got: string; ok: boolean }
function record() {
  const checks: Check[] = []
  return {
    checks,
    test(label: string, want: unknown, got: unknown) {
      const show = (a: unknown) => (Array.isArray(a) ? a.join(' / ') : String(a))
      checks.push({
        label,
        want: show(want),
        got: show(got),
        ok: JSON.stringify(want) === JSON.stringify(got),
      })
    },
  }
}
function audit(m: Mechanic) {
  const { checks, test } = record()
  const { timing: t, condition: c, reward: r } = m
  const [effect, hp, enemy, draw] = grants[r]
  const text = mechanicText(m)
  test(
    'Printed contract',
    'Once each turn, when ' + when[t] + (gate[c] ? ' and ' + gate[c] : '') + ', ' + effect + '.',
    text,
  )
  // Block, answer and fall belong to the nonactive player. Keep a land
  // in the active hand to stop automatic cleanup after combat.
  function witness(mode: 'boundary' | 'denied' | 'spent' | 'chain' | 'fatigue') {
    const g = start(m),
      [a, b] = g.sides
    const s = ['block', 'answer', 'fall'].includes(t) ? b : a,
      foe = s === a ? b : a
    const fails = mode === 'denied',
      chain = mode === 'chain',
      empty = mode === 'fatigue'
    if (mode === 'spent') s.mechanicUsed = true
    if (empty) {
      s.deck = []
      s.fatigue = 1
    }
    const count = (fails ? 1 : 2) - Number(t === 'enter' || t === 'second')
    s.units = chain
      ? [body('root', 'grow'), body('shell', 'ward'), body('bat', 'spark'), body('sun', 'mend')]
      : Array.from({ length: count }, (_, i) => body('ally' + i))
    if (t === 'fall') s.units.push({ ...body('victim', 'mend'), health: 1 })
    foe.units = [body('dummy')]
    if (c === 'behind' && fails) s.life++
    if (c === 'grave') s.grave = Array((fails ? 1 : 2) - Number(t === 'fall')).fill(plain)
    if (c === 'diverse' || c === 'rich' || t === 'land') {
      const size = (fails && c === 'rich' ? 3 : 4) - Number(t === 'land')
      s.lands = Array(size).fill(land())
      if (t !== 'land' && !(c === 'diverse' && fails)) s.lands[size - 1] = land('Tide')
      s.mana = s.maxMana = size
    }
    const burn = find('Ember', 16)
    a.hand = [land()]
    if (t === 'land') a.hand = [land(fails && c === 'diverse' ? 'Ember' : 'Tide')]
    if (t === 'spell') a.hand = [burn]
    if (t === 'enter') a.hand = [plain]
    if (t === 'second') {
      a.hand = [plain, plain]
      play(g)
    }
    if (t === 'fall') a.hand = [burn]
    if (t === 'answer') {
      b.hand = [burn]
      a.hand = [plain]
      play(g)
    }
    if (t === 'block') fight(g, 'a', { type: 'attack', attackers: ['dummy'] })
    const triggers = () =>
      g.events.filter(
        (e) => e.type === 'trigger' && e.side === s.id && e.text?.startsWith(m.name) && !e.card,
      ).length
    test(mode + ' · no early trigger', 0, triggers())
    const before = [s.life, foe.life, s.deck.length, s.hand.length, s.mana]
    const first = s.units[0]?.id
    if (t === 'attack') fight(g, 'a', { type: 'attack', attackers: s.units.map((u) => u.id) })
    else if (t === 'block') fight(g, 'b', { type: 'block', blocks: { dummy: first } })
    else play(g, t === 'fall' ? 'victim' : t === 'spell' || t === 'answer' ? 'dummy' : undefined)
    const earns = !fails && mode !== 'spent'
    const drawn = earns && !empty ? draw : 0
    const payment = {
      attack: 0,
      block: 0,
      land: 1,
      fall: 0,
      spell: -2,
      answer: -2,
      enter: -1,
      second: -1,
    }[t]
    test(
      mode + ' · triggers / life / rival / draws / hand / mana',
      [
        +earns,
        (earns ? hp : 0) + (chain ? 3 : 0) - (empty ? 2 : 0),
        (earns ? enemy : 0) - (chain ? 1 : 0),
        drawn,
        drawn - Number(payment !== 0),
        payment,
      ],
      [
        triggers(),
        s.life - before[0],
        foe.life - before[1],
        before[2] - s.deck.length,
        s.hand.length - before[3],
        s.mana - before[4],
      ],
    )
    if (chain) {
      test(
        'Growth / toughness / Shield / signatures',
        [2, 6, true, 4],
        [
          s.units[0].attack,
          s.units[0].maxHealth,
          s.units[1].ward,
          g.events.filter((e) => e.type === 'trigger' && e.side === s.id && e.card?.signature).length,
        ],
      )
    }
    if (t === 'answer' || t === 'spell') test(mode + ' · targeted health', 3, foe.units[0].health)
    if (t === 'fall')
      test(
        mode + ' · casualty removed',
        false,
        s.units.some((u) => u.id === 'victim'),
      )
    if (mode === 'boundary') {
      if (g.phase === 'block') fight(g, 'b', { type: 'block', blocks: {} })
      test('Once per turn · latched', true, !!s.mechanicUsed)
      if (g.turn === 1) end(g)
      test('Next turn · reopened', [2, false], [g.turn, !!s.mechanicUsed])
    }
  }
  witness('boundary')
  if (c !== 'always') witness('denied')
  witness('spent')
  witness('chain')
  if (r === 'draw') witness('fatigue')
  // An unrelated action with all gates open must not pay. For land, use
  // creature entry instead. Also verify the actual paid reaction path.
  const g = start(m),
    [a, b] = g.sides
  a.units = [body('own'), body('extra')]
  a.hand = [t === 'land' ? plain : land()]
  play(g)
  test('Wrong event', false, !!a.mechanicUsed)
  const burn = find('Ember', 16)
  a.hand = [burn]
  b.units = [body('opposing')]
  const view = () => duelView(g, 'a')
  test(
    'Wick Comet · price and targets',
    ['{1}{R}', 'b', 'opposing'],
    [costLabel(burn), ...targets(view(), 0)],
  )
  const cast = { type: 'cast' as const, index: 0, target: 'b' }
  test(
    'Wrong seat / friendly / missing target',
    [true, true, true],
    [
      reject(g, cast, 'b'),
      reject(g, { ...cast, target: 'own' }),
      reject(g, { ...cast, target: undefined }),
    ],
  )
  test(
    'Double tap / underpay',
    [true, true],
    [reject(g, { ...cast, lands: [1, 1] }), reject(g, { ...cast, lands: [1] })],
  )
  a.lands = a.lands.map(() => land('Tide'))
  test('Wrong color rejected', true, reject(g, cast))
  a.lands[1] = land()
  const mana = a.mana,
    life = b.life
  a.mechanicUsed = true
  fight(g, 'a', cast)
  test('Mana spent / damage', [2, 2], [mana - a.mana, life - b.life])
  a.hand = [burn]
  a.lands[2] = land()
  test('No second payment', true, reject(g, { ...cast, lands: [1, 2] }))
  // A real stack chain. The first creature resolves, the second nonland
  // is countered, then a third is cast through the same latch. All gates
  // are open, including tied life. The two casters earn independently.
  const stack = start(m),
    [left, right] = stack.sides
  left.units = [body('first'), body('other')]
  right.units = [body('second'), body('last')]
  left.lands.push(land(), land())
  left.maxMana = left.mana = 6
  right.lands[1] = land('Tide')
  left.hand = [plain, burn]
  play(stack)
  right.hand = [find('Tide', 18)]
  play(stack, 'b')
  const mine = Number(['enter', 'spell', 'second'].includes(t))
  const theirs = Number(['spell', 'answer'].includes(t))
  test(
    'Pending · priority / stack / trigger already paid',
    ['b', 1, mine],
    [stack.priority, stack.stack?.length, Number(!!left.mechanicUsed)],
  )
  const locked = duelView(stack, 'b')
  test('Undertow · exact blue threshold', true, targets(locked, 0).includes('undertow'))
  right.lands[1] = land()
  test(
    'One blue short · counter refused',
    true,
    reject(stack, { type: 'cast', index: 0, target: 'undertow' }),
  )
  right.lands[1] = land('Tide')
  play(stack, 'undertow')
  test(
    'Countered · stack / discards / mana',
    [0, 3, 3, 3, 2],
    [stack.stack?.length, left.grave.length, right.grave.length, left.mana, right.mana],
  )
  left.hand.unshift(burn)
  play(stack, 'b')
  test(
    'Recast · triggers by seat / life totals / draws',
    [
      mine,
      theirs,
      20 + mine * hp + theirs * enemy,
      18 + theirs * hp + mine * enemy,
      mine * draw,
      theirs * draw,
    ],
    [left, right]
      .map((side) => stack.events.filter((e) => e.side === side.id && e.type === 'trigger').length)
      .concat(left.life, right.life, 10 - left.deck.length, 10 - right.deck.length),
  )
  const refs = [
    cite('mechanic.ts', t + ": '" + when[t]),
    cite('mechanic.ts', c + ": '" + gate[c]),
    cite('mechanic.ts', r + ": '" + effect),
    line(eventLine[t]),
    line("case '" + r + "':"),
  ]
  return { t, c, r, text, refs, checks, ok: checks.every((x) => x.ok) }
}

function omissions() {
  return (['frost', 'blast', 'rally'] as const).map((kind) => {
    const frost = kind === 'frost',
      blast = kind === 'blast'
    const card = frost ? find('Tide', 18) : find(blast ? 'Ember' : 'Bloom', 22)
    const { checks, test } = record()
    // Actual casts in a world whose timing cannot fire in this main phase.
    function attempt(control: boolean) {
      const g = start(recipes.find((m) => m.timing === 'block')!),
        [a, b] = g.sides
      a.lands = Array(8).fill(land(card.school))
      a.maxMana = a.mana = 8
      a.hand = [land(card.school), card]
      play(g)
      if (frost) {
        b.units = [body('ice')]
        if (!control) {
          a.hand.unshift(card)
          play(g, 'ice')
          assert.equal(b.units[0].frozen, 2)
        }
      } else if (control) (blast ? b : a).units = [body('test')]
      const v = duelView(g, 'a'),
        legal = canCast(v, 0)
      const action = { type: 'cast' as const, index: 0, target: frost ? 'ice' : undefined }
      let accepted = true
      try {
        fight(g, 'a', action)
      } catch (e) {
        if (!(e instanceof Error) || !e.message.includes('cannot play')) throw e
        accepted = false
      }
      const exception = frost ? /unfrozen|not frozen/i : /only if|at least one|must control/i
      const expected = control || !exception.test(cardRules(card))
      test(
        (control ? 'Control' : 'Edge') + ' · legal / accepted',
        [expected, expected],
        [legal, accepted],
      )
      if (control)
        test(
          frost ? 'Turns frozen' : 'Bonus draw',
          frost ? 2 : 1,
          frost ? b.units[0].frozen : 10 - a.deck.length,
        )
    }
    attempt(true)
    attempt(false)
    return {
      kind,
      card: card.name,
      price: costLabel(card),
      text: cardRules(card),
      checks,
      refs: frost
        ? [
            cite('rules.ts', 'Freeze target opposing'),
            line('filter((unit) => !unit.frozen).map'),
            cite('Battle.tsx', 'You need an unfrozen'),
          ]
        : [
            blast
              ? cite('world.ts', 'damage to each enemy creature.')
              : cite('rules.ts', 'Each creature you control gets'),
            cite('edition.ts', 'Then draw a card for each'),
            line("if (card.effect === '" + kind + "' && !"),
          ],
    }
  })
}

// The compact face is a different print surface. Compare the same legend
// before and after the compositor assigns a signature, in an attack world.
function legend() {
  const signed = designSet(base, ['Sky'], []).cards.find((c) => c.art === 15 && c.school === 'Ember')!
  const original = find('Ember', 15)
  const { checks, test } = record()
  for (const card of [original, signed]) {
    const g = start(recipes.find((m) => m.timing === 'attack')!),
      a = g.sides[0]
    a.units = [body('ally')]
    a.hand = [card]
    a.lands = Array(8).fill(land())
    a.mana = a.maxMana = 8
    play(g)
    const label = card.signature ? 'Signed' : 'Plain'
    test(
      label + ' · full rule / power / health',
      [true, 2, 6],
      [cardRules(card).includes('each other creature'), a.units[0].attack, a.units[0].health],
    )
    test(label + ' · face mentions growth', true, printed(card).includes('+1/+1'))
  }
  return {
    kind: 'legend',
    card: signed.name,
    price: costLabel(signed),
    text: printed(signed),
    checks,
    refs: [
      cite('rules.ts', 'return [ability, signatureText'),
      cite('edition.ts', 'each other creature you control gets'),
      line('for (const ally of caster.units)'),
    ],
  }
}

// Smoke-test every slot in one real generated set. Read amounts from the
// inspection text and prices from the face. Keep the world dormant.
function specimen(card: Card) {
  const g = start(recipes.find((m) => m.timing === 'block')!),
    [a, b] = g.sides
  const { test, checks } = record(),
    text = cardRules(card),
    price = costLabel(card)
  const tokens = price.match(/[0-9]+|[WRUGB]/g)!
  const cost = tokens.reduce((s, x) => s + (Number(x) || 1), 0)
  const color = { Ember: 'R', Dawn: 'W', Bloom: 'G', Tide: 'U', Dusk: 'B' }[card.school]
  const pips = tokens.filter((x) => x === color).length
  a.mana = a.maxMana = 10
  a.lands = Array(10).fill(land(card.school))
  a.units = [body('ally')]
  b.units = [body('enemy')]
  a.hand = [card]
  const target = /^Target creature you control/i.test(text)
    ? 'ally'
    : /target (opposing )?creature/i.test(text)
      ? 'enemy'
      : undefined
  const table = duelView(g, 'a')
  test(
    'Legal targets',
    target === 'ally'
      ? ['ally']
      : target === 'enemy'
        ? text.startsWith('Freeze')
          ? ['enemy']
          : ['b', 'enemy']
        : [],
    targets(table, 0),
  )
  const other = land(card.school === 'Ember' ? 'Tide' : 'Ember')
  a.lands.fill(other, pips - 1)
  test('One pip short', true, reject(g, { type: 'cast', index: 0, target }))
  a.lands[pips - 1] = land(card.school)
  play(g, target)
  test('Mana / taps', [cost, cost], [10 - a.mana, a.spent.length])
  const n = Number(text.match(/\d+/)?.[0])
  if (card.kind === 'creature') {
    const u = a.units[1]
    test(
      'Printed body',
      [card.power, card.health, !text.includes('Haste'), text.includes('Shield')],
      [u.attack, u.health, u.sick, u.ward],
    )
    test(
      'Entry life / ally',
      [text.includes('gain 1 life for each') ? 2 : 0, text.includes('each other creature') ? 2 : 1],
      [a.life - 20, a.units[0].attack],
    )
  } else if (card.art === 19 || card.art === 20) {
    test(
      'Permanent / draw / damage',
      [1, +text.includes('draw a card'), +text.includes('deals 1 damage')],
      [a.permanents.length, 10 - a.deck.length, 20 - b.life],
    )
    a.hand = [plain]
    a.lands = a.lands.map(() => land())
    play(g)
    test('First creature', text.includes('first creature') ? 2 : 1, a.units[1].attack)
  } else {
    const gain = Number(text.match(/gain (\d+) life/i)?.[1] ?? 0)
    const damage = text.startsWith('Deal') ? (target || text.includes('each enemy') ? n : 0) : 0
    const grow = text.includes('gets +') ? n : 0
    test(
      'Life / rival / cards / damage / freeze / growth',
      [
        gain,
        text.startsWith('Deal') && !damage ? n : 0,
        text.startsWith('Draw') ? n : 0,
        damage,
        text.startsWith('Freeze') ? n : 0,
        grow,
      ],
      [
        a.life - 20,
        20 - b.life,
        10 - a.deck.length,
        5 - (b.units[0]?.health ?? 0),
        b.units[0]?.frozen ?? 0,
        a.units[0].attack - 1,
      ],
    )
  }
  return { card: card.name, text, price, checks }
}

export function run() {
  const ledger = recipes.map(audit)
  assert.equal(new Set(ledger.map((x) => x.text)).size, 192)
  return { ledger, gaps: [...omissions(), legend()], specimens: cards.map(specimen) }
}
