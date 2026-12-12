import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  BookOpen,
  Clock3,
  Copy,
  Eye,
  Feather,
  Flag,
  Gem,
  Heart,
  HeartPulse,
  Layers,
  Moon,
  ScrollText,
  Shield,
  ShieldCheck,
  Skull,
  Snowflake,
  Sparkles,
  Sword,
  Swords,
  Trophy,
  Undo2,
  X,
  Zap,
  ChevronsRight,
  GalleryHorizontalEnd,
} from 'lucide-react'
import type { Card } from './world'
import {
  canAttack,
  canBlock,
  canCast,
  castCost,
  targets,
  UNIT_LIMIT,
  type Action,
  type BattleView,
  type SideView,
  type Unit,
  type View,
} from './engine'
import { Art, CardFace, CardRow, Detail, Modal, Rule, SchoolIcon, hues } from './ui'
import { chime } from './audio'
import './battle.css'

interface Props {
  v: View
  act: (action: Action) => void
  busy: boolean
  inspect: (card: Card) => void
  showBracket: () => void
}

type Panel = 'journal' | 'concede' | 'guide' | 'own' | 'other' | 'hand'

const abilityIcon = {
  Flying: Feather,
  Guard: Shield,
  Lifesteal: HeartPulse,
  Venom: Skull,
  Trample: ChevronsRight,
  Vigilance: Eye,
  Haste: Zap,
}

function unavailable(b: BattleView, i: number) {
  const c = b.hand[i]
  if (b.priority !== b.you.id) return 'Wait for your turn to act.'
  if (b.phase === 'block' && c.kind === 'creature')
    return 'Only spells can be played while defending.'
  if (castCost(b, i) > b.you.mana) return 'You need ' + castCost(b, i) + ' mana.'
  if (c.kind === 'creature') return 'Your board already has ' + UNIT_LIMIT + ' creatures.'
  return 'No eligible targets in play.'
}

function Crest({
  side,
  own,
  targetable,
  choose,
  open,
}: {
  side: SideView
  own: boolean
  targetable: boolean
  choose: () => void
  open: () => void
}) {
  const { mana, maxMana, life, deckSize, handSize } = side
  const previous = useRef(life)
  const [delta, setDelta] = useState(0)
  useEffect(() => {
    const n = life - previous.current
    previous.current = life
    if (!n) return
    setDelta(n)
    const t = window.setTimeout(() => setDelta(0), 1200)
    return () => window.clearTimeout(t)
  }, [life])
  return (
    <div className={'wm-crest ' + (targetable ? 'wm-target' : '') + (delta < 0 ? ' wm-hit' : '')}>
      <button
        className="wm-portrait"
        onClick={targetable ? choose : open}
        title={
          targetable
            ? 'Hit ' + side.name
            : side.name + ' · ' + deckSize + ' in deck · ' + handSize + ' in hand'
        }
        aria-label={
          (targetable ? 'Target ' : 'View field and graveyard for ') +
          side.name +
          ', ' +
          life +
          ' life, ' +
          mana +
          ' mana, ' +
          deckSize +
          ' in deck, ' +
          handSize +
          ' in hand'
        }
      >
        <span key={life} className="wm-hp">
          <Heart size={17} fill="currentColor" />
          {life}
          {delta !== 0 && (
            <span className={'wm-splash ' + (delta > 0 ? 'heal' : '')}>
              {delta > 0 ? '+' + delta : delta}
            </span>
          )}
        </span>
        <span className="wm-who">
          <b>{own ? 'You' : side.name}</b>
          <span className="wm-counts">
            <Layers size={13} />
            {deckSize} <Copy size={13} />
            {handSize}
          </span>
        </span>
        <span className="wm-crystals" aria-hidden="true">
          {Array.from({ length: Math.max(maxMana, mana) }, (_, i) => (
            <i key={i} className={i >= mana ? 'spent' : i >= maxMana ? 'bonus' : ''} />
          ))}
        </span>
        <span
          className="wm-mana"
          title={mana > maxMana ? 'Includes 1 bonus mana' : mana + ' of ' + maxMana + ' mana'}
        >
          <Gem size={17} />
          {mana}
          <small>{'/' + maxMana}</small>
        </span>
      </button>
    </div>
  )
}

