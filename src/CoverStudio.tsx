import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Copy, SlidersHorizontal, RotateCcw } from 'lucide-react'
import { LivingCover } from './Appearance'
import { ManaburnSelect } from './ManaburnSelect'
import { CardContext, CardFace, Modal } from './ui'
import type { Card } from './world'
import './coverStudio.css'

const prints = {
  vortex: 'The Turn of the Tide',
  orbit: 'Celestial Draft',
  ferry: 'The Ferryman',
  gate: 'The Fox Pass',
  owl: 'Night Orchard',
  pass: 'White Crossing',
  pilot: 'The Harbor Pilot',
  duel: 'Second Blood',
  wash: 'Wash Day',
  sleeve: 'Undertow',
  pins: 'The Mender',
  shoal: 'Paper Fish',
  queen: 'Coronation',
  hound: 'Vigil',
  boxer: 'Between Rounds',
  fire: 'Ignition',
  orbitfall: 'Reentry',
  flamingos: 'First Flight',
  noon: 'High Noon',
  pyramid: 'The Sun Temple',
  dusk: 'Last Light',
  crossing: 'The original crossing',
}
const cuts = { wash: 'Full bleed', round: 'Medallion', plate: 'Bookplate' }
const effects = {
  currents: 'Currents',
  cinders: 'Cinders',
  caustics: 'Caustics',
  still: 'Still',
}
const defaults = { print: 'vortex', cut: 'wash', motion: 'currents' } as const
type Study = { print: keyof typeof prints; cut: keyof typeof cuts; motion: keyof typeof effects }
const ids = Object.keys(prints) as Study['print'][]
export function readStudy(search: string): Study {
  const params = new URLSearchParams(search)
  const choice = <T extends string>(key: keyof Study, options: Record<T, string>, initial: T) => {
    const value = params.get(key)
    if (value === null) return initial
    if (!Object.hasOwn(options, value)) throw Error('Unknown ' + key + ' in this cover link.')
    return value as T
  }
  return {
    print: choice('print', prints, defaults.print),
    cut: choice('cut', cuts, defaults.cut),
    motion: choice('motion', effects, defaults.motion),
  }
}
function image(id: Study['print'], thumb = false) {
  return id === 'crossing'
    ? '/art/crossing.webp'
    : '/art/covers/' + id + (thumb ? '-thumb' : '') + '.webp'
}

