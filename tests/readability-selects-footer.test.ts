import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import pkg from '../package.json'
import { curated } from '../src/publicEditions'
import { reminders } from '../src/reminders'
import { cardRuleSegments } from '../src/rules'
import { CardContext, CardInspection } from '../src/ui'
import { SetLibrary } from '../src/SetLibrary'
import { SiteFooter } from '../src/SiteFooter'

function visibleText(html: string) {
  return html
    .replace(/<svg[\s\S]*?<\/svg>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

test('Spartacus, Breaker of Chains inspection renders structured rules, visual mana pips, real mechanics, and zero lore-as-rules or art credits', () => {
  const rubicon = [...curated.values()].find((w) => w.name === 'Crossing the Rubicon')!
  assert.ok(rubicon)
  const spartacus = rubicon.cards.find((c) => c.name === 'Spartacus, Breaker of Chains')!
  assert.ok(spartacus)

  const segs = cardRuleSegments(spartacus, rubicon)
  assert.deepEqual(
    segs.map((s) => s.kind),
    ['keywords', 'triggered', 'family'],
  )
  assert.deepEqual(segs[0], { kind: 'keywords', keywords: ['Haste', 'Menace'] })

  const rem = reminders(spartacus, rubicon)
  const remNames = rem.map((r) => r.name)
  assert.ok(remNames.includes('Haste'))
  assert.ok(remNames.includes('Menace'))
  assert.ok(remNames.includes('Legendary'))
  assert.ok(remNames.includes('+1/+1 counter'))
  assert.ok(remNames.includes('Velite'))
  assert.ok(!remNames.includes('Ides Conspiracy'), 'Set mechanic lore must not appear in reminders')
  assert.match(rem.find((r) => r.name === 'Velite')!.body, /1\/1 creature token.*Haste/)

  for (const compact of [true, false]) {
    const html = render(
      h(CardContext.Provider, { value: { world: rubicon, modern: true } }, h(CardInspection, { card: spartacus, compact })),
    )
    const text = visibleText(html)

    // Visual mana pips rendered inline, accessible aria-label preserved, zero verbose prose visible
    assert.match(html, /class="mana-cost-inline"[^>]*aria-label="4 mana · 2 red \+ 2 of any kind"/)
    assert.match(html, /class="mana-pip generic"[^>]*>2</)
    assert.equal((html.match(/class="mana-pip school"/g) ?? []).length, 2)
    assert.doesNotMatch(text, /of any kind|4 mana ·|plus .* of any kind/i)

    // Complete structured rules text present in inspection notes
    assert.match(html, /class="inspect-rules"/)
    assert.match(html, /class="rule-mechanic">Ides Conspiracy</)
    assert.match(text, /Whenever this attacks\s*,\s*create a Velite token\./)
    assert.match(
      text,
      /Ides Conspiracy — Once per turn, when another creature you control dies\s*,\s*put a \+1\/\+1 counter on target creature you control\./,
    )

    // Real implied mechanics/keywords section
    assert.match(html, /class="inspect-mechanics"/)
    assert.match(text, /Mechanics &amp; Keywords|Mechanics & Keywords/)
    assert.match(text, /This creature can attack the turn it enters the battlefield\./)
    assert.match(text, /This attacker can only be blocked by two or more creatures together\./)
    assert.match(text, /Velite 1\/1 creature token\./)

    // Zero lore/flavor masquerading as mechanic rules; flavor stays cleanly separated at bottom
    for (const fam of rubicon.design?.families ?? []) {
      assert.ok(!html.includes(fam.story), `Must not leak family lore story: ${fam.story}`)
    }
    assert.match(html, /class="inspect-flavor">He asked neither consul nor Senate/)

    // Zero art-style credit line
    assert.doesNotMatch(html, /class="art-credit"|Unexpected Witness|Gouache|Art ·|Art:/)
  }
})

test('All three premiere modern sets render full rules, visual mana pips, zero lore-as-rules, and zero art credits on verbose legends', () => {
  const targets = [
    ['Crossing the Rubicon', 'Cicero, Voice of the Forum'],
    ['Crossing the Rubicon', 'Cleopatra, Queen of the Nile'],
    ['Crossing the Rubicon', 'The Rubicon'],
    ['Crossing the Rubicon', 'Standard of the Thirteenth Legion'],
    ['Under the Eternal Sky', 'Genghis Khan, Unifier of the Steppe'],
    ['Under the Eternal Sky', 'Karakorum'],
    ['The Copper Canopy', 'Vespera, Kiln-Crown Sovereign'],
    ['The Copper Canopy', 'Grand Keystone Loom'],
    ['The Copper Canopy', 'Moth-Sanctuary Loom'],
  ] as const

  for (const [worldName, cardName] of targets) {
    const world = [...curated.values()].find((w) => w.name === worldName)!
    const card = world.cards.find((c) => c.name === cardName)!
    assert.ok(card, `${worldName} missing ${cardName}`)
    const html = render(
      h(CardContext.Provider, { value: { world, modern: true } }, h(CardInspection, { card })),
    )
    const text = visibleText(html)
    assert.match(html, /class="inspect-rules"/, `${cardName} missing full rules block`)
    assert.match(html, /class="mana-cost-inline"/, `${cardName} missing visual mana pips`)
    assert.doesNotMatch(text, /of any kind/i, `${cardName} leaked verbose mana text`)
    assert.doesNotMatch(html, /class="art-credit"|Gouache|Impasto|Fresco|Art ·/i, `${cardName} leaked art credit`)
    for (const fam of world.design?.families ?? []) {
      assert.ok(!html.includes(fam.story), `${cardName} leaked lore story for ${fam.name}`)
    }
  }
})

test('All view select menus use ManaburnSelect (zero raw native <select> outside ManaburnSelect)', () => {
  const viewFiles = [
    'src/Appearance.tsx',
    'src/SetLibrary.tsx',
    'src/Table.tsx',
    'src/Settings.tsx',
    'src/Battle.tsx',
    'src/DuelFeedback.tsx',
    'src/CoverStudio.tsx',
    'src/AdminDesk.tsx',
  ]
  for (const file of viewFiles) {
    const src = readFileSync(file, 'utf8')
    assert.doesNotMatch(src, /<select[\s>]/, `${file} must use ManaburnSelect instead of raw <select>`)
    assert.match(src, /ManaburnSelect/, `${file} must import and render ManaburnSelect`)
  }
  const rubicon = [...curated.values()].find((w) => w.name === 'Crossing the Rubicon')!
  const html = render(h(SetLibrary, { world: rubicon, inspect() {} }))
  assert.match(html, /class="mb-select-field"/)
  assert.match(html, /class="mb-select"[^>]*aria-label="Filter by card type"/)
  assert.match(html, /class="mb-select"[^>]*aria-label="Filter by rarity"/)
})

test('Editorial SiteFooter renders mark, colophon, structured navigation, MIT source, and live semver version tag', () => {
  const html = render(h(SiteFooter))
  assert.match(html, /class="site-footer"/)
  assert.match(html, /class="sigil"/)
  assert.match(html, /Maelstrom/)
  assert.match(html, /Draft &amp; Sealed tabletop play/)
  for (const href of [
    'href="/sets"',
    'href="/how-to-play"',
    'href="/privacy"',
    'href="/terms"',
    'href="https://github.com/misty-step/maelstrom"',
    'href="mailto:hello@mistystep.io"',
  ]) {
    assert.ok(html.includes(href), `SiteFooter missing ${href}`)
  }
  assert.ok(html.includes('v' + pkg.version), `SiteFooter missing live version v${pkg.version}`)
  assert.match(html, /MIT License/)
})