type Pairs = Record<string, string>
type Defense = { pairs: Pairs; pending: string | null }
const noDefense: Defense = { pairs: {}, pending: null }

/** Keep a half-selected block local until both ends are legal. A defensive spell
 * can remove a declared attacker between selections, invalidating an old pair. */
export function blockPlan(b: BattleView, selection: Defense) {
  const attackers = b.foe.units.filter((a) => b.attackers.includes(a.id))
  const edges = attackers.flatMap((a) =>
    b.you.units.filter((d) => canBlock(d, a)).map((d) => [a.id, d.id]),
  )
  const pairs: Pairs = {}
  for (const [a, d] of edges) {
    if (selection.pairs[a] === d && !Object.values(pairs).includes(d)) pairs[a] = d
  }
  const pending = edges.flat().find((id) => id === selection.pending) ?? null
  const choices = new Set(edges.filter((e) => !pending || e.includes(pending)).flat())
  const pairedWith = (id: string) => Object.keys(pairs).find((a) => a === id || pairs[a] === id)

  function choose(id: string): Defense | null {
    if (!choices.has(id)) return null
    if (id === pending) return { pairs, pending: null }
    const next = { ...pairs }
    const old = pairedWith(id)
    if (old) delete next[old]
    if (!pending) return { pairs: next, pending: old ? null : id }
    const [a, d] = b.attackers.includes(id) ? [id, pending] : [pending, id]
    next[a] = d
    return { pairs: next, pending: null }
  }

  let damage = 0,
    healing = 0
  for (const a of attackers) {
    const d = b.you.units.find((u) => u.id === pairs[a.id])
    if (!d) damage += a.attack
    else {
      if (a.card.keyword === 'Trample') damage += Math.max(0, a.attack - d.health)
      if (d.card.keyword === 'Lifesteal' && !a.ward) healing += d.attack
    }
  }
  // The same guard protects both the keyboard and the primary action.
  const submit =
    pending || b.phase !== 'block' || b.priority !== b.you.id
      ? null
      : { type: 'block' as const, blocks: pairs }
  return { pairs, pending, choices, choose, pairedWith, damage, healing, submit }
}

