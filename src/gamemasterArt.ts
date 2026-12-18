import { artDirection } from './printing'
import { assertOriginal, screenEdition } from './originality'
import { cardPainting, composition, assignedHand } from './gamemasterScenes'
import { completeEdition } from './editionSlots'
import type { World } from './world'

import { sheetCount as SHEET_COUNT, sheetCents as SHEET_CENTS } from './ledger'
export { SHEET_COUNT, SHEET_CENTS }
import { illustrator as model, type Receipt } from './trace'
const endpoint = 'https://openrouter.ai/api/v1/chat/completions'

// Use the same layout to direct the illustrator, proof the returned grid and
// store crops on resume. Unassigned padding never gets a card or a proof.
export function sheetCards(world: World, sheet: number, retakes: number[] = []) {
  if (!Number.isInteger(sheet) || sheet < 0 || sheet >= SHEET_COUNT) throw Error('Unknown art sheet')
  if (!completeEdition(world)) throw Error('Incomplete edition')
  const cards = [...(sheet === 5 ? world.extras! : world.cards)].sort((a, b) => a.bell! - b.bell!)
  if (sheet !== 5) {
    // Older saved proofs keep the original consecutive batches. For the new
    // layout rotate each camera angle across all five colors exactly once.
    if (!world.design?.illustrators) return cards.slice(sheet * 24, sheet * 24 + 24)
    return cards.filter(({ bell }) => assignedHand(bell!, world.seed) === sheet)
  }
  for (const n of retakes) {
    if (cards.length === 24) break
    const card = world.cards.find((c) => c.bell === n)
    if (card && !cards.includes(card)) cards.push(card)
  }
  return cards
}

export function retakeCapacity(world: World) {
  return 24 - sheetCards(world, 5).length
}

export function sheetPrompt(
  world: World,
  sheet: number,
  retakes: number[] = [],
  directions: Record<number, string> = {},
) {
  screenEdition(world)
  const cards = sheetCards(world, sheet, retakes)
  const hands = world.design?.illustrators
  const directed = !!world.design?.artVersion
  const independent = world.design?.independentArt
  if ((independent || directed) && !hands) throw Error('Missing assigned illustrator')
  if (hands && (hands.length !== SHEET_COUNT || !hands[sheet]?.trim()))
    throw Error('Missing assigned illustrator')
  const originals = sheet === 5 ? world.extras!.length : cards.length
  const assigned = cards.length
  if (sheet === 5) {
    // Fill unused panels with other scenes from this edition. Fixed props or
    // returning to the same subject can leak into the assigned panels.
    const pool = world.cards.filter((c) => !cards.includes(c))
    const free = 24 - cards.length
    for (let i = 0; i < free; i++) cards.push(pool[Math.floor((i * pool.length) / free)])
  }
  // Give each requested repaint a fresh angle.
  const shots = new Set<string>()
  const cells = cards.map((c, i) => {
    const n = c.bell!
    const change = i >= originals && i < assigned ? directions[n] : undefined
    if (directed) {
      if (i >= originals && i < assigned && !change) throw Error('Missing repaint direction')
      if (!change && !c.subject?.trim()) throw Error('Missing picture brief')
      return change ?? c.subject!
    }
    const subject = c.name + ' — ' + c.subject + (change ? '. Restage this action: ' + change : '')
    if (independent) return subject
    let shot = composition(n, world.seed)
    if (i >= originals) {
      const original = shot
      for (let j = 1; j <= 24; j++) {
        shot = composition(j, world.seed)
        if (shot !== original && !shots.has(shot)) break
      }
    }
    shots.add(shot)
    return shot + ': ' + subject
  })
  // No account data, history, original player messages or private deck info.
  const prompt = [
    'Create one 3:2 landscape atlas. EXACTLY SIX COLUMNS BY FOUR ROWS, 24 different square paintings. Fill a mathematically even grid edge to edge with zero gutters, no labels, no letters, no frames, no logos and no numbers.',
    directed
      ? 'You are the sole author of these images. ' +
        hands![sheet] +
        (world.design?.artVersion === 3 ? ' ' + cardPainting : '')
      : hands
        ? 'Illustrate ' + world.name + '. Use this technique across this sheet: ' + hands[sheet]
        : 'One original fantasy collection. Let different illustrators interpret this shared print direction: ' +
          artDirection(world),
    directed
      ? 'Interpret each idea through your own way of seeing. You decide the moment, viewpoint, proportions and what stays outside the frame. Let the shapes change from square to square. Original imagery only.'
      : independent
        ? 'Use your own palette and composition. Make each scene distinct at card size. Original subjects only. Never draw the titles.'
        : 'Vary mark making, color, scale, light and silhouette. Mix intimate daily life and grand drama. Let a gesture read at thumbnail size and reward a second look. Give each panel a different location and action. Reserve every distinctive landmark for ONE painting. Avoid posed characters in front of scenery. Follow each camera direction. No existing characters. The following are visual descriptions only. Never draw the titles.',
    ...Array.from(
      { length: 4 },
      (_, i) => 'Row ' + (i + 1) + ' from left to right: ' + cells.slice(i * 6, (i + 1) * 6).join(' | '),
    ),
    'Six panels across, four panels down. No margins.',
  ].join('\n')
  assertOriginal(prompt)
  return prompt
}

interface Generation {
  choices?: { message?: { images?: { image_url?: { url?: string }; url?: string }[] } }[]
}

// One invocation = one previously reserved sheet in the caller's D1 ledger.
// Never retry an uncertain charge, switch model, fetch a returned URL or
// include raw upstream error text (it can echo request headers).
export async function paintSheet(
  world: World,
  sheet: number,
  key: string,
  receipt?: Receipt,
  retakes: number[] = [],
  directions?: Record<number, string>,
) {
  if (!key.trim()) throw Error('The studio is closed')
  const prompt = sheetPrompt(world, sheet, retakes, directions)
  const res = await fetch(endpoint, {
    method: 'POST',
    // Workers reject redirect:error on the pinned compatibility date. Returning
    // redirects as responses preserves the no-follow guarantee for the API key.
    redirect: 'manual',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      modalities: ['image', 'text'],
      image_config: { aspect_ratio: '3:2', image_size: '4K' },
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
    }),
    signal: AbortSignal.timeout(95_000),
  })
  if (!res.ok) throw Error('Studio unavailable (' + res.status + ')')
  const result = (await res.json()) as Generation
  receipt?.read(result)
  const image = result.choices?.[0]?.message?.images?.[0]
  const url = image?.image_url?.url ?? image?.url
  const prefix = typeof url === 'string' && /^data:(image\/(?:png|jpeg|webp));base64,/.exec(url)
  if (!prefix || !url || url.length > 32_000_000) throw Error('Expected an inline studio painting')
  const data = url.slice(prefix[0].length)
  // Decode in bounded slices. Converting an entire atlas to a JS character
  // array or spread-argument list can exceed the Worker memory limit.
  const bytes = new Uint8Array(
    Math.floor((data.length * 3) / 4) - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0),
  )
  let offset = 0
  for (let i = 0; i < data.length; i += 32_768) {
    const chunk = atob(data.slice(i, i + 32_768))
    for (let j = 0; j < chunk.length; j++) bytes[offset++] = chunk.charCodeAt(j)
  }
  if (!offset || offset !== bytes.length) throw Error('Invalid painting size')
  return { bytes, mime: prefix[1] }
}
