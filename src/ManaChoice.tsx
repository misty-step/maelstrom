import { manaText } from './Mana'
import { manaNotation } from './manaCost'
import { color, colorName } from './colors'
import { useEffect, useRef, useState } from 'react'
import { Check, Mountain, RotateCcw, SlidersHorizontal, Snowflake, Sparkles, Waves } from 'lucide-react'
import { UNDERTOW } from './duel'
import { cardType, pips } from './edition'
import { castCost, payment, targets, validPayment, type BattleView } from './engine'
import { ManaCost, SchoolIcon } from './ui'
import './payment.css'

interface Props {
  battle: BattleView
  index: number
  disabled: boolean
  onCast: (lands?: number[], target?: string) => void
}

export function ManaChoice({ battle, index, disabled, onCast }: Props) {
  const [manual, setManual] = useState<number[] | null>(null)
  const editor = useRef<HTMLDivElement>(null)
  const expanded = manual !== null
  useEffect(() => {
    if (expanded) editor.current?.scrollIntoView?.({ block: 'nearest' })
  }, [expanded])
  const card = battle.hand[index]
  const { lands, spent } = battle.you
  const modern = battle.edition === 2
  const land = modern && cardType(card) === 'Land'
  const cost = castCost(battle, index)
  const suggested = payment(battle, index)
  if (!suggested) return null

  // Payment lists compulsory symbols first. Switching between identical
  // basic lands never changes what the player can cast next.
  const required = pips(card)
  const compulsory = suggested.slice(0, required)
  const available = lands.map((_, i) => i).filter((i) => !spent.includes(i))
  const choices =
    battle.stack !== undefined &&
    cost > required &&
    available.length > cost &&
    new Set(available.filter((i) => !compulsory.includes(i)).map((i) => lands[i].school)).size > 1
  const picked = choices ? manual : null
  const slots = picked ?? suggested
  const valid = !picked || validPayment(battle, index, picked)
  const needed = Math.max(0, required - slots.filter((i) => lands[i].school === card.school).length)
  const remaining = cost - slots.length
  const legal = targets(battle, index)
  const counter = legal.includes(UNDERTOW) ? battle.stack?.at(-1)?.card : undefined
  const action = counter ? 'Counter ' + counter.name : legal.length ? 'Choose target' : 'Cast'
  const primary = (
    <button
      type="button"
      className="btn primary wm-cast wm-play"
      onClick={() => onCast(picked ?? undefined, counter ? UNDERTOW : undefined)}
      disabled={disabled || !valid}
    >
      {land ? (
        <>
          <Mountain size={18} />
          Play land · {colorName(card.school)}
        </>
      ) : (
        <>
          {counter ? <Waves size={18} /> : <Sparkles size={18} />}
          <span>
            {action} · <ManaCost card={card} cost={cost} modern={modern} compact />
          </span>
          {modern && valid && (
            <span
              className="wm-cost"
              aria-label={'Uses ' + slots.map((i) => color(lands[i].school)).join(', ')}
            >
              {slots.map((i) => (
                <SchoolIcon key={i} school={lands[i].school} />
              ))}
            </span>
          )}
        </>
      )}
    </button>
  )
  return (
    <>
      {choices && (
        <div className="wm-payment" ref={editor}>
          <button
            type="button"
            className="wm-pay-toggle"
            disabled={disabled}
            aria-expanded={!!picked}
            onClick={() => setManual(picked ? null : compulsory)}
          >
            {picked ? <RotateCcw size={16} /> : <SlidersHorizontal size={16} />}
            {picked ? 'Use suggested' : 'Choose lands'}
          </button>
          {picked && (
            <>
              <div role="status">
                <b>
                  {slots.length} of {cost} selected
                </b>
                {needed > 0
                  ? manaText(
                      ' · Need ' +
                        manaNotation(
                          0,
                          Array.from({ length: needed }, () => card.school),
                        ),
                    )
                  : remaining > 0
                    ? ' · Any color'
                    : ' · Uncheck to swap'}
              </div>
              <div className="wm-pay-sources" role="group" aria-label="Choose lands to exhaust">
                {available.map((i) => {
                  const source = lands[i]
                  const selected = slots.includes(i)
                  const allowed = remaining > 0 && (remaining > needed || source.school === card.school)
                  return (
                    <button
                      key={i}
                      type="button"
                      aria-pressed={selected}
                      aria-label={colorName(source.school) + ' land ' + (i + 1) + ', ' + source.name}
                      disabled={disabled || (!selected && !allowed)}
                      onClick={() =>
                        setManual(selected ? slots.filter((slot) => slot !== i) : [...slots, i])
                      }
                    >
                      <SchoolIcon school={source.school} />
                      {colorName(source.school)}
                      <Check size={14} />
                    </button>
                  )
                })}
              </div>
            </>
          )}
        </div>
      )}
      {counter ? (
        <div className="wm-spell-modes">
          {primary}
          {legal.length > 1 && (
            <button
              type="button"
              className="btn"
              onClick={() => onCast(picked ?? undefined)}
              disabled={disabled || !valid}
            >
              <Snowflake size={18} />
              Freeze creature · <ManaCost card={card} cost={cost} modern={modern} compact />
            </button>
          )}
        </div>
      ) : (
        primary
      )}
    </>
  )
}