export function Battle({ v, act, busy, inspect, showBracket }: Props) {
  const b = v.battle!
  const { you, foe, hand, phase, attackers, priority } = b
  const arena = useRef<HTMLElement>(null)
  const [impact, setImpact] = useState<string[]>([])
  const [panel, setPanel] = useState<Panel | null>(null)
  const [detail, setDetail] = useState<number | null>(null)
  const [casting, setCasting] = useState<number | null>(null)
  const [swing, setSwing] = useState<string[]>([])
  const [defense, setDefense] = useState(noDefense)
  const plan = blockPlan(b, defense)
  const { pending: link, damage, healing } = plan
  const myTurn = priority === you.id
  const blocking = phase === 'block' && myTurn
  const attacking = phase === 'main' && myTurn
  const ready = you.units.filter(canAttack).map((u) => u.id)
  const targetList = casting === null ? [] : targets(b, casting)
  const assigned = Object.keys(plan.pairs)
  const playable = hand.filter((_, i) => canCast(b, i)).length
  const lethal = blocking && damage >= you.life + healing
  const power = you.units.reduce((n, u) => n + (swing.includes(u.id) ? u.attack : 0), 0)
  const focused = detail === null ? null : hand[detail]
  const cancelLink = () => setDefense({ pairs: plan.pairs, pending: null })
  const reset = () => {
    setDefense(noDefense)
    setSwing([])
    setCasting(null)
  }
  const cancel = () => (casting !== null ? setCasting(null) : link ? cancelLink() : reset())
  const end = () => {
    setPanel(null)
    setDetail(null)
  }
  function send(a: Action) {
    if (busy) return
    if (a.type === 'attack' && a.attackers.length) setImpact(a.attackers)
    if (a.type === 'block') setImpact([...attackers, ...Object.values(a.blocks)])
    if (a.type !== 'cast') reset()
    end()
    setCasting(null)
    act(a)
  }
  function cast(index: number) {
    if (busy || !canCast(b, index)) return
    end()
    cancelLink()
    if (targets(b, index).length) setCasting(index)
    else send({ type: 'cast', index })
  }
  function answer() {
    if (!myTurn || busy || casting !== null) return
    if (blocking && plan.submit) send(plan.submit)
    if (attacking) send({ type: 'attack', attackers: swing })
  }
  function chooseUnit(unit: Unit, own: boolean) {
    const { id } = unit
    if (casting !== null && targetList.includes(id))
      return send({ type: 'cast', index: casting, target: id })
    if (attacking && own && canAttack(unit) && casting === null) {
      chime()
      setSwing(swing.includes(id) ? swing.filter((s) => s !== id) : [...swing, id])
      return
    }
    if (blocking && casting === null) {
      const next = plan.choose(id)
      if (next) {
        chime()
        setDefense(next)
        return
      }
    }
    inspect(unit.card)
  }

  // A new priority window invalidates local selections, while unrelated remote
  // matches can update their own table without disturbing this one.
  useEffect(() => {
    reset()
    setDetail(null)
  }, [v.round, b.turn, phase])
  useEffect(() => {
    if (!impact.length) return
    const fade = window.setTimeout(() => setImpact([]), 270)
    return () => window.clearTimeout(fade)
  }, [impact])
  useEffect(() => {
    // Keyboard focus returns to the hand when a card dialog closes. Put it on a
    // legal target so choosing a spell doesn't require tabbing around the board.
    if (casting !== null)
      arena.current
        ?.querySelector<HTMLButtonElement>('.wm-target button, button.wm-target')
        ?.focus({ preventScroll: true })
  }, [casting])
  useEffect(() => {
    function press(e: KeyboardEvent) {
      if (
        busy ||
        e.defaultPrevented ||
        e.repeat ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector('dialog[open]')
      )
        return
      if (
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable || e.target.closest('input,textarea,select'))
      )
        return
      if (e.key === 'Escape') cancel()
      if (/^[1-9]$/.test(e.key) && hand[+e.key - 1]) {
        setCasting(null)
        setDetail(+e.key - 1)
      }
      if (e.key.toLowerCase() === 'a' && attacking && casting === null)
        setSwing(swing.length === ready.length ? [] : ready)
      if (e.key.toLowerCase() === 'h') setPanel('hand')
      if (e.key.toLowerCase() === 'l') setPanel('journal')
      if (e.key === ' ' && e.target === document.body) {
        e.preventDefault()
        answer()
      }
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  })

  const renderRow = (side: SideView, own: boolean) => (
    <div
      role="group"
      className={'wm-lane ' + (own ? 'friendly' : 'rival')}
      style={{ '--lane-size': Math.max(1, side.units.length) } as CSSProperties}
      aria-label={own ? 'Your creatures' : 'Opponent creatures'}
    >
      {side.units.length === 0 && (
        <span className="wm-vacant" aria-hidden="true">
          {own ? 'Your field' : foe.name + '’s field'}
        </span>
      )}
      {side.units.map((unit) => {
        const { id, card } = unit
        const declared = attackers.includes(id)
        const chosen = swing.includes(id)
        const blockId = blocking ? plan.pairedWith(id) : null
        const match = blockId ? attackers.indexOf(blockId) + 1 : null
        const targetable = targetList.includes(id)
        const active =
          casting === null &&
          ((attacking && own && canAttack(unit)) || (blocking && plan.choices.has(id)))
        const status = unit.frozen
          ? 'Frozen'
          : unit.tapped && !declared
            ? 'Spent'
            : unit.sick
              ? 'Resting'
              : null
        const keyword = card.keyword === 'Shield' ? null : card.keyword
        const Ability = keyword ? abilityIcon[keyword] : null
        const traits = [keyword, unit.ward ? 'Shield' : null, status].filter(Boolean).join(', ')
        const action = targetable
          ? 'Target'
          : !active
            ? 'Inspect'
            : attacking
              ? chosen
                ? 'Withdraw'
                : 'Attack with'
              : id === link
                ? 'Cancel pairing for'
                : link
                  ? 'Pair with'
                  : match
                    ? 'Unblock'
                    : 'Assign'
        return (
          <button
            key={id}
            disabled={busy}
            title={card.name + (traits ? ' · ' + traits : '')}
            onClick={() => chooseUnit(unit, own)}
            onContextMenu={(e) => {
              e.preventDefault()
              inspect(card)
            }}
            aria-label={
              action +
              ' ' +
              card.name +
              ', ' +
              unit.attack +
              ' power, ' +
              unit.health +
              ' health' +
              (traits ? ', ' + traits : '')
            }
            aria-pressed={chosen || id === link || !!match}
            className={[
              'wm-unit',
              impact.includes(id) ? 'lunging' : '',
              active ? 'ready' : '',
              declared || chosen ? 'striking' : '',
              match ? 'paired' : '',
              id === link || targetable ? 'wm-target' : '',
              unit.frozen ? 'iced' : '',
              unit.tapped && !declared ? 'spent' : '',
              (casting !== null && !targetable) || (link && !active) ? 'unavailable' : '',
            ].join(' ')}
            style={{ '--affinity': hues[card.school] } as CSSProperties}
          >
            <span className="wm-art">
              <Art card={card} />
            </span>
            <span className="wm-emblem">
              <SchoolIcon school={card.school} size={14} />
            </span>
            {(unit.ward || status) && (
              <span className="wm-status">
                {unit.ward && <ShieldCheck size={14} />}
                {unit.frozen > 0 ? (
                  <Snowflake size={13} />
                ) : unit.tapped && !declared ? (
                  <Moon size={13} />
                ) : unit.sick ? (
                  <Clock3 size={13} />
                ) : null}
              </span>
            )}
            {Ability && (
              <span className="wm-tag">
                <Ability size={13} />
                <span>{keyword}</span>
              </span>
            )}
            {(match || declared || chosen) && (
              <span className="wm-order">
                {match ? (
                  <>
                    <Shield size={13} />
                    {match}
                  </>
                ) : declared ? (
                  <>
                    <Sword size={13} />
                    {attackers.indexOf(id) + 1}
                  </>
                ) : (
                  <Swords size={15} />
                )}
              </span>
            )}
            <span className="wm-title">{card.name}</span>
            <span className="wm-stats">
              <b>{unit.attack}</b>
              <i />
              <b className={unit.health < unit.maxHealth ? 'hurt' : ''}>{unit.health}</b>
            </span>
          </button>
        )
      })}
    </div>
  )
  const prompt =
    casting !== null
      ? hand[casting]?.name
      : !myTurn
        ? phase === 'block'
          ? 'Waiting for blocks'
          : foe.name + '’s turn'
        : blocking
          ? link
            ? 'Pair creatures'
            : lethal
              ? 'Lethal damage'
              : 'Defend'
          : 'Your turn'
  const promptDetail =
    casting !== null
      ? targetList.includes(foe.id)
        ? 'Tap enemy life or a gold target'
        : 'Tap a gold target'
      : !myTurn
        ? b.log.at(-1)
        : blocking
          ? link
            ? attackers.includes(link)
              ? 'Tap a glowing blocker'
              : 'Tap a glowing attacker'
            : !attackers.length
              ? 'All attacks stopped'
              : assigned.length
                ? damage + ' through' + (healing ? ' · +' + healing + ' life' : '')
                : plan.choices.size
                  ? 'Pair attacker and blocker'
                  : playable
                    ? 'Cast a defensive spell'
                    : 'No legal blocks'
          : swing.length
            ? swing.length + ' attacking · ' + power + ' power'
            : ready.length
              ? 'Select attackers'
              : playable
                ? 'Play a glowing card'
                : 'Pass to your opponent'

  return (
    <section ref={arena} className="battle wm-board" aria-label="Duel">
      <div className="wm-ribbon">
        <button
          title="Battle log and concede"
          className="icon"
          aria-label="Battle log and concede"
          onClick={() => setPanel('journal')}
        >
          <ScrollText size={20} />
        </button>
        <Crest
          own={false}
          side={foe}
          targetable={targetList.includes(foe.id)}
          choose={() => send({ type: 'cast', index: casting!, target: foe.id })}
          open={() => setPanel('other')}
        />
        <button
          className="icon"
          aria-label="Tournament bracket"
          title="Tournament bracket"
          onClick={showBracket}
        >
          <Trophy size={20} />
        </button>
      </div>
      {renderRow(foe, false)}
      <div className={'wm-commands ' + (myTurn ? 'priority' : '')} aria-live="polite">
        <div
          className={'wm-caption ' + (lethal && !link && casting === null ? 'danger' : '')}
          key={b.turn + phase}
        >
          <span className="wm-turn" aria-label={'Turn ' + b.turn}>
            {b.turn}
          </span>
          <span>
            <b>{prompt}</b>
            <small>{promptDetail}</small>
          </span>
        </div>
        {myTurn && (
          <div className="wm-choices">
            {casting !== null || link ? (
              <button className="btn" onClick={cancel}>
                <X size={16} />
                Cancel
              </button>
            ) : (
              <>
                {attacking && !!ready.length && (
                  <button
                    className="btn"
                    aria-label={
                      swing.length === ready.length ? 'Clear attackers' : 'Select all attackers'
                    }
                    disabled={busy}
                    onClick={() => setSwing(swing.length === ready.length ? [] : ready)}
                  >
                    {swing.length === ready.length ? 'Clear' : 'All'}
                  </button>
                )}
                {blocking && assigned.length > 0 && (
                  <button
                    className="icon"
                    disabled={busy}
                    aria-label="Clear blocks"
                    onClick={reset}
                  >
                    <Undo2 size={18} />
                  </button>
                )}
                <button
                  className="btn primary"
                  disabled={busy}
                  onClick={answer}
                  title={
                    blocking
                      ? 'Resolve combat'
                      : swing.length
                        ? 'Attack and end your turn'
                        : 'End your turn without attacking'
                  }
                >
                  {blocking ? <Shield size={17} /> : swing.length ? <Swords size={17} /> : null}
                  {blocking
                    ? assigned.length
                      ? 'Block'
                      : damage
                        ? 'Take ' + damage
                        : 'Continue'
                    : swing.length
                      ? 'Attack'
                      : 'End turn'}
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {renderRow(you, true)}
      <div className="wm-ribbon">
        <button
          className="icon"
          onClick={() => setPanel('guide')}
          aria-label="Duel guide"
          title="Duel guide"
        >
          <BookOpen size={20} />
        </button>
        <Crest own side={you} targetable={false} choose={() => {}} open={() => setPanel('own')} />
        <button
          className="icon wm-hand-list"
          aria-label={'View all ' + hand.length + ' cards in your hand, ' + playable + ' playable'}
          title="View all cards in hand"
          onClick={() => setPanel('hand')}
        >
          <GalleryHorizontalEnd size={20} />
          {playable > 0 && <span>{playable}</span>}
        </button>
      </div>
      <div className="wm-hand" role="group" aria-label="Your hand">
        <div className="wm-cards">
          {!hand.length && <span className="wm-empty">Your hand is empty.</span>}
          {hand.map((card, i) => {
            const offset = i - (hand.length - 1) / 2
            const live = canCast(b, i)
            return (
              <button
                key={i + '-' + card.id}
                className={'wm-inhand ' + (live ? 'live' : '')}
                aria-label={
                  'Inspect ' +
                  card.name +
                  ' · ' +
                  castCost(b, i) +
                  ' mana' +
                  (live ? ' · playable' : '')
                }
                style={
                  {
                    '--tilt': Math.max(-7, Math.min(7, offset * 2)) + 'deg',
                    '--lower': Math.min(16, offset * offset * 1.5) + 'px',
                  } as CSSProperties
                }
                disabled={busy}
                onClick={() => {
                  setCasting(null)
                  setDetail(i)
                }}
              >
                <CardFace card={card} cost={castCost(b, i)} />
              </button>
            )
          })}
        </div>
      </div>
      {panel === 'hand' && (
        <Modal title="Your hand" close={end}>
          {!hand.length ? (
            <p className="muted">Your hand is empty.</p>
          ) : (
            <>
              <p>
                {playable} of {hand.length} playable now
              </p>
              <div className="wm-library">
                {hand.map((card, i) => (
                  <div key={i} className={canCast(b, i) ? 'live' : ''}>
                    <CardRow
                      card={{ ...card, cost: castCost(b, i) }}
                      click={() => {
                        end()
                        setCasting(null)
                        setDetail(i)
                      }}
                    />
                  </div>
                ))}
              </div>
            </>
          )}
        </Modal>
      )}
      {focused && detail !== null && (
        <Detail card={focused} close={end}>
          {focused.cost !== castCost(b, detail) && <p>Concord reduces the cost by 1 mana.</p>}
          {canCast(b, detail) ? (
            <button
              className="btn primary wm-cast wm-play"
              onClick={() => cast(detail)}
              disabled={busy}
            >
              <Sparkles size={18} />
              {targets(b, detail).length ? 'Choose target' : 'Cast'} · {castCost(b, detail)} mana
            </button>
          ) : (
            <p className="muted">{unavailable(b, detail)}</p>
          )}
        </Detail>
      )}
      {panel === 'guide' && (
        <Modal title="Duel guide" close={end}>
          <Rule world={v.world!} />
          <p>
            <b>Mana.</b> Refill and gain one capacity each turn, up to 10. The second player gets 1
            bonus mana on their first two turns. Control two creatures of a school to reduce its
            costs by 1, down to 1.
          </p>
          <p>
            <b>Attack.</b> Play cards from your hand, then tap your ready creatures to send them
            into combat. Attacking ends your turn. Creatures usually rest on entry and after
            attacking.
          </p>
          <p>
            <b>Defend.</b> Spend leftover mana on spells. Pair an attacker with a blocker, one to
            one. Tap a pair to undo. Unblocked power hits your life. Surviving creatures heal after
            combat.
          </p>
          <p>
            <b>Win.</b> Bring your opponent to zero life. Each draw from an empty deck deals
            escalating damage.
          </p>
          <p>
            Tap either life portrait to see that field and graveyard. Use the hand icon to see all
            your cards. Its green number counts playable cards.
          </p>
          <p className="muted">1–9 inspect · H hand · A select all · L log · Esc cancel</p>
        </Modal>
      )}
      {(panel === 'own' || panel === 'other') && (
        <Modal title={panel === 'own' ? 'Your field' : foe.name + '’s field'} close={end}>
          {(() => {
            const s = panel === 'own' ? you : foe
            return (
              <>
                <p>
                  {s.life} life · {s.deckSize} in deck · {s.handSize} in hand · {s.mana} mana
                </p>
                {!!s.fatigue && <p>Next draw costs {s.fatigue + 1} life.</p>}
                <h3>Creatures</h3>
                {!s.units.length && <p className="muted">No creatures in play.</p>}
                {s.units.map((u) => (
                  <CardRow
                    key={u.id}
                    card={{ ...u.card, power: u.attack, health: u.health }}
                    click={() => inspect(u.card)}
                  />
                ))}
                <h3>Graveyard</h3>
                {!s.grave.length && <p className="muted">The graveyard is empty.</p>}
                {s.grave
                  .slice()
                  .reverse()
                  .map((card, i) => (
                    <CardRow key={i} card={card} click={() => inspect(card)} />
                  ))}
              </>
            )
          })()}
        </Modal>
      )}
      {panel === 'journal' && (
        <Modal title="Battle log" close={end}>
          <div className="wm-journal">
            {b.log
              .slice()
              .reverse()
              .map((event, i) => (
                <p key={i}>{event}</p>
              ))}
          </div>
          <button className="btn wm-cast" onClick={() => setPanel('concede')}>
            <Flag size={16} />
            Concede duel
          </button>
        </Modal>
      )}
      {panel === 'concede' && (
        <Modal title="Concede this duel?" close={end}>
          <p>{foe.name} will win this match. The world stays in your archive.</p>
          <div className="row center">
            <button className="btn" onClick={() => send({ type: 'concede' })} disabled={busy}>
              Concede
            </button>
            <button className="btn primary" onClick={end}>
              Keep playing
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
