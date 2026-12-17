import { isProcess, validSpot, type Process } from './printing'
import { familyText, validFamily } from './families'
import { castRule, type Cast } from './bell/words'
import { colorName, colorText } from './colors'
import type { Work } from './commission'
import { pairs } from './director'
import { composeLaw } from './gamemasterGame'
import { original, normalizeRules } from './originality'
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
  process?: Process
  spot?: string
}

// Only player-facing writing is eligible, including before the final card check.
// Never send the job, tool inputs, editor log, raw rows or model responses to a seat.
function copy(s: string | undefined, limit: number, rules = false) {
  if (
    typeof s !== 'string' ||
    s.length > 1000 ||
    !original(s) ||
    /[<>\u0000-\u0008\u202a-\u202e\u2066-\u2069]|https?:\/\/|\S+@\S+|[a-zA-Z0-9_-]{48,}/.test(s)
  )
    return ''
  const line = s.trim().replace(/\s+/g, ' ')
  const text = rules ? normalizeRules(line) : line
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
            : proof.extras?.some((c) => c.bell! > 125)
              ? 'Painting lands and tokens'
              : 'Painting lands',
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
      progress: written ? written + ' of 120 cards written' : 'Designing 120 cards across five colors',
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
    typeof sheet.id === 'string' &&
    /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(sheet.id) &&
    Number.isInteger(sheet.tile) &&
    sheet.tile >= 0 &&
    sheet.tile < 24
  )
    return { id: sheet.id.toLowerCase(), tile: sheet.tile }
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

  // Create a separate entry for every retained scene. Count only the cards with
  // final sheet coordinates. The image itself stays in the immutable painting
  // endpoint and is fetched by the browser when that scene comes into view.
  if (proof) {
    const bySheet = new Map<string, Glimpse[]>()
    const legends = new Set<School>()
    for (const [i, card] of proof.cards.slice(0, 120).entries()) {
      const painting = portrait(card)
      const legend = card.subtype?.startsWith('Legendary')
      if (!painting && (!legend || legends.has(card.school))) continue
      const title = copy(card.name, 64)
      if (!title) continue
      const rules = copy(card.text, 300, true)
      const flavor = copy(card.flavor, 210)
      const page: Glimpse = {
        id: 'card-' + i,
        label: legend ? 'Legendary creature' : 'Card illustration',
        school: card.school,
        title,
        text: painting ? flavor || rules : rules || flavor,
        painting,
      }
      if (!painting) {
        legends.add(card.school)
        add(page)
        continue
      }
      const batch = bySheet.get(painting.id) ?? []
      if (legend) batch.unshift(page)
      else batch.push(page)
      bySheet.set(painting.id, batch)
    }
    // Sheets are commissioned in card-number order. Lead with each new
    // delivery, keeping earlier illustrations accessible without a refetch.
    for (const batch of bySheet.values()) pages.unshift(...batch)
  } else if (plan && designer) {
    for (const [i, school] of SCHOOLS.entries()) {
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
  const families = proof ? proof.design?.families : plan?.families
  if (families?.length) {
    add({
      id: 'hook',
      label: 'The draft challenge',
      title: copy(proof?.ruleName ?? plan?.law, 50),
      text: copy(proof ? (proof.design?.hook ?? proof.ruleText) : plan?.hook, 260),
    })
    for (const [i, family] of families.entries()) {
      if (!family || !validFamily(family)) continue
      const story = copy(family.story, 180)
      add({
        id: 'family-' + i,
        label: 'Set mechanic · ' + (i + 1) + ' of ' + families.length,
        title: copy(family.name, 50),
        text: [story, familyText(family) + ', the card’s effect triggers.'].filter(Boolean).join(' '),
      })
    }
  } else {
    let rule = proof?.ruleText
    if (!proof && designer && plan?.tokens?.length === 3) {
      const law = composeLaw('', designer.seed, plan)
      rule = castRule(law.text, plan.tokens as Cast, plan.ruleOptions ? plan.scout : undefined)
    }
    add({
      id: 'rule',
      label: 'World rule',
      title: copy(proof?.ruleName ?? plan?.law, 50),
      text: copy(rule, 280, true),
    })
  }
  if (plan && (!proof || proof.name === plan.name)) {
    const story = proof?.design?.ruleStory ?? plan.ruleOptions?.find((o) => o.event === plan.event)?.story
    if (!families?.length && story)
      add({
        id: 'rule-story',
        label: 'Behind the rule',
        title: copy(plan.law, 50),
        text: copy(story, 180),
      })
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
        title: colorName(first) + ' & ' + colorName(second),
        text: (families?.length
          ? copy(plan.lanes[i], 240)
          : colorText(copy(plan.lanes[i], 240, true))
        ).replace(/^[ETBDA]{2}\s*[:·–-]?\s*/, ''),
      })
    }
  }
  const art = proof?.design ?? plan
  return {
    step,
    ...status(work),
    name,
    pages,
    ...(isProcess(art?.process) && { process: art.process }),
    ...(validSpot(art?.spot) && { spot: art.spot }),
  }
}
