// No provider or service access. Give this saved worlds, dashboard receipts or
// arrays of either. Without paths, audit only the public release catalog.
import fs from 'node:fs'
import { familyKey } from '../src/families'
import { quality } from '../src/quality'
import type { World } from '../src/world'
const files = process.argv.slice(2)
const worlds: World[] = []
for (const path of files.length ? files : ['src/published.json']) {
  const input = JSON.parse(fs.readFileSync(path, 'utf8'))
  for (const row of Array.isArray(input) ? input : [input]) {
    const w: World = row.entry?.world ?? row.world ?? row
    if (!Array.isArray(w.cards)) throw Error('Expected a complete edition in ' + path)
    worlds.push(w)
  }
}
for (const [index, w] of worlds.entries()) {
  const stored = w.cards.filter(
    (c) =>
      c.invocation === 'hour' ||
      c.script?.rules.some(
        (r) => r.when === 'bottle' || r.modes.flat().some((e) => e.effect === 'bottle'),
      ),
  )
  const families = w.design?.families?.map((family, i) => {
    const members = w.cards.filter((c) => c.script?.rules.some((r) => r.family === i))
    return {
      name: family.name,
      timing: familyKey(family),
      members: members.length,
      commons: members.filter((c) => c.rarity === 'common').length,
    }
  })
  const earlier = worlds.slice(0, index)
  const matches = quality(w, earlier)
    .overlap.slice(1)
    .map((o, i) => ({
      other: earlier[i].name,
      sameTriggers: o.sameLaw,
      patterns: o.scriptPatterns,
      shared: o.repeatedTriggers,
    }))
  console.log(
    JSON.stringify({
      title: w.name,
      cards: w.cards.length,
      directStorage: stored.length,
      mentions: w.cards.filter((c) => /bottl/i.test(c.text)).length,
      defaultStorage: w.bellLaw?.reward === 'hour',
      offers: w.cards.filter((c) => c.invocation).length,
      families,
      matches,
    }),
  )
}
