import { one, tokenText, type Cast } from './bell/words'
import type { Work } from './commission'
import { pairs } from './director'
import { composeLaw } from './gamemasterGame'
import { original, prose } from './originality'
import { SCHOOLS, type Card, type School } from './world'

export type Glimpse = {
  id: string
  label: string
  title: string
  text: string
  school?: School
  painting?: Card['sheet']
}
export type Making = {
  step: number
  phase: 'world' | 'cards' | 'testing' | 'painting' | 'finishing'
  progress: string
  name?: string
  pages: Glimpse[]
}

// Only player-facing writing is eligible, including before the final card check.
// Never send the job, tool inputs, editor log, raw rows or model responses to a seat.
function copy(s: string | undefined, limit: number) {
  if (
    typeof s !== 'string' ||
    s.length > 1000 ||
    !original(s) ||
    /[<>\u0000-\u0008\u202a-\u202e\u2066-\u2069]|https?:\/\/|\S+@\S+|[a-zA-Z0-9_-]{48,}/.test(s)
  )
    return ''
  const text = prose(s.trim().replace(/\s+/g, ' '))
  if (text.length <= limit) return text
  const sentence = text.slice(0, limit).match(/^(.+[.!?])\s/)
  return sentence?.[1] ?? text.slice(0, limit).replace(/\s+\S*$/, '') + '…'
}

function status({ proof, designer, step, retakes }: Work): Pick<Making, 'phase' | 'progress'> {
  if (proof) {
    const count = proof.cards.filter(portrait).length
    if (step >= 6)
      return {
        phase: 'finishing',
        progress:
          !retakes && designer && proof.cards[0]?.script
            ? 'Reviewing the illustrations'
            : 'Painting lands and tokens',
      }
    return {
      phase: 'painting',
      progress: count
        ? count + (count === 1 ? ' card' : ' cards') + ' illustrated · Painting the next scenes'
        : 'Painting the first scenes',
    }
  }
  if (!designer?.plan) return { phase: 'world', progress: 'Exploring worlds for your table' }
  const written = designer.rows.filter(Boolean).length
  if (written < 120)
    return {
      phase: 'cards',
      progress: written ? written + ' of 120 cards written' : 'Designing 120 cards across five schools',
    }
  if (designer.tests) {
    const { round, duels, drafts } = designer.tests
    return {
      phase: 'testing',
      progress:
        'Round ' +
        round +
        ' · ' +
        duels +
        (duels === 1 ? ' duel' : ' duels') +
        ' across ' +
        drafts +
        (drafts === 1 ? ' draft' : ' drafts'),
    }
  }
  return {
    phase: 'testing',
    progress: designer.revised
      ? 'Testing the revised cards · Round ' + (designer.round + 1)
      : designer.round
        ? 'Reviewing the cards · Round ' + (designer.round + 1)
        : 'Testing the first draft of 120 cards',
  }
}

function portrait(card: Card) {
  const sheet = card.sheet
  if (
    sheet &&
    /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(sheet.id) &&
    Number.isInteger(sheet.tile) &&
    sheet.tile >= 0 &&
    sheet.tile < 24
  )
    return { id: sheet.id, tile: sheet.tile }
}

// The published file is the authority once it exists. Before that, a draft
// creature can reveal its name and flavor, never its unvalidated rules.
export function projectMaking(work: Work): Making {
  const { designer, proof, step } = work
  const plan = designer?.plan
  const name = copy(proof?.name ?? plan?.name, 66) || undefined
  const pages: Glimpse[] = []
  function add(page: Glimpse) {
    if (page.title && page.text) pages.push(page)
  }

  for (const [i, school] of SCHOOLS.entries()) {
    if (proof) {
      const group = proof.cards.filter((c) => c.school === school)
      const legend = (c: Card) => c.subtype?.startsWith('Legendary')
      const card =
        group.find((c) => legend(c) && portrait(c)) ??
        group.find((c) => portrait(c)) ??
        group.find(legend)
      if (card) {
        const painting = portrait(card)
        const title = copy(card.name, 64)
        const text = copy(card.text, 300) || copy(card.flavor, 210)
        if (title && text) {
          const page = {
            id: 'card-' + i,
            label: legend(card) ? 'Legendary creature' : 'Card preview',
            school,
            title,
            text,
            painting,
          }
          if (painting) pages.unshift(page)
          else add(page)
        }
      }
    } else if (plan && designer) {
      for (const row of designer.rows.slice(i * 24, i * 24 + 24)) {
        if (typeof row !== 'string' || row.length > 860) continue
        const fields = row.split('|').map((s) => s.trim())
        if (
          fields.length !== 8 ||
          !/^Legendary\b/.test(fields[2]) ||
          !/^\d{1,2}\/\d{1,2}$/.test(fields[3])
        )
          continue
        const title = copy(fields[0], 64)
        const text = copy(fields[6], 210)
        if (!title || !text) continue
        add({ id: 'card-' + i, label: 'Legend in the making', school, title, text })
        break
      }
    }
  }

  add({
    id: 'story',
    label: 'The chosen world',
    title: name ?? '',
    text: copy(proof?.lore ?? plan?.lore, 260),
  })
  let rule = proof?.ruleText
  if (!proof && designer && plan?.tokens?.length === 3) {
    const law = composeLaw('', designer.seed, plan)
    rule = tokenText(law.text, plan.tokens as Cast).replace(
      'your small creature token',
      one(plan.tokens[1]),
    )
  }
  add({
    id: 'rule',
    label: 'World rule',
    title: copy(proof?.ruleName ?? plan?.law, 50),
    text: copy(rule, 280),
  })
  if (plan && (!proof || proof.name === plan.name)) {
    for (const [i, pitch] of plan.concepts.slice(0, 5).entries())
      add({
        id: 'pitch-' + i,
        label: 'Explored by the Game Master',
        title: 'World sketch ' + (i + 1),
        text: copy(pitch, 260),
      })
    add({
      id: 'decision',
      label: 'The Game Master’s choice',
      title: name ?? '',
      text: copy(plan.decision, 260),
    })
    for (const [i, pair] of pairs.entries()) {
      const [first, second] = [...pair].map((c) => SCHOOLS['ETBDA'.indexOf(c)])
      add({
        id: 'lane-' + pair,
        label: 'Draft plan',
        school: first,
        title: first + ' & ' + second,
        text: copy(plan.lanes[i], 240).replace(/^[ETBDA]{2}\s*[:·–-]?\s*/, ''),
      })
    }
  }
  return { step, ...status(work), name, pages }
}
