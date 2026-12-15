import {assertOriginal} from './originality'
import { composition } from './gamemasterScenes'
import type { World } from './world'

import { sheetCount as SHEET_COUNT, sheetCents as SHEET_CENTS } from './ledger'
export { SHEET_COUNT, SHEET_CENTS }
import { illustrator as model, type Receipt } from './trace'
const endpoint = 'https://openrouter.ai/api/v1/chat/completions'

// The first five sheets cover the whole draft. The last sheet holds the five
// basics and three tokens, with alternate scenes in its unassigned cells.
export function sheetCards(world: World, sheet: number) {
  if (!Number.isInteger(sheet) || sheet < 0 || sheet >= SHEET_COUNT) throw Error('Unknown art sheet')
  const cards = (sheet === 5 ? [...(world.extras ?? [])] : [...world.cards]).sort(
    (a, b) => a.bell! - b.bell!,
  )
  if (!world.bell || cards.length !== (sheet === 5 ? 8 : 120)) throw Error('Incomplete edition')
  return sheet === 5 ? cards : cards.slice(sheet * 24, sheet * 24 + 24)
}

const details = [
  'aerial cutaway',
  'at the edge of a waterfall',
  'seen at night',
  'after the rain',
  'at sunset',
  'inside a glass dome',
  'hatching from a pearl',
  'a giant silhouette',
  'winter landscape',
  'far below the waves',
  'after an eclipse',
  'framed by clouds',
  'at dawn',
  'lit from within',
  'unfolding luminous wings',
  'first day of spring',
]

export function sheetPrompt(world: World, sheet: number, retakes: number[] = []) {
  const cards = sheetCards(world, sheet)
  if (sheet === 5)
    for (const n of retakes.slice(0, 16)) {
      const card = world.cards.find((c) => c.bell === n)
      if (card && !cards.includes(card)) cards.push(card)
    }
  const cells = Array.from({ length: 24 }, (_, i) => {
    const c = cards[i % cards.length]
    const detail = i >= cards.length ? ', ' + details[i - cards.length] : ''
    if (detail) return 'Alternate study of ' + c.name + detail
    return composition(c.bell!, world.seed) + ': ' + c.name + ' — ' + c.subject
  })
  // No account data, history, original player messages or private deck info.
  const prompt= [
    'Create one 3:2 landscape atlas. EXACTLY SIX COLUMNS BY FOUR ROWS, 24 different square paintings. Fill a mathematically even grid edge to edge with zero gutters, no labels, no letters, no frames, no logos and no numbers.',
    'One original fantasy collection. Shared medium and palette: ' + world.design?.style,
    'Vary scale, placement, light and silhouette. Give each panel a different location and action. Reserve every distinctive landmark for ONE painting. Avoid posed characters in front of scenery. Follow each camera direction. No existing characters. The following are visual descriptions only. Never draw the titles.',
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
) {
  if (!key.trim()) throw Error('The studio is closed')
  const prompt = sheetPrompt(world, sheet, retakes)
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
