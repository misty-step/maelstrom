// Build a single offline HTML file from a finished commission. No provider or network access.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs, isDeepStrictEqual } from 'node:util'
import { colorName } from '../src/colors'
import { completeEdition } from '../src/editionSlots'
import { sheetCards } from '../src/gamemasterArt'
import { processOf } from '../src/printing'
import { costLabel } from '../src/rules'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Pip } from '../src/Mana'
import { manaLetter as letters, ruleNotation } from '../src/manaCost'
import type { Card, World } from '../src/world'

export function proofCost(c: Card) {
  const { cost, symbols } = c
  assert.ok(
    Array.isArray(symbols) && symbols.every((s) => Object.hasOwn(letters, s)),
    'Missing or unknown mana symbol on ' + c.name,
  )
  assert.ok(Number.isInteger(cost) && cost >= symbols.length, 'Invalid mana cost on ' + c.name)
  const generic = cost - symbols.length
  const signs = symbols.map((s) => letters[s])
  if (generic || !cost) signs.unshift(String(generic))
  return { signs, price: costLabel(c) }
}

function atlas(path: string, id: string) {
  assert.match(id, /^[a-f0-9-]{36}$/i)
  const bytes = readFileSync(join(path, id + '.webp'))
  assert.ok(
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
      bytes.toString('ascii', 8, 12) === 'WEBP' &&
      bytes.readUInt32LE(4) + 8 === bytes.length,
    'Invalid WebP ' + id,
  )
  return bytes.toString('base64')
}

export function proofData(path: string, intro: string, notes = '', incomplete = false) {
  const world: World = JSON.parse(readFileSync(join(path, 'world.json'), 'utf8'))
  const pack: Card[] = incomplete ? [] : JSON.parse(readFileSync(join(path, 'pack.json'), 'utf8'))
  assert.ok(completeEdition(world), 'Incomplete edition')
  if (!incomplete) {
    assert.ok(
      pack.length === 15 &&
        pack.every((c) => world.cards.some((x) => x.id === c.id && x.bell === c.bell)),
      'Expected the opening pack for this set',
    )
    assert.equal(new Set(pack.map((c) => c.id)).size, 15, 'Repeated card in opening pack')
    for (const card of pack)
      assert(
        isDeepStrictEqual(
          card,
          world.cards.find((c) => c.id === card.id),
        ),
        'Opening card differs from its edition',
      )
  }
  const art = [...world.cards, ...(incomplete ? [] : world.extras!)].sort((a, b) => a.bell! - b.bell!)
  const last = world.extras![0].sheet?.id
  if (incomplete)
    assert(
      world.extras!.every((c) => !c.sheet),
      'Unexpected sixth sheet',
    )
  else assert.ok(last, 'Missing sixth sheet')
  const sheets = Array.from({ length: 5 }, (_, i) => {
    const ids = new Set(
      sheetCards(world, i)
        .map((c) => c.sheet?.id)
        .filter((id) => id !== last),
    )
    const id = [...ids][0]
    assert.ok(ids.size === 1 && id, 'Ambiguous or missing draft sheet ' + (i + 1))
    return id
  }).concat(last ? [last] : [])
  assert.equal(new Set(sheets).size, incomplete ? 5 : 6, 'Missing sheet')
  const techniques = world.design?.illustrators
  if (techniques) assert.equal(techniques.length, 6)
  const hands = techniques?.slice(0, sheets.length).map((brief, i) => ({
    label: i === 0 && !world.design?.independentArt ? 'Lead · ' + processOf(world) : brief.split('.')[0],
    brief,
  }))
  const cards = art.map((c) => {
    const { bell, name, subtype, rarity, kind, power, health, subject, flavor, text, sheet } = c
    assert.ok(
      sheet &&
        Number.isInteger(sheet.tile) &&
        sheet.tile >= 0 &&
        sheet.tile < 24 &&
        sheets.includes(sheet.id),
      'Bad crop on ' + name,
    )
    const extra = bell! > 125 || bell! % 25 === 0
    const cost = extra ? undefined : proofCost(c)
    return {
      n: bell!,
      name,
      subtype,
      rarity,
      stats: kind === 'creature' ? power + '/' + health : '',
      subject,
      flavor,
      text: ruleNotation(text),
      image: sheets.indexOf(sheet.id),
      tile: sheet.tile,
      extra,
      colors: extra ? [] : [...new Set(c.symbols!.map(colorName))],
      ...cost,
    }
  })
  assert.equal(new Set(cards.map((c) => c.image + ',' + c.tile)).size, cards.length, 'Repeated crop')
  const studies: Record<string, [string, string]> = {}
  if (notes)
    for (const row of notes.split(/^## /m).slice(1)) {
      const result = /^\d+ · (.*?)\s+\/\s+(\d+) · [^\n]+\n\n([\s\S]+)$/.exec(row.trim())
      assert.ok(result, 'Unrecognized study')
      const [, title, n, brief] = result
      assert.ok(!studies[+n] && cards.some((c) => c.n === +n), 'Invalid study slot ' + n)
      studies[+n] = [title, brief]
    }
  if (notes) assert.ok(Object.keys(studies).length, 'No studies found')
  // Export only public card descriptions, the explicitly supplied introduction
  // and optional studies. Never embed room, account or private player inputs.
  const data = {
    ...(incomplete && { incomplete }),
    name: world.name,
    intro,
    cards,
    pack: pack.map((c) => c.bell!),
    studies,
    hands,
  }
  return { data, sheets, world }
}

export function buildProof(path: string, intro: string, notes = '', incomplete = false) {
  const { data, sheets } = proofData(path, intro, notes, incomplete)
  const css = proofCSS(path, sheets)
  return readFileSync(join(import.meta.dirname, 'edition-proof.html'), 'utf8')
    .replace('/*PIPS*/', () =>
      [...'012345678WUBRGTC'].map(code =>
        '<template id="pip-' + code + '">' + renderToStaticMarkup(createElement(Pip, { code })) + '</template>',
      ).join(''),
    )
    .replace('/*ART*/', () => css)
    .replace('EDITION_DATA', () => JSON.stringify(data).replaceAll('<', '\\u003c'))
}

export function proofCSS(path: string, sheets: string[]) {
  return sheets
    .map((id, i) => '.art' + i + '{background-image:url(data:image/webp;base64,' + atlas(path, id) + ')}')
    .join('\n')
}

if (import.meta.main) {
  const {
    positionals: [path, out],
    values: { intro, studies },
  } = parseArgs({
    allowPositionals: true,
    options: { intro: { type: 'string' }, studies: { type: 'string' } },
  })
  assert.ok(path && out && intro, 'Provide the input directory, output file and --intro')
  writeFileSync(out, buildProof(path, intro, studies ? readFileSync(studies, 'utf8') : ''), {
    flag: 'wx',
  })
}
