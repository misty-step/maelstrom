import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { listed, premieres } from '../src/catalog'
import { legendary, showcase } from '../src/edition'
import { featuredWorld } from '../src/featured'
import {
  applyFoilStyle,
  clearFoilStyle,
  computeFoilTilt,
  foilTier,
  isFoilCard,
  prefersReducedMotion,
} from '../src/foil'
import { curated } from '../src/publicEditions'
import { PublicBook } from '../src/PublicSets'
import { CardContext, CardFace, CardInspection } from '../src/ui'

test('Foil classes and attributes apply strictly to Rare, Mythic, and Legendary cards across all premiere sets', () => {
  const premiereNames = ['Crossing the Rubicon', 'Under the Eternal Sky', 'The Copper Canopy']
  let foilCount = 0
  let matteCount = 0
  let uncommonLegendCount = 0

  for (const name of premiereNames) {
    const world = [...curated.values()].find((w) => w.name === name)!
    assert.ok(world, `Missing premiere set ${name}`)
    for (const card of [...world.cards, ...(world.extras ?? [])]) {
      const isLegend = legendary(card)
      const expectedFoil = card.rarity === 'rare' || card.rarity === 'mythic' || isLegend
      assert.equal(isFoilCard(card, true), expectedFoil, `${name} / ${card.name}`)
      if (isLegend && card.rarity === 'uncommon') uncommonLegendCount++

      const expectedTier = !expectedFoil
        ? null
        : card.rarity === 'mythic'
          ? 'mythic'
          : isLegend
            ? 'legendary'
            : 'rare'
      assert.equal(foilTier(card, true), expectedTier, `${name} / ${card.name} tier`)

      for (const full of [false, true]) {
        const html = render(
          h(CardContext.Provider, { value: { world, modern: true } }, h(CardFace, { card, full })),
        )
        assert.doesNotMatch(html, /undefined|NaN/, `${name} / ${card.name} leaked undefined/NaN`)
        assert.match(html, new RegExp(`data-rarity="${card.rarity}"`))

        if (expectedFoil) {
          foilCount++
          assert.match(html, /class="card-face [^"]* foil foil-(rare|mythic|legendary)"/)
          assert.match(html, new RegExp(`data-finish="foil"`))
          assert.match(html, new RegExp(`data-foil="${expectedTier}"`))
          assert.match(html, /class="foil-sheen" aria-hidden="true"/)
          assert.match(html, /class="foil-glare" aria-hidden="true"/)
          assert.match(html, /class="foil-bevel" aria-hidden="true"/)
          // Sheen & glare stay inside .portrait so .card-frame rules typography stays unobstructed
          const portraitEnd = html.indexOf('<span class="payment-seal')
          assert.ok(portraitEnd > 0)
          const portraitSlice = html.slice(0, portraitEnd)
          assert.match(portraitSlice, /class="foil-sheen"/)
          assert.match(portraitSlice, /class="foil-glare"/)
          const frameStart = html.indexOf('<span class="card-frame">')
          assert.ok(frameStart > portraitEnd)
          const frameSlice = html.slice(frameStart, html.indexOf('<span class="foil-bevel"'))
          assert.doesNotMatch(frameSlice, /foil-sheen|foil-glare/)
        } else {
          matteCount++
          assert.match(html, /class="card-face [^"]* matte"/)
          assert.match(html, /data-finish="matte"/)
          assert.doesNotMatch(html, /data-foil=/)
          assert.doesNotMatch(html, /foil-sheen|foil-glare|foil-bevel/)
        }
      }
    }
  }

  assert.ok(foilCount > 0, 'Expected foil cards across premiere sets')
  assert.ok(matteCount > 0, 'Expected matte cards across premiere sets')
  assert.ok(uncommonLegendCount >= 5, 'Expected uncommon Legendary artifacts/enchantments to receive foil')

  // Also verify featuredWorld() (non-bell edition) respects strict matte vs foil boundary
  const obs = featuredWorld()
  for (const card of obs.cards) {
    const html = render(
      h(CardContext.Provider, { value: { world: obs, modern: true } }, h(CardFace, { card })),
    )
    const expectedFoil = card.rarity === 'rare' || card.rarity === 'mythic' || legendary(card)
    assert.match(html, expectedFoil ? /data-finish="foil"/ : /data-finish="matte"/)
  }
})