// The gallery can try a painting in the real frame without editing a published set.
const studies: Card[] = [
  {
    name: prints.hound,
    id: 'study-hound',
    illustration: 'covers/hound',
    art: 0,
    bell: 1,
    kind: 'creature',
    subtype: 'Hound',
    school: 'Dawn',
    rarity: 'uncommon',
    cost: 3,
    power: 2,
    health: 4,
    keyword: 'Vigilance',
    text: 'Vigilance',
  },
  {
    name: prints.fire,
    id: 'study-fire',
    illustration: 'covers/fire',
    art: 0,
    bell: 2,
    kind: 'spell',
    school: 'Ember',
    rarity: 'common',
    cost: 2,
    power: 0,
    health: 0,
    effect: 'burn',
    amount: 3,
    text: 'Deal 3 damage to a creature.',
  },
]
export function OpeningPrint() {
  const gallery =
    location.pathname === '/' && new URLSearchParams(location.search).get('gallery') === 'hero'
  const [selection, select] = useState<Study | Error>(() => {
    try {
      return gallery ? readStudy(location.search) : defaults
    } catch (e) {
      return e as Error
    }
  })
  const [cards, showCards] = useState(false)
  const [folded, fold] = useState(false)
  const [status, announce] = useState('')
  const [failed, fail] = useState('')
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!gallery || selection instanceof Error) return
    const rail = strip.current
    const item = rail?.querySelector<HTMLButtonElement>('[aria-pressed=true]')
    if (rail && item) rail.scrollLeft = item.offsetLeft - rail.clientWidth / 2 + item.offsetWidth / 2
  }, [selection, folded, gallery])
  if (selection instanceof Error)
    return (
      <p role="alert" className="print-failure">
        {selection.message} <a href="/?gallery=hero">Reset gallery</a>
      </p>
    )
  const { print, cut, motion } = selection
  const update = (next: Partial<Study>) => {
    const value = { ...selection, ...next }
    const url = new URL(location.href)
    for (const [k, v] of Object.entries(value)) url.searchParams.set(k, v)
    history.replaceState(null, '', url)
    announce('')
    select(value)
  }
  const index = ids.indexOf(print)
  const step = (by: number) => update({ print: ids[(index + by + ids.length) % ids.length] })
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(location.href)
      announce('Copied')
    } catch {
      announce('Copy the URL from your address bar.')
    }
  }
  return (
    <>
      <div className="living-cover" data-cut={cut} aria-hidden="true">
        <picture className="cover-picture">
          {print === 'crossing' && (
            <source media="(prefers-color-scheme:dark)" srcSet="/art/crossing-night.webp" />
          )}
          <img
            key={print}
            className="crossing"
            alt=""
            src={image(print)}
            fetchPriority="high"
            onError={() => fail(print)}
            onLoad={() => fail('')}
          />
        </picture>
        {motion !== 'still' && <LivingCover form={motion} />}
      </div>
      {failed === print && (
        <p className="print-failure" role="alert">
          Couldn’t load {prints[print]}.{' '}
          <button className="link" onClick={() => location.reload()}>
            Retry
          </button>
        </p>
      )}
      {gallery && cards && (
        <Modal title="Card studies" close={() => showCards(false)} wide>
          <p>Vigil and Ignition in the game frame. These studies are outside the playable sets.</p>
          <div className="study-cards">
            <CardContext.Provider value={{ modern: true }}>
              {studies.map((card) => (
                <CardFace card={card} key={card.id} full />
              ))}
            </CardContext.Provider>
          </div>
        </Modal>
      )}
      {gallery &&
        (folded ? (
          <button className="btn study-toggle" onClick={() => fold(false)}>
            <SlidersHorizontal size={16} /> Edit cover
          </button>
        ) : (
          <aside className="study" aria-label="Cover gallery">
            <div className="study-bar">
              <div className="study-name" aria-live="polite">
                <small>
                  {String(index + 1).padStart(2, '0')} / {ids.length} ·{' '}
                  {['vortex', 'orbit', 'gate'].includes(print)
                    ? 'Nano Banana'
                    : print === 'crossing'
                      ? 'Manaburn'
                      : 'Midjourney'}
                </small>
                <strong>{prints[print]}</strong>
              </div>
              <button className="link study-frames" onClick={() => showCards(true)}>
                Card studies
              </button>
              <label>
                Layout
                <ManaburnSelect
                  aria-label="Layout"
                  placement="top-start"
                  triggerClassName="study-select-trigger"
                  value={cut}
                  onValueChange={(v) => update({ cut: v as Study['cut'] })}
                >
                  {Object.entries(cuts).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </ManaburnSelect>
              </label>
              <label>
                Motion
                <ManaburnSelect
                  aria-label="Motion"
                  placement="top-start"
                  triggerClassName="study-select-trigger"
                  value={motion}
                  onValueChange={(v) => update({ motion: v as Study['motion'] })}
                >
                  {Object.entries(effects).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </ManaburnSelect>
              </label>
              <button className="btn" onClick={copy} aria-label="Copy gallery link">
                <Copy size={15} />
                <span>{status === 'Copied' ? status : 'Copy link'}</span>
              </button>
              <button
                className="icon"
                aria-label="Reset cover"
                title="Reset"
                onClick={() => update(defaults)}
              >
                <RotateCcw size={17} />
              </button>
              <button
                className="icon"
                aria-label="Hide gallery controls"
                title="Hide gallery"
                onClick={() => fold(true)}
              >
                <ChevronDown />
              </button>
            </div>
            <div className="study-row">
              <button className="icon" aria-label="Previous cover" onClick={() => step(-1)}>
                <ChevronLeft />
              </button>
              <div
                className="study-strip"
                ref={strip}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                    e.preventDefault()
                    const by = e.key === 'ArrowRight' ? 1 : -1
                    step(by)
                    strip.current
                      ?.querySelectorAll('button')
                      [(index + by + ids.length) % ids.length]?.focus()
                  }
                }}
              >
                {ids.map((id) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={print === id}
                    aria-label={prints[id]}
                    title={prints[id]}
                    onClick={() => update({ print: id })}
                  >
                    <img alt="" src={image(id, true)} />
                  </button>
                ))}
              </div>
              <button className="icon" aria-label="Next cover" onClick={() => step(1)}>
                <ChevronRight />
              </button>
            </div>
            <div role="status" className={status === 'Copied' ? 'sr-only' : ''}>
              {status}
            </div>
          </aside>
        ))}
    </>
  )
}