test('computeFoilTilt produces centered neutral rest, clamped corners, and subtle art parallax', () => {
  const center = computeFoilTilt(0.5, 0.5)
  assert.equal(center.rx, 0)
  assert.equal(center.ry, 0)
  assert.equal(center.artX, 0)
  assert.equal(center.artY, 0)
  assert.equal(center.px, 50)
  assert.equal(center.py, 50)
  assert.equal(center.edge, 0)

  const topRight = computeFoilTilt(1, 0, { maxDeg: 8, maxParallaxPx: 4 })
  assert.equal(topRight.rx, 8)
  assert.equal(topRight.ry, 8)
  assert.equal(topRight.artX, -4)
  assert.equal(topRight.artY, 4)
  assert.equal(topRight.px, 100)
  assert.equal(topRight.py, 0)
  assert.equal(topRight.edge, 1)

  const clamped = computeFoilTilt(-5, 9, { maxDeg: 6, maxParallaxPx: 3 })
  assert.equal(clamped.px, 0)
  assert.equal(clamped.py, 100)
  assert.equal(clamped.rx, -6)
  assert.equal(clamped.ry, -6)
})

test('prefers-reduced-motion disables 3D tilt, art parallax, and foil sheen in both runtime and CSS', () => {
  const foilCss = readFileSync('src/foil.css', 'utf8')
  const cardsCss = readFileSync('src/cards.css', 'utf8')

  // Stationary hitbox invariant: button > .card-face must keep pointer-events: none
  assert.match(cardsCss, /button\s*>\s*\.card-face[\s\S]*?pointer-events:\s*none/)

  // Tilt rules only run inside hover:hover + pointer:fine + prefers-reduced-motion:no-preference
  assert.match(
    foilCss,
    /@media\s*\(hover:\s*hover\)\s*and\s*\(pointer:\s*fine\)\s*and\s*\(prefers-reduced-motion:\s*no-preference\)/,
  )

  // Reduced-motion block explicitly disables transforms, transitions, animations, and dynamic sheen
  const reduceStart = foilCss.indexOf('@media (prefers-reduced-motion: reduce)')
  assert.ok(reduceStart >= 0, 'Missing @media (prefers-reduced-motion: reduce) block in src/foil.css')
  const reduceBlock = foilCss.slice(reduceStart, foilCss.indexOf('/* ── Curated Free Set'))
  assert.match(reduceBlock, /transform:\s*none\s*!important/)
  assert.match(reduceBlock, /transition:\s*none\s*!important/)
  assert.match(reduceBlock, /animation:\s*none\s*!important/)
  assert.match(reduceBlock, /\.card-face\.foil \.foil-sheen[\s\S]*?opacity:\s*0\s*!important/)

  // Runtime reduced motion helper responds to matchMedia
  const prevMatchMedia = globalThis.matchMedia
  try {
    globalThis.matchMedia = ((q: string) => ({
      matches: q.includes('reduce'),
      media: q,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return false
      },
    })) as typeof globalThis.matchMedia
    assert.equal(prefersReducedMotion(), true)
  } finally {
    globalThis.matchMedia = prevMatchMedia
  }

  // applyFoilStyle and clearFoilStyle cleanly set and tear down compositor-only transforms + data-tilting
  function makeMockEl() {
    const styles: Record<string, string> = {}
    const attrs = new Map<string, string>()
    const el = {
      dataset: { foil: 'mythic' },
      classList: { contains: () => false },
      style: {
        get transform() {
          return styles.transform ?? ''
        },
        set transform(v: string) {
          styles.transform = v
        },
        get opacity() {
          return styles.opacity ?? ''
        },
        set opacity(v: string) {
          styles.opacity = v
        },
        removeProperty(k: string) {
          delete styles[k]
        },
      },
      setAttribute(k: string, v: string) {
        attrs.set(k, v)
      },
      getAttribute(k: string) {
        return attrs.get(k) ?? null
      },
      hasAttribute(k: string) {
        return attrs.has(k)
      },
      removeAttribute(k: string) {
        attrs.delete(k)
      },
      _styles: styles,
      _attrs: attrs,
    }
    return el
  }
  const fakeFace = makeMockEl()
  const fakeSheen = makeMockEl()
  const fakeGlare = makeMockEl()
  const fakeBevel = makeMockEl()
  const fakeArt = makeMockEl()
  const fakeLayers = {
    sheen: fakeSheen as unknown as HTMLElement,
    glare: fakeGlare as unknown as HTMLElement,
    bevel: fakeBevel as unknown as HTMLElement,
    art: fakeArt as unknown as HTMLElement,
    liftY: -5,
    scale: 1.024,
    perspective: 920,
    restSheen: 0.44,
    peakSheen: 0.96,
    lastSheenOp: '',
    lastGlareOp: '',
    lastBevelOp: '',
  }

  applyFoilStyle(fakeFace as unknown as HTMLElement, computeFoilTilt(0.8, 0.2), 1, fakeLayers)
  assert.equal(fakeFace._attrs.get('data-tilting'), 'true')
  assert.match(fakeFace._styles.transform, /perspective\(920px\).*rotateX\(.*deg\).*rotateY\(.*deg\)/)
  assert.match(fakeArt._styles.transform, /translate3d\(.*px,.*px,0\) scale\(/)
  assert.match(fakeSheen._styles.transform, /translate3d\(.*%,.*%,0\)/)
  assert.match(fakeGlare._styles.transform, /translate3d\(.*%,.*%,0\)/)
  clearFoilStyle(fakeFace as unknown as HTMLElement, fakeLayers)
  assert.equal(fakeFace._attrs.has('data-tilting'), false)
  assert.equal(fakeFace._styles.transform, undefined)
  assert.equal(fakeSheen._styles.transform, undefined)
  assert.equal(fakeGlare._styles.transform, undefined)
  assert.equal(fakeArt._styles.transform, undefined)
})

test('Curated Free Set pages render INITIĀLIS editorial drop-cap leads and foil Featured cards showcase with Light/Dark Manaburn tokens', () => {
  const foilCss = readFileSync('src/foil.css', 'utf8')
  const dropCapBlock = foilCss.match(/\.editorial-dropcap::first-letter\s*\{[^}]*\}/)?.[0] ?? ''
  assert.match(dropCapBlock, /float:\s*left/)
  assert.match(dropCapBlock, /var\(--display\)/)
  assert.match(dropCapBlock, /var\(--mb-accent-text\)/)
  assert.match(foilCss, /\.editorial-dropcap\s*\{[^}]*var\(--mb-ink\)/)

  const slugs = ['crossing-the-rubicon', 'under-the-eternal-sky', 'the-copper-canopy']
  for (const slug of slugs) {
    const edition = premieres.find((e) => e.slug === slug)!
    assert.ok(edition, `Missing edition ${slug}`)
    assert.equal(listed(edition.id), edition)
    const world = curated.get(edition.id)!
    const html = render(
      h(
        CardContext.Provider,
        { value: { world, modern: true } },
        h(PublicBook, {
          edition,
          world,
          failed: false,
          busy: false,
          inspect() {},
          play() {},
          expand() {},
        }),
      ),
    )

    // Editorial introduction uses INITIĀLIS drop-cap markup with full lore prose
    assert.match(html, /class="edition-editorial"/)
    assert.match(html, /class="edition-lead editorial-dropcap" data-editorial-lead="true"/)
    const plain = html.replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    assert.ok(plain.includes(world.lore), `${slug} missing world.lore`)

    // Featured cards showcase renders all 3 signature cards, every one of them a foil pull
    const featured = showcase(world)
    assert.equal(featured.length, 3)
    assert.equal((html.match(/class="edition-showcase-card"/g) ?? []).length, 3)
    for (const card of featured) {
      assert.ok(isFoilCard(card, true), `${slug} featured card ${card.name} should be foil`)
      assert.ok(html.includes('aria-label="Inspect ' + card.name + '"'), `${slug} missing showcase ${card.name}`)
    }

    // Inspection view of a featured Mythic preserves v0.8.0 left-aligned rules + visual mana pips + foil face
    const mythic = featured.find((c) => c.rarity === 'mythic')!
    const inspectHtml = render(
      h(CardContext.Provider, { value: { world, modern: true } }, h(CardInspection, { card: mythic })),
    )
    assert.match(inspectHtml, /data-finish="foil"/)
    assert.match(inspectHtml, /data-foil="mythic"/)
    assert.match(inspectHtml, /class="mana-cost-inline"/)
    assert.match(inspectHtml, /class="inspect-rules"/)
  }
})
