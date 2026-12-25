import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const dir = import.meta.dir
const raw = JSON.parse(readFileSync(resolve(dir, 'results.json'), 'utf8'))
const diffText = readFileSync(resolve(dir, 'candidate-patch.diff'), 'utf8')

const SCHOOLS = ['Dawn', 'Tide', 'Dusk', 'Ember', 'Bloom'] as const
const TIMINGS = ['second', 'answer', 'spell', 'attack', 'block', 'land', 'enter', 'fall'] as const

const ART_ROLES: Record<number, string> = {
  0: '1-Drop Creature A',
  1: '2-Drop Creature A',
  2: 'Common Flier',
  3: '3-Drop Creature A',
  4: '4-Drop Aggro Body',
  5: 'Rare Finisher',
  6: '3-Drop Midrange',
  7: 'Common Reach Guard',
  8: '1-Drop Creature B',
  9: '3-Drop Uncommon',
  10: '4-Drop Uncommon Flier',
  11: '2-Drop Uncommon Reach',
  12: '5-Drop Uncommon',
  13: 'Rare Entry-Heal',
  14: 'Rare Death Draw-2',
  15: 'Mythic Legend',
  16: 'Common Spell A',
  17: 'Common Spell B',
  18: 'Common Spell C',
  19: 'Artifact (+1/+1 & Draw)',
  20: 'Enchantment (Spell Ping)',
  21: 'Uncommon Spell',
  22: 'Legendary Ritual',
}

function perCardSchool(run: any) {
  const out: Record<string, { w: number; g: number; rate: number }> = {}
  for (const s of SCHOOLS) out[s] = { w: 0, g: 0, rate: 0 }
  for (const c of run.cards) {
    out[c.school].w += c.w
    out[c.school].g += c.g
  }
  for (const s of SCHOOLS) out[s].rate = out[s].w / Math.max(1, out[s].g)
  return out
}

const bCardSchools = perCardSchool(raw.baseline)
const pCardSchools = perCardSchool(raw.patched)

// Build compact embedded data bundle directly from verified results.json
const schoolsData = SCHOOLS.map((s) => {
  const b = raw.baseline.schools[s]
  const p = raw.patched.schools[s]
  const bc = bCardSchools[s]
  const pc = pCardSchools[s]
  return {
    name: s,
    bDeck: +b.rate.toFixed(4),
    bDeckCi: +b.ci95.toFixed(4),
    bDeckN: b.games,
    pDeck: +p.rate.toFixed(4),
    pDeckCi: +p.ci95.toFixed(4),
    pDeckN: p.games,
    bCard: +bc.rate.toFixed(4),
    bCardN: bc.g,
    pCard: +pc.rate.toFixed(4),
    pCardN: pc.g,
  }
})

const timingsData = TIMINGS.map((t) => {
  const b = raw.baseline.byTiming[t]
  const p = raw.patched.byTiming[t]
  return {
    name: t,
    slow: t === 'second' || t === 'answer' || t === 'spell',
    trigs: +p.trigsPerGame.toFixed(2),
    bSig: +b.sigTaxed.delta.toFixed(4),
    bSigCi: +b.sigTaxed.ci95.toFixed(4),
    pSig: +p.sigTaxed.delta.toFixed(4),
    pSigCi: +p.sigTaxed.ci95.toFixed(4),
    bFirst: +b.first.rate.toFixed(4),
    pFirst: +p.first.rate.toFixed(4),
    bSkill: +b.skill.rate.toFixed(4),
    pSkill: +p.skill.rate.toFixed(4),
  }
})

const bCardMap = new Map<string, any>(raw.baseline.cards.map((c: any) => [`${c.school}:${c.art}`, c]))
const pCardMap = new Map<string, any>(raw.patched.cards.map((c: any) => [`${c.school}:${c.art}`, c]))
const cardOutliers: any[] = []
for (const s of SCHOOLS) {
  for (let art = 0; art <= 22; art++) {
    const k = `${s}:${art}`
    const b = bCardMap.get(k)
    const p = pCardMap.get(k)
    const bg = b?.g ?? 0
    const pg = p?.g ?? 0
    if (bg >= 400 || pg >= 400) {
      cardOutliers.push({
        school: s,
        art,
        role: ART_ROLES[art] ?? `Slot ${art}`,
        bg,
        bwr: bg > 0 ? +b.wr.toFixed(4) : null,
        pg,
        pwr: pg > 0 ? +p.wr.toFixed(4) : null,
      })
    }
  }
}

const HEADLINE_SET = new Set([
  'land / behind → draw',
  'attack / behind → draw',
  'enter / company → drain',
  'answer / diverse → draw',
  'attack / company → spark',
  'block / company → spark',
  'fall / always → spark',
  'attack / rich → spark',
  'second / always → draw',
  'spell / always → draw',
])
const PARETO_SET = new Set([
  'land / behind → draw',
  'attack / behind → draw',
  'enter / company → drain',
  'answer / diverse → draw',
  'attack / always → mend',
  'block / rich → draw',
  'answer / always → mend',
  'enter / always → draw',
])

const mechanicsData = raw.baseline.mechanics.map((bm: any, idx: number) => {
  const pm = raw.patched.mechanics[idx]
  return {
    label: bm.label,
    timing: bm.timing,
    condition: bm.condition,
    reward: bm.reward,
    headline: HEADLINE_SET.has(bm.label),
    pareto: PARETO_SET.has(bm.label),
    slow: bm.timing === 'second' || bm.timing === 'answer' || bm.timing === 'spell',
    bFirst: +bm.first.rate.toFixed(4),
    bFirstCi: +bm.first.ci95.toFixed(4),
    pFirst: +pm.first.rate.toFixed(4),
    pFirstCi: +pm.first.ci95.toFixed(4),
    bSkill: +bm.skill.rate.toFixed(4),
    pSkill: +pm.skill.rate.toFixed(4),
    bCb6: +bm.cb6.rate.toFixed(4),
    pCb6: +pm.cb6.rate.toFixed(4),
    bTl: +bm.tl.rate.toFixed(4),
    pTl: +pm.tl.rate.toFixed(4),
    bSig: +bm.sigTaxed.delta.toFixed(4),
    pSig: +pm.sigTaxed.delta.toFixed(4),
  }
})

const EMBED = {
  meta: raw.methodology,
  perf: {
    baseSec: +raw.baseline.elapsedSec.toFixed(2),
    patchSec: +raw.patched.elapsedSec.toFixed(2),
    baseDps: raw.baseline.dps,
    patchDps: raw.patched.dps,
  },
  global: {
    bSpreadDeck: +raw.baseline.global.schoolSpread.toFixed(4),
    pSpreadDeck: +raw.patched.global.schoolSpread.toFixed(4),
    bSpreadCard: +(Math.max(...schoolsData.map((x) => x.bCard)) - Math.min(...schoolsData.map((x) => x.bCard))).toFixed(4),
    pSpreadCard: +(Math.max(...schoolsData.map((x) => x.pCard)) - Math.min(...schoolsData.map((x) => x.pCard))).toFixed(4),
    bSlowSig: +raw.baseline.global.slowTimingSigTaxed.delta.toFixed(4),
    bSlowSigCi: +raw.baseline.global.slowTimingSigTaxed.ci95.toFixed(4),
    pSlowSig: +raw.patched.global.slowTimingSigTaxed.delta.toFixed(4),
    pSlowSigCi: +raw.patched.global.slowTimingSigTaxed.ci95.toFixed(4),
    bSparkTl: +raw.baseline.global.triggerLethalSpark.rate.toFixed(4),
    bSparkTlCi: +raw.baseline.global.triggerLethalSpark.ci95.toFixed(4),
    pSparkTl: +raw.patched.global.triggerLethalSpark.rate.toFixed(4),
    pSparkTlCi: +raw.patched.global.triggerLethalSpark.ci95.toFixed(4),
    bFirst: +raw.baseline.global.firstSeat.rate.toFixed(4),
    bFirstCi: +raw.baseline.global.firstSeat.ci95.toFixed(4),
    pFirst: +raw.patched.global.firstSeat.rate.toFixed(4),
    pFirstCi: +raw.patched.global.firstSeat.ci95.toFixed(4),
    bSkill: +raw.baseline.global.skillSeparation.rate.toFixed(4),
    bSkillCi: +raw.baseline.global.skillSeparation.ci95.toFixed(4),
    pSkill: +raw.patched.global.skillSeparation.rate.toFixed(4),
    pSkillCi: +raw.patched.global.skillSeparation.ci95.toFixed(4),
    bCb6: +raw.baseline.global.comeback6.rate.toFixed(4),
    bCb6Ci: +raw.baseline.global.comeback6.ci95.toFixed(4),
    pCb6: +raw.patched.global.comeback6.rate.toFixed(4),
    pCb6Ci: +raw.patched.global.comeback6.ci95.toFixed(4),
  },
  schools: schoolsData,
  timings: timingsData,
  cards: cardOutliers,
  mechanics: mechanicsData,
  diff: diffText,
}

const html = `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>Maelstrom · Foil &amp; Game-Night Patch Studio</title>
<style>
/* Manaburn editorial tokens — Dark Slate default + Archival Paper Light toggle */
:root {
  --mb-canvas: #0E1115;
  --mb-surface: #13171C;
  --mb-elevated: #191F27;
  --mb-inset: #090C0F;
  --mb-ink: #ECE8DE;
  --mb-muted: #9AA2AB;
  --mb-line: rgba(236, 232, 222, 0.13);
  --mb-line-strong: rgba(236, 232, 222, 0.3);
  --mb-accent: #E85B3A;
  --mb-accent-text: #F07356;
  --mb-accent-soft: rgba(232, 91, 58, 0.14);
  --mb-good: #4EC987;
  --mb-good-soft: rgba(78, 201, 135, 0.14);
  --mb-warn: #E5B85C;
  --mb-warn-soft: rgba(229, 184, 92, 0.15);
  --mb-bad: #F26457;
  --mb-bad-soft: rgba(242, 100, 87, 0.15);
  --mb-cta-bg: #ECE8DE;
  --mb-cta-fg: #0E1115;

  --sc-dawn: #E5B85C;
  --sc-tide: #5B9BFF;
  --sc-dusk: #B08BFF;
  --sc-ember: #E85B3A;
  --sc-bloom: #4EC987;

  --font-display: 'Instrument Serif', 'Iowan Old Style', 'Palatino Linotype', Georgia, serif;
  --font-sans: 'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  --font-mono: 'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
  --ease: cubic-bezier(0.2, 0, 0, 1);
  --r-sm: 4px;
  --r-md: 8px;
}

html[data-theme="light"] {
  --mb-canvas: #ECE7DB;
  --mb-surface: #F4F0E6;
  --mb-elevated: #FAF7F0;
  --mb-inset: #E3DDD0;
  --mb-ink: #1B1A16;
  --mb-muted: #5B574C;
  --mb-line: rgba(27, 26, 22, 0.14);
  --mb-line-strong: rgba(27, 26, 22, 0.34);
  --mb-accent: #C93A1A;
  --mb-accent-text: #B53113;
  --mb-accent-soft: rgba(201, 58, 26, 0.11);
  --mb-good: #1A7347;
  --mb-good-soft: rgba(26, 115, 71, 0.11);
  --mb-warn: #8F5E00;
  --mb-warn-soft: rgba(143, 94, 0, 0.12);
  --mb-bad: #B3261A;
  --mb-bad-soft: rgba(179, 38, 26, 0.11);
  --mb-cta-bg: #1B1A16;
  --mb-cta-fg: #F4F0E6;

  --sc-dawn: #9C6E09;
  --sc-tide: #1E5BB8;
  --sc-dusk: #6B3EC7;
  --sc-ember: #C93A1A;
  --sc-bloom: #1A7347;
}

*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: var(--mb-canvas);
  color: var(--mb-ink);
  font-family: var(--font-sans);
  font-size: 15px;
  line-height: 1.52;
  -webkit-font-smoothing: antialiased;
  overflow-x: hidden;
  font-variant-numeric: tabular-nums;
}
button, select, input { font: inherit; color: inherit; }
button { cursor: pointer; background: none; border: none; padding: 0; touch-action: manipulation; }
button:focus-visible, select:focus-visible, input:focus-visible, a:focus-visible {
  outline: 2px solid var(--mb-accent);
  outline-offset: 2px;
}
svg { flex-shrink: 0; vertical-align: middle; }

/* Header & Navigation */
.topbar {
  position: sticky;
  top: 0;
  z-index: 40;
  background: color-mix(in srgb, var(--mb-surface) 92%, transparent);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--mb-line);
}
.topbar-inner {
  max-width: 1320px;
  margin: 0 auto;
  padding: 12px clamp(14px, 3vw, 32px);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
  color: var(--mb-ink);
}
.brand-name {
  font-family: var(--font-display);
  font-size: 21px;
  letter-spacing: -0.01em;
  line-height: 1;
}
.brand-sep { color: var(--mb-line-strong); font-family: var(--font-mono); font-size: 12px; }
.brand-sub { font-size: 13px; color: var(--mb-muted); }

.nav-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.seg-nav {
  display: inline-flex;
  background: var(--mb-inset);
  border: 1px solid var(--mb-line);
  border-radius: var(--r-sm);
  padding: 2px;
  gap: 2px;
}
.seg-btn {
  min-height: 34px;
  padding: 0 12px;
  border-radius: 3px;
  font-size: 13px;
  font-weight: 500;
  color: var(--mb-muted);
  transition: background 140ms var(--ease), color 140ms var(--ease);
}
.seg-btn:hover { color: var(--mb-ink); }
.seg-btn.active {
  background: var(--mb-elevated);
  color: var(--mb-ink);
  box-shadow: inset 0 0 0 1px var(--mb-line);
}

.ctrl-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 36px;
  padding: 0 13px;
  border-radius: var(--r-sm);
  border: 1px solid var(--mb-line);
  background: var(--mb-surface);
  color: var(--mb-ink);
  font-size: 13px;
  font-weight: 500;
  transition: border-color 140ms var(--ease), background 140ms var(--ease), transform 110ms var(--ease);
}
.ctrl-btn:hover { border-color: var(--mb-line-strong); background: var(--mb-elevated); }
.ctrl-btn:active { transform: translateY(1px); }
.ctrl-btn.primary {
  background: var(--mb-cta-bg);
  color: var(--mb-cta-fg);
  border-color: transparent;
}
.ctrl-btn.primary:hover { opacity: 0.92; background: var(--mb-cta-bg); }
.ctrl-btn.active {
  border-color: var(--mb-accent);
  color: var(--mb-accent-text);
  background: var(--mb-accent-soft);
}

/* Main Container */
.shell {
  max-width: 1320px;
  margin: 0 auto;
  padding: 0 clamp(14px, 3vw, 32px) 64px;
}

/* Hero Title — stands alone, no tiny eyebrow above h1 */
.studio-head {
  padding: clamp(24px, 3.6vw, 44px) 0 clamp(18px, 2.4vw, 28px);
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 16px 32px;
  align-items: end;
  border-bottom: 1px solid var(--mb-line);
}
.studio-head h1 {
  margin: 0;
  font-family: var(--font-display);
  font-weight: 400;
  font-size: clamp(34px, 4.6vw, 58px);
  line-height: 0.98;
  letter-spacing: -0.02em;
  color: var(--mb-ink);
}
.studio-head h1 em {
  font-style: italic;
  color: var(--mb-accent-text);
}
.studio-lede {
  margin: 12px 0 0;
  max-width: 62ch;
  color: var(--mb-muted);
  font-size: 15px;
}
.studio-lede strong { color: var(--mb-ink); font-weight: 600; }
.head-stats {
  display: flex;
  gap: 20px;
  flex-wrap: wrap;
}
.head-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.head-stat-val {
  font-family: var(--font-display);
  font-size: 28px;
  line-height: 1;
  color: var(--mb-ink);
}
.head-stat-val.good { color: var(--mb-good); }
.head-stat-lbl {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--mb-muted);
}

/* ── SECTION 1: 3D FOIL ATELIER & INITIALIS FOLIO ─────────────────────────── */
.atelier-section {
  padding: clamp(24px, 3vw, 36px) 0;
  border-bottom: 1px solid var(--mb-line);
}
.atelier-grid {
  display: grid;
  grid-template-columns: minmax(0, 440px) minmax(0, 1fr);
  gap: clamp(24px, 4vw, 52px);
  align-items: start;
}

/* Stage hosting the 3D Foil Card + Spell VFX Canvas */
.foil-stage-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
}
.foil-stage {
  position: relative;
  width: 100%;
  max-width: 390px;
  aspect-ratio: 5 / 6.7;
  display: grid;
  place-items: center;
  border-radius: var(--r-md);
  background: radial-gradient(circle at 50% 42%, color-mix(in srgb, var(--active-school, #E5B85C) 14%, var(--mb-surface)), var(--mb-inset) 86%);
  border: 1px solid var(--mb-line);
  padding: 26px 24px;
  perspective: 980px;
  overflow: hidden;
  user-select: none;
  -webkit-user-select: none;
  touch-action: none;
}
.vfx-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 20;
}

/* Stationary hit box so 3D tilt never clips pointer tracking */
.card-hitbox {
  position: relative;
  width: min(296px, 100%);
  aspect-ratio: 5 / 7;
  z-index: 10;
  cursor: grab;
  transform-style: preserve-3d;
}
.card-hitbox:active { cursor: grabbing; }

.foil-card {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: 16px;
  background: #0B1218;
  overflow: hidden;
  transform-style: preserve-3d;
  will-change: transform;
  box-shadow:
    0 22px 44px rgba(0, 0, 0, 0.48),
    0 4px 12px rgba(0, 0, 0, 0.34);
  isolation: isolate;
}
.foil-card[data-finish="matte"] {
  box-shadow: 0 14px 28px rgba(0, 0, 0, 0.36);
}
.foil-card::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  border: 3.5px solid var(--card-school, #E5B85C);
  z-index: 8;
  pointer-events: none;
}
.foil-card::after {
  content: '';
  position: absolute;
  inset: 5px;
  border-radius: 12px;
  border: 1px solid rgba(248, 232, 184, 0.45);
  z-index: 8;
  pointer-events: none;
}

/* Multi-layer depth-map portrait stack */
.card-portrait {
  position: absolute;
  inset: 0 0 26%;
  overflow: hidden;
  background: #0A131A;
  contain: layout style paint;
}
.depth-layer {
  position: absolute;
  inset: -12%;
  width: 124%;
  height: 124%;
  display: block;
  pointer-events: none;
  will-change: transform;
}
.depth-layer.bg { z-index: 1; }
.depth-layer.mid { z-index: 2; }
.depth-layer.fg { z-index: 3; }

/* Foil holographic sheen + warm lamplight specular + etched micro-grain */
.foil-sheen {
  position: absolute;
  inset: -32%;
  z-index: 4;
  pointer-events: none;
  opacity: 0.46;
  mix-blend-mode: screen;
  background-image:
    radial-gradient(ellipse 46% 36% at 50% 46%, rgba(255, 250, 224, 0.56) 0%, rgba(255, 222, 148, 0.22) 44%, transparent 72%),
    linear-gradient(124deg, transparent 14%, var(--fc1) 26%, var(--fc2) 36%, rgba(255, 252, 236, 0.58) 46%, var(--fc3) 56%, var(--fc4) 66%, transparent 78%);
  will-change: transform, opacity;
}
.foil-glare {
  position: absolute;
  inset: -26%;
  z-index: 5;
  pointer-events: none;
  opacity: 0.22;
  mix-blend-mode: screen;
  background-image:
    repeating-linear-gradient(37deg, rgba(255, 255, 255, 0.06) 0 1px, transparent 1px 5px),
    linear-gradient(114deg, transparent 41%, rgba(255, 252, 240, 0.44) 49.5%, transparent 58%);
  will-change: transform, opacity;
}
.foil-bevel {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  z-index: 9;
  pointer-events: none;
  border: 1.5px solid color-mix(in srgb, var(--foil-rim, #F8D884) 76%, #FFF8E0);
  box-shadow:
    inset 0 1px 0 rgba(255, 250, 230, 0.55),
    inset 0 0 16px color-mix(in srgb, var(--foil-rim, #F8D884) 24%, transparent);
  opacity: 0.65;
}

.foil-card[data-finish="rare"] {
  --fc1: rgba(255, 224, 130, 0.36);
  --fc2: rgba(154, 232, 245, 0.32);
  --fc3: rgba(246, 174, 214, 0.30);
  --fc4: rgba(255, 236, 172, 0.38);
  --foil-rim: #F2CF78;
}
.foil-card[data-finish="legendary"] {
  --fc1: rgba(255, 230, 138, 0.44);
  --fc2: rgba(162, 238, 210, 0.36);
  --fc3: rgba(255, 190, 132, 0.38);
  --fc4: rgba(212, 188, 255, 0.34);
  --foil-rim: #FAD882;
}
.foil-card[data-finish="mythic"] {
  --fc1: rgba(255, 216, 122, 0.48);
  --fc2: rgba(255, 146, 186, 0.40);
  --fc3: rgba(138, 226, 255, 0.38);
  --fc4: rgba(255, 176, 108, 0.44);
  --foil-rim: #FFB470;
}
.foil-card[data-finish="matte"] .foil-sheen,
.foil-card[data-finish="matte"] .foil-glare,
.foil-card[data-finish="matte"] .foil-bevel {
  display: none;
}

/* Card overlays: Mana cost, P/T crest, school emblem, bottom rules frame */
.card-cost-pill {
  position: absolute;
  top: 13px;
  left: 13px;
  z-index: 7;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 4px 7px;
  border-radius: 999px;
  background: rgba(8, 16, 24, 0.88);
  border: 1px solid rgba(255, 248, 230, 0.28);
}
.card-pt-pill {
  position: absolute;
  top: 13px;
  right: 13px;
  z-index: 7;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 7px;
  background: rgba(8, 20, 30, 0.92);
  border: 1.5px solid var(--card-school, #E5B85C);
  color: #FFF7E7;
  font-family: var(--font-display);
  font-size: 20px;
  line-height: 1;
}
.card-rarity-badge {
  position: absolute;
  top: 50px;
  left: 13px;
  z-index: 7;
  padding: 2px 7px;
  border-radius: 3px;
  background: rgba(8, 16, 24, 0.82);
  border: 1px solid rgba(255, 242, 200, 0.25);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--foil-rim, #ECE8DE);
}

.card-frame {
  position: absolute;
  inset: 47% 0 0;
  z-index: 6;
  padding: 26px 17px 14px;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 5px;
  background: linear-gradient(
    to bottom,
    transparent 0%,
    rgba(6, 13, 20, 0.88) 22%,
    rgba(9, 17, 24, 0.96) 44%,
    color-mix(in srgb, var(--card-school, #E5B85C) 18%, #071018) 115%
  );
  color: #F3EFE6;
  text-align: left;
}
.card-title {
  font-family: var(--font-display);
  font-size: 24px;
  line-height: 1.02;
  color: #FFF7E8;
  margin: 0;
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.85);
}
.card-type {
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--card-school, #E5B85C);
}
.card-rules {
  font-size: 12.2px;
  line-height: 1.38;
  color: #ECE8DE;
  margin: 2px 0 0;
}
.card-rules strong { color: #FFF3D1; font-weight: 600; }
.card-flavor {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 13px;
  line-height: 1.28;
  color: rgba(236, 232, 222, 0.74);
  margin: 3px 0 0;
  padding-top: 5px;
  border-top: 1px solid rgba(236, 232, 222, 0.16);
}

/* Depth-map X-Ray telemetry overlay */
.xray-hud {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 10px;
  z-index: 25;
  display: none;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 4px;
  background: rgba(9, 12, 15, 0.88);
  border: 1px solid rgba(236, 232, 222, 0.22);
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: #ECE8DE;
}
.foil-stage.xray .xray-hud { display: flex; }
.foil-stage.xray .depth-layer.bg { filter: saturate(0.2) contrast(1.15); }
.foil-stage.xray .depth-layer.mid { outline: 1px dashed rgba(91, 155, 255, 0.7); }
.foil-stage.xray .depth-layer.fg { filter: drop-shadow(0 0 10px rgba(232, 91, 58, 0.7)); }

/* Card Controls under stage */
.stage-controls {
  width: 100%;
  max-width: 390px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
}

/* Right column: School selector + INITIĀLIS editorial folio + quick stats */
.folio-col {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}
.school-rail {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.school-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 0 14px;
  border-radius: var(--r-sm);
  border: 1px solid var(--mb-line);
  background: var(--mb-surface);
  color: var(--mb-ink);
  font-size: 13.5px;
  font-weight: 500;
  transition: border-color 140ms var(--ease), background 140ms var(--ease);
}
.school-chip:hover { border-color: var(--mb-line-strong); background: var(--mb-elevated); }
.school-chip.active {
  border-color: var(--chip-color, var(--mb-accent));
  background: color-mix(in srgb, var(--chip-color, var(--mb-accent)) 14%, var(--mb-surface));
}
.school-chip-delta {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--mb-muted);
}
.school-chip.active .school-chip-delta { color: var(--mb-ink); }

/* Authentic INITIĀLIS Editorial Drop-Cap Spread (matching src/foil.css) */
.editorial-folio {
  padding: 20px 22px;
  border-radius: var(--r-md);
  background: var(--mb-surface);
  border: 1px solid var(--mb-line);
}
.folio-meta-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--mb-line);
}
.folio-card-name {
  font-family: var(--font-display);
  font-size: 28px;
  line-height: 1.05;
  margin: 0;
}
.folio-patch-tag {
  font-family: var(--font-mono);
  font-size: 11.5px;
  padding: 3px 9px;
  border-radius: 3px;
  background: var(--mb-good-soft);
  color: var(--mb-good);
}

.initialis-lead {
  font-size: 15.5px;
  line-height: 1.68;
  color: var(--mb-ink);
  max-width: 58ch;
  margin: 0;
  text-wrap: pretty;
}
.initialis-lead::first-letter {
  float: left;
  font-family: var(--font-display);
  font-weight: 400;
  font-size: 3.75em;
  line-height: 0.78;
  color: var(--mb-accent-text);
  padding: 0.04em 0.06em 0.09em 0;
  margin: 0.05em 0.16em -0.02em 0;
  border-bottom: 1.5px solid color-mix(in srgb, var(--mb-accent-text) 52%, transparent);
  letter-spacing: -0.02em;
}

.folio-specs {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--mb-line);
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.spec-box {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.spec-k {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--mb-muted);
}
.spec-v {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--mb-ink);
}
.spec-v.good { color: var(--mb-good); }
.spec-v.warn { color: var(--mb-warn); }

.finish-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 16px;
  border-radius: var(--r-md);
  background: var(--mb-surface);
  border: 1px solid var(--mb-line);
}
.finish-label {
  font-size: 13px;
  color: var(--mb-muted);
}
.finish-pills {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.mini-pill {
  min-height: 32px;
  padding: 0 11px;
  border-radius: 3px;
  border: 1px solid var(--mb-line);
  background: var(--mb-canvas);
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--mb-muted);
}
.mini-pill:hover { color: var(--mb-ink); border-color: var(--mb-line-strong); }
.mini-pill.active {
  background: var(--mb-cta-bg);
  color: var(--mb-cta-fg);
  border-color: transparent;
}

/* ── SECTION 2: BEFORE VS AFTER BALANCE PATCH LAB ─────────────────────────── */
.lab-section {
  padding: clamp(28px, 3.6vw, 44px) 0 16px;
}
.lab-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 20px;
}
.lab-header h2 {
  margin: 0;
  font-family: var(--font-display);
  font-weight: 400;
  font-size: clamp(28px, 3.4vw, 40px);
  line-height: 1.05;
  letter-spacing: -0.015em;
}
.lab-sub {
  margin: 6px 0 0;
  color: var(--mb-muted);
  font-size: 14px;
}

/* 4-KPI Proof Strip */
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1px;
  background: var(--mb-line);
  border: 1px solid var(--mb-line);
  border-radius: var(--r-md);
  overflow: hidden;
  margin-bottom: 24px;
}
.kpi-cell {
  background: var(--mb-surface);
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.kpi-lbl {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--mb-muted);
}
.kpi-nums {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.kpi-before {
  font-family: var(--font-mono);
  font-size: 13px;
  color: var(--mb-muted);
  text-decoration: line-through;
}
.kpi-after {
  font-family: var(--font-display);
  font-size: 30px;
  line-height: 1;
  color: var(--mb-good);
}
.kpi-note {
  font-size: 12.5px;
  color: var(--mb-muted);
}

/* Lab Panels Grid */
.panels-2col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
  margin-bottom: 20px;
}
.panel {
  background: var(--mb-surface);
  border: 1px solid var(--mb-line);
  border-radius: var(--r-md);
  padding: 20px 22px;
  min-width: 0;
}
.panel-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.panel-title {
  margin: 0;
  font-family: var(--font-display);
  font-weight: 400;
  font-size: 24px;
  line-height: 1.1;
}
.panel-desc {
  margin: 0 0 16px;
  font-size: 13.5px;
  color: var(--mb-muted);
}

/* SVG Charts */
.chart-svg {
  width: 100%;
  height: auto;
  display: block;
  overflow: visible;
}

/* Interactive Tables */
.filter-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.pill-group {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.search-input {
  min-height: 34px;
  padding: 0 11px;
  border-radius: var(--r-sm);
  border: 1px solid var(--mb-line);
  background: var(--mb-canvas);
  color: var(--mb-ink);
  font-size: 13px;
  width: 210px;
  max-width: 100%;
}

.table-scroll {
  width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}
table.data-tbl {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
table.data-tbl th {
  text-align: left;
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  color: var(--mb-muted);
  padding: 8px 10px;
  border-bottom: 1px solid var(--mb-line-strong);
  white-space: nowrap;
}
table.data-tbl td {
  padding: 9px 10px;
  border-bottom: 1px solid var(--mb-line);
  vertical-align: middle;
}
table.data-tbl tr:last-child td { border-bottom: none; }
table.data-tbl tr:hover td { background: color-mix(in srgb, var(--mb-elevated) 55%, transparent); }
.num { text-align: right; font-family: var(--font-mono); white-space: nowrap; }
.pos { color: var(--mb-good); font-weight: 600; }
.neg { color: var(--mb-bad); font-weight: 600; }
.muted-num { color: var(--mb-muted); }

.school-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 6px;
  vertical-align: middle;
}
.tag-chip {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 3px;
  font-family: var(--font-mono);
  font-size: 10.5px;
  margin-left: 6px;
  vertical-align: middle;
}
.tag-pareto { background: var(--mb-good-soft); color: var(--mb-good); }
.tag-spark { background: var(--mb-accent-soft); color: var(--mb-accent-text); }
.tag-slow { background: var(--mb-warn-soft); color: var(--mb-warn); }

/* Surgical Patch Diff Viewer */
.diff-box {
  margin: 0;
  padding: 16px 18px;
  border-radius: var(--r-sm);
  background: var(--mb-inset);
  border: 1px solid var(--mb-line);
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.55;
  overflow-x: auto;
  white-space: pre;
}
.diff-add { color: var(--mb-good); background: var(--mb-good-soft); display: block; padding: 0 4px; }
.diff-del { color: var(--mb-bad); background: var(--mb-bad-soft); display: block; padding: 0 4px; }
.diff-hdr { color: var(--mb-warn); font-weight: 600; display: block; }
.diff-ctx { color: var(--mb-muted); display: block; }

/* Colophon Footer */
.colophon {
  margin-top: 40px;
  padding-top: 20px;
  border-top: 1px solid var(--mb-line);
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
  font-size: 13px;
  color: var(--mb-muted);
}
.colophon strong { color: var(--mb-ink); font-weight: 500; }

/* Reduced motion strict compliance */
@media (prefers-reduced-motion: reduce) {
  .foil-card, .depth-layer, .foil-sheen, .foil-glare {
    transform: none !important;
    transition: none !important;
  }
}

/* Responsive Phone (390x844) */
@media (max-width: 960px) {
  .studio-head { grid-template-columns: 1fr; }
  .atelier-grid { grid-template-columns: 1fr; }
  .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .panels-2col { grid-template-columns: 1fr; }
}
@media (max-width: 540px) {
  .topbar-inner { padding: 10px 14px; }
  .brand-sep, .brand-sub { display: none; }
  .foil-stage { padding: 18px 14px; }
  .card-hitbox { width: min(272px, 100%); }
  .folio-specs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .kpi-after { font-size: 25px; }
  .panel { padding: 16px 14px; }
  .editorial-folio { padding: 16px 15px; }
  .search-input { width: 100%; }
  .ctrl-btn, .school-chip, .seg-btn { min-height: 40px; }
}
</style>
</head>
<body>

<header class="topbar">
  <div class="topbar-inner">
    <a class="brand" href="#atelier">
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="none" stroke="var(--mb-accent)" stroke-width="1.8" />
        <path d="M12 2a10 10 0 1 0 10 10A7.6 7.6 0 0 1 12 2Z" fill="var(--mb-accent)" />
        <circle cx="15.5" cy="8.5" r="1.4" fill="var(--mb-ink)" />
      </svg>
      <span class="brand-name">Maelstrom</span>
      <span class="brand-sep">/</span>
      <span class="brand-sub">Foil &amp; Game-Night Patch Studio</span>
    </a>
    <div class="nav-controls">
      <div class="seg-nav" role="tablist" aria-label="Studio sections">
        <button class="seg-btn active" data-jump="atelier" role="tab" aria-selected="true">Foil Atelier</button>
        <button class="seg-btn" data-jump="patch-lab" role="tab" aria-selected="false">Patch Lab</button>
        <button class="seg-btn" data-jump="diff-panel" role="tab" aria-selected="false">Diff</button>
      </div>
      <button class="ctrl-btn" id="theme-toggle" type="button" aria-label="Toggle Light and Dark theme">Light paper</button>
    </div>
  </div>
</header>

<main class="shell">
  <section class="studio-head">
    <div>
      <h1>Foil craft &amp; <em>Game-Night</em> balance</h1>
      <p class="studio-lede">
        Tilt five depth-mapped Edition-2 prints, trigger bespoke school VFX, and inspect a
        <strong>30,720-duel paired verification</strong> proving a 3-file patch fixes Dawn’s deficit,
        slow-timing draft traps, and unblockable spark kills.
      </p>
    </div>
    <div class="head-stats">
      <div class="head-stat">
        <span class="head-stat-val good" id="hdr-spread">1.96%</span>
        <span class="head-stat-lbl">School spread (was 4.14%)</span>
      </div>
      <div class="head-stat">
        <span class="head-stat-val good" id="hdr-spark">0.0%</span>
        <span class="head-stat-lbl">Spark trigger kills (was 23.4%)</span>
      </div>
      <div class="head-stat">
        <span class="head-stat-val" id="hdr-duels">30,720</span>
        <span class="head-stat-lbl">Paired duels · 768 pods</span>
      </div>
    </div>
  </section>

  <!-- SECTION 1: 60FPS 3D TILT-PARALLAX DEPTH-MAP FOIL ATELIER -->
  <section class="atelier-section" id="atelier">
    <div class="atelier-grid">
      <div class="foil-stage-wrap">
        <div class="foil-stage" id="foil-stage">
          <canvas class="vfx-canvas" id="vfx-canvas" aria-hidden="true"></canvas>
          <div class="card-hitbox" id="card-hitbox" role="application" aria-label="Interactive 3D tilt-parallax foil card. Move pointer or drag to tilt, double click to cast spell.">
            <article class="foil-card" id="foil-card" data-finish="mythic">
              <div class="card-portrait" id="card-portrait">
                <canvas class="depth-layer bg" id="layer-bg"></canvas>
                <canvas class="depth-layer mid" id="layer-mid"></canvas>
                <canvas class="depth-layer fg" id="layer-fg"></canvas>
                <div class="foil-sheen" id="foil-sheen" aria-hidden="true"></div>
                <div class="foil-glare" id="foil-glare" aria-hidden="true"></div>
              </div>
              <div class="card-cost-pill" id="card-cost"></div>
              <div class="card-pt-pill" id="card-pt"></div>
              <div class="card-rarity-badge" id="card-rarity-badge">Mythic Foil</div>
              <div class="card-frame">
                <h2 class="card-title" id="card-title">Sun Reckoning</h2>
                <div class="card-type" id="card-type">Legendary Ritual · Dawn</div>
                <p class="card-rules" id="card-rules"></p>
                <p class="card-flavor" id="card-flavor"></p>
              </div>
              <div class="foil-bevel" id="foil-bevel" aria-hidden="true"></div>
            </article>
          </div>
          <div class="xray-hud" id="xray-hud">
            <span id="hud-tilt">Tilt 0.0° / 0.0°</span>
            <span id="hud-depth">BG -0px · MID +0px · FG +0px</span>
          </div>
        </div>

        <div class="stage-controls">
          <button class="ctrl-btn primary" id="cast-btn" type="button">Cast spell</button>
          <button class="ctrl-btn active" id="gyro-btn" type="button" aria-pressed="true">Gyro shimmer</button>
          <button class="ctrl-btn" id="xray-btn" type="button" aria-pressed="false">Depth X-ray</button>
        </div>
      </div>

      <div class="folio-col">
        <div class="school-rail" id="school-rail" role="tablist" aria-label="Select school foil card"></div>

        <div class="editorial-folio">
          <div class="folio-meta-row">
            <h2 class="folio-card-name" id="folio-name">Sun Reckoning</h2>
            <span class="folio-patch-tag" id="folio-badge">Patched · art=22</span>
          </div>
          <p class="initialis-lead" id="folio-lead"></p>
          <div class="folio-specs" id="folio-specs"></div>
        </div>

        <div class="finish-bar">
          <span class="finish-label">Print finish boundary (Rare+ foil vs Common matte)</span>
          <div class="finish-pills" id="finish-pills">
            <button class="mini-pill active" data-finish="mythic" type="button">Mythic</button>
            <button class="mini-pill" data-finish="legendary" type="button">Legendary</button>
            <button class="mini-pill" data-finish="rare" type="button">Rare</button>
            <button class="mini-pill" data-finish="matte" type="button">Matte Common</button>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- SECTION 2: BEFORE VS AFTER BALANCE PATCH LAB -->
  <section class="lab-section" id="patch-lab">
    <div class="lab-header">
      <div>
        <h2>Before vs After · Game-Night Balance Lab</h2>
        <p class="lab-sub">
          Exact paired simulation on Maelstrom’s real Edition-2 engine · 48 stratified mechanics (8 timings × 6 conditions, 12 per reward) · 95% independent draft-pod cluster CIs.
        </p>
      </div>
      <div class="seg-nav" id="compare-mode" role="group" aria-label="Comparison view">
        <button class="seg-btn active" data-mode="both" type="button">Before vs After</button>
        <button class="seg-btn" data-mode="before" type="button">Live Edition 2</button>
        <button class="seg-btn" data-mode="after" type="button">Candidate Patch</button>
      </div>
    </div>

    <div class="kpi-grid" id="kpi-grid"></div>

    <div class="panels-2col">
      <div class="panel">
        <div class="panel-top">
          <h3 class="panel-title">School Balance Convergence</h3>
          <div class="pill-group" id="school-metric-pills">
            <button class="mini-pill active" data-smetric="deck" type="button">Non-Mirror Deck</button>
            <button class="mini-pill" data-smetric="card" type="button">Per-Card (Wave 1)</button>
          </div>
        </div>
        <p class="panel-desc" id="school-chart-desc">
          Hollow markers show Live Edition 2 (±95% pod CI); solid markers show Candidate Patch v1. Spread shrinks from 4.14% to 1.96%.
        </p>
        <svg class="chart-svg" id="school-chart" viewBox="0 0 560 250" role="img" aria-label="School win rate before and after patch"></svg>
      </div>

      <div class="panel">
        <div class="panel-top">
          <h3 class="panel-title">Slow-Timing Signature Tax</h3>
          <span class="tag-chip tag-slow">second · answer · spell</span>
        </div>
        <p class="panel-desc">
          Causal win-rate delta on cost ≥ 3 signature-eligible creatures. Exempting slow timings flips the −0.52% draft trap to +1.27% (±0.84%).
        </p>
        <svg class="chart-svg" id="timing-chart" viewBox="0 0 560 250" role="img" aria-label="Signature win rate delta by timing"></svg>
      </div>
    </div>

    <div class="panels-2col">
      <div class="panel">
        <div class="panel-top">
          <h3 class="panel-title">Card-Slot Outliers (n ≥ 400)</h3>
          <div class="pill-group" id="outlier-school-pills">
            <button class="mini-pill active" data-oschool="ALL" type="button">Top Shifts</button>
            <button class="mini-pill" data-oschool="Dawn" type="button">Dawn</button>
            <button class="mini-pill" data-oschool="Bloom" type="button">Bloom</button>
            <button class="mini-pill" data-oschool="Ember" type="button">Ember</button>
            <button class="mini-pill" data-oschool="Tide" type="button">Tide</button>
            <button class="mini-pill" data-oschool="Dusk" type="button">Dusk</button>
          </div>
        </div>
        <p class="panel-desc">
          Card-slot spread narrows from 9.19% to 5.18%. Dawn’s Legendary Ritual (art=22) jumps from 0 drafted decks to 1,160 games at 52.5%.
        </p>
        <div class="table-scroll">
          <table class="data-tbl" id="outlier-table"></table>
        </div>
      </div>

      <div class="panel">
        <div class="panel-top">
          <h3 class="panel-title">Pareto Champions &amp; Spark Cap</h3>
          <div class="pill-group" id="mech-filter-pills">
            <button class="mini-pill active" data-mfilter="headline" type="button">Headline</button>
            <button class="mini-pill" data-mfilter="pareto" type="button">Pareto</button>
            <button class="mini-pill" data-mfilter="spark" type="button">Spark (12)</button>
            <button class="mini-pill" data-mfilter="slow" type="button">Slow (18)</button>
            <button class="mini-pill" data-mfilter="all" type="button">All 48</button>
          </div>
        </div>
        <div class="filter-row">
          <span class="panel-desc" style="margin:0">Unblockable spark trigger kills fall from 23.4% to 0.0% while skill separation and comebacks climb.</span>
          <input class="search-input" id="mech-search" type="search" placeholder="Filter mechanics..." aria-label="Filter mechanics" />
        </div>
        <div class="table-scroll">
          <table class="data-tbl" id="mech-table"></table>
        </div>
      </div>
    </div>

    <div class="panel" id="diff-panel">
      <div class="panel-top">
        <h3 class="panel-title">Surgical Game-Night Patch Diff (3 files · 6 hunks)</h3>
        <div class="pill-group">
          <button class="ctrl-btn" id="copy-diff-btn" type="button">Copy diff</button>
        </div>
      </div>
      <p class="panel-desc">
        Exact verified diff tested in <code>evals/game-night-patch/run.ts</code> against live <code>src/world.ts</code>, <code>src/designSet.ts</code>, and <code>src/duel.ts</code>.
      </p>
      <pre class="diff-box" id="diff-box"></pre>
    </div>
  </section>

  <footer class="colophon">
    <div>
      <strong>Maelstrom · Foil &amp; Game-Night Patch Studio</strong><br />
      Zero-dependency interactive lab · Canvas depth-map foil shaders · 30,720 paired Edition-2 duels.
    </div>
    <div>
      Source harness: <code>evals/game-night-patch/run.ts</code> · Patch diff: <code>candidate-patch.diff</code>
    </div>
  </footer>
</main>

<script>
const DATA = ${JSON.stringify(EMBED)};

// Authentic Maelstrom vector Mana Pips (from src/Mana.tsx — zero Unicode emoji)
const MANA_PATHS = {
  W: ['#fff4cc', 'M12 2l2 5 5-2-2 5 5 2-5 2 2 5-5-2-2 5-2-5-5 2 2-5-5-2 5-2-2-5 5 2ZM16 12a4 4 0 1 0-8 0 4 4 0 1 0 8 0'],
  U: ['#8cd7ff', 'M15 2C14 9 19 10 19 15A7 7 0 0 1 5 15Q5 10 15 2ZM8 13Q6 19 12 19Q9 17 8 13'],
  B: ['#c8bcd8', 'M8 20v-3Q3 16 4 10C5 1 19 1 20 10Q21 16 16 17v3h-2v-3h-1v4h-2v-4h-1v3ZM6 10q0 7 5 2ZM18 10l-5 2q5 5 5-2'],
  R: ['#ff977d', 'M10 21C4 20 2 14 7 8Q6 12 9 12C8 8 13 6 11 2Q17 5 15 13Q18 12 18 8C23 15 18 21 13 21Q16 18 12 14Q8 18 10 21'],
  G: ['#88da94', 'M6 15a4 4 0 0 1 0-8 6 6 0 0 1 12 0 4 4 0 1 1-3 7l-2 2 1 3 4 2H6l4-2 1-3-3-2ZM12 14l4-4-3 1-1-4-1 4-3-1Z'],
};
const SCHOOL_CODE = { Dawn: 'W', Tide: 'U', Dusk: 'B', Ember: 'R', Bloom: 'G' };
const SCHOOL_HEX = {
  Dawn: '#E5B85C',
  Tide: '#5B9BFF',
  Dusk: '#B08BFF',
  Ember: '#E85B3A',
  Bloom: '#4EC987',
};

function pipSvg(code, size = 18) {
  const entry = MANA_PATHS[code];
  if (entry) {
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" aria-hidden="true">' +
      '<circle cx="12" cy="12" r="11.2" fill="' + entry[0] + '" stroke="#17141d" stroke-width="1.2"/>' +
      '<path fill="#15141b" fill-rule="evenodd" d="' + entry[1] + '"/></svg>';
  }
  return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="11.2" fill="#e1dfd8" stroke="#17141d" stroke-width="1.2"/>' +
    '<text x="12" y="16.8" text-anchor="middle" fill="#15141b" font-family="Georgia,serif" font-weight="700" font-size="14">' + code + '</text></svg>';
}

// Five flagship depth-mapped foil showcase cards (one per school)
const CARDS = {
  Dawn: {
    school: 'Dawn',
    title: 'Sun Reckoning',
    type: 'Legendary Ritual · Dawn',
    cost: ['4', 'W', 'W'],
    pt: 'Blast 3',
    finish: 'mythic',
    badge: 'Patched · art=22 (n=0 → 1,160)',
    rules: '<strong>Deal 3 damage to each enemy creature.</strong> Draw a card for each white card you played earlier this turn, including lands.',
    flavor: '“The first bell wakes the clouds; the second clears the field.”',
    lead: 'Across 147,456 Wave-1 duels, Dawn trailed Bloom by 6.4 points because its high-tax Shield and Lifelink curve lacked early stamina—and its Legendary Ritual slot was a dead lifegain spell drafted zero times in 768 pods. Swapping art=22 to a solar Blast and granting +1 health through cost 3 lifts Dawn to 49.74% non-mirror parity.',
    specs: [
      ['Deck Win Rate', '48.04% → 49.74%', 'good'],
      ['Draft Volume', '+16.5% picks', 'good'],
      ['Ritual art=22', '0 → 1,160 games (52.5%)', 'good'],
    ],
  },
  Tide: {
    school: 'Tide',
    title: 'Abyssal Undertow',
    type: 'Reaction · Tide',
    cost: ['1', 'U'],
    pt: 'Counter',
    finish: 'legendary',
    badge: 'Slow-Timing Exemption · answer',
    rules: '<strong>Freeze target enemy creature for 2 turns.</strong><br/><strong>Undertow:</strong> Or counter the pending spell if its cost ≤ your blue lands.',
    flavor: '“A silver fish leaps; moonlight ripples outlast the splash.”',
    lead: 'In live Edition 2, Tide’s reaction-heavy answer and spell archetypes suffered a hidden trap: docking −1 power from signature creatures on low-frequency timings turned build-arounds into a −1.41% liability. Exempting answer, second, and spell flips answer signature delta to +1.45% while Tide holds steady at 49.47%.',
    specs: [
      ['Deck Win Rate', '49.29% → 49.47%', 'good'],
      ['Answer Sig Delta', '−1.41% → +1.45%', 'good'],
      ['Tide art=22', '48.1% → 51.9%', 'good'],
    ],
  },
  Dusk: {
    school: 'Dusk',
    title: 'Velvet Eclipse',
    type: 'Creature · Dusk Mythic',
    cost: ['5', 'B', 'B'],
    pt: '6 / 5',
    finish: 'mythic',
    badge: 'Balanced Anchor · 49.55%',
    rules: '<strong>Flying · Lifelink</strong><br/>When this creature enters, each other creature you control gets +1/+1 permanently.',
    flavor: '“When the shadow cuts the sun, stars gather at the rim.”',
    lead: 'Velvet Eclipse anchors Dusk’s midrange graveyard identity right on the equilibrium line. While Bloom and Ember previously crowded out the top eight card slots with untrimmed rare triggers, Game-Night Patch v1 narrows card-slot spread from 9.19% down to 5.18% and lifts Dusk’s Mythic art=15 by +1.95%.',
    specs: [
      ['Deck Win Rate', '49.79% → 49.55%', ''],
      ['Mythic art=15', '47.4% → 49.4%', 'good'],
      ['Enter/Company Drain', '41.8% comebacks', 'good'],
    ],
  },
  Ember: {
    school: 'Ember',
    title: 'Cinder Sovereign',
    type: 'Creature · Ember Signature',
    cost: ['2', 'R'],
    pt: '3 / 2',
    finish: 'rare',
    badge: 'Non-Lethal Spark · 0.0% trig kills',
    rules: '<strong>Haste</strong><br/><strong>Copper Rush · Spark:</strong> Deal 1 damage to your opponent (to a minimum of 1 life).',
    flavor: '“A spark races the clock; steel still decides the final blow.”',
    lead: 'Ember’s aggressive spark triggers previously ended 25.4% of attack/company games before blockers even mattered. Capping world and signature spark damage at a 1-life floor preserves Ember’s full 20-to-1 pressure while dropping unblockable trigger kills to 0.0%—boosting skill separation on attack/company from 73.4% to 79.7%.',
    specs: [
      ['Deck Win Rate', '50.64% → 49.79%', 'good'],
      ['Spark Trigger Kills', '23.4% → 0.0%', 'good'],
      ['Attack/Spark Skill', '73.4% → 79.7%', 'good'],
    ],
  },
  Bloom: {
    school: 'Bloom',
    title: 'Heartwood Monarch',
    type: 'Creature · Bloom Rare',
    cost: ['3', 'G', 'G'],
    pt: '4 / 4',
    finish: 'legendary',
    badge: 'Curve Symmetry · art=13/14 trim',
    rules: '<strong>Trample</strong><br/>When this creature enters, gain 1 life for each creature you control, including this one.',
    flavor: '“Even stone takes root where the canopy drinks first.”',
    lead: 'Bloom led every metric in Wave 1 thanks to two compounded advantages: +1 bonus health across five early creatures (cost ≤ 2) and full rare stat budgets on entry-heal (art=13) and death-draw-2 (art=14). Mirroring Ember’s cost === 2 rule and trimming rare bonus on art=13/14 brings Bloom to a healthy 51.43%.',
    specs: [
      ['Deck Win Rate', '52.19% → 51.43%', 'good'],
      ['Bloom art=13', '54.3% → 52.6%', 'good'],
      ['Bloom art=0 (1-drop)', '52.0% → 48.6%', 'good'],
    ],
  },
};

// ── PROCEDURAL 3-LAYER DEPTH-MAP CANVAS PAINTING ENGINE ──────────────────────
function drawSchoolLayers(school) {
  const cBg = document.getElementById('layer-bg');
  const cMid = document.getElementById('layer-mid');
  const cFg = document.getElementById('layer-fg');
  const W = 420, H = 440;
  for (const c of [cBg, cMid, cFg]) {
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  }
  const bg = cBg.getContext('2d');
  const mid = cMid.getContext('2d');
  const fg = cFg.getContext('2d');
  bg.clearRect(0, 0, W, H);
  mid.clearRect(0, 0, W, H);
  fg.clearRect(0, 0, W, H);

  if (school === 'Dawn') {
    // BG: Radiant celestial cathedral sky + solar rays
    const g = bg.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#1B1928');
    g.addColorStop(0.38, '#5E3D28');
    g.addColorStop(0.72, '#D99E46');
    g.addColorStop(1, '#F8E0A0');
    bg.fillStyle = g;
    bg.fillRect(0, 0, W, H);
    // Sunburst rays
    bg.save();
    bg.translate(W * 0.5, H * 0.42);
    for (let i = 0; i < 18; i++) {
      bg.rotate((Math.PI * 2) / 18);
      bg.fillStyle = 'rgba(255, 245, 204, 0.08)';
      bg.beginPath();
      bg.moveTo(0, 0);
      bg.lineTo(-14, -260);
      bg.lineTo(14, -260);
      bg.closePath();
      bg.fill();
    }
    bg.restore();
    // Cloud bank
    bg.fillStyle = 'rgba(255, 240, 200, 0.22)';
    for (let i = 0; i < 7; i++) {
      bg.beginPath();
      bg.arc(40 + i * 62, 300 + (i % 2) * 18, 56, 0, Math.PI * 2);
      bg.fill();
    }

    // MID: Gilded stained-glass cathedral arches & floating spires
    mid.strokeStyle = 'rgba(255, 232, 168, 0.55)';
    mid.lineWidth = 2.5;
    for (let k = -1; k <= 1; k++) {
      const cx = W * 0.5 + k * 115;
      mid.fillStyle = 'rgba(42, 26, 20, 0.52)';
      mid.beginPath();
      mid.moveTo(cx - 42, H);
      mid.lineTo(cx - 42, 175);
      mid.quadraticCurveTo(cx, 88, cx + 42, 175);
      mid.lineTo(cx + 42, H);
      mid.closePath();
      mid.fill();
      mid.stroke();
    }
    // Celestial orbital rings
    mid.strokeStyle = 'rgba(255, 238, 180, 0.65)';
    mid.lineWidth = 1.6;
    mid.beginPath(); mid.arc(W * 0.5, 178, 92, 0, Math.PI * 2); mid.stroke();
    mid.setLineDash([4, 6]);
    mid.beginPath(); mid.arc(W * 0.5, 178, 114, 0, Math.PI * 2); mid.stroke();
    mid.setLineDash([]);

    // FG: Solar Archon silhouette with radiant gilded wings & sun-disk halo
    const sunG = fg.createRadialGradient(W * 0.5, 176, 8, W * 0.5, 176, 78);
    sunG.addColorStop(0, '#FFFDF0');
    sunG.addColorStop(0.45, '#F5C45E');
    sunG.addColorStop(1, 'rgba(232, 140, 42, 0)');
    fg.fillStyle = sunG;
    fg.beginPath(); fg.arc(W * 0.5, 176, 78, 0, Math.PI * 2); fg.fill();

    // Sweeping feathered wings
    for (const dir of [-1, 1]) {
      fg.save();
      fg.translate(W * 0.5, 205);
      fg.scale(dir, 1);
      for (let f = 0; f < 6; f++) {
        fg.fillStyle = f % 2 === 0 ? '#FFF4D2' : '#E8B856';
        fg.beginPath();
        fg.moveTo(10, -10 + f * 7);
        fg.quadraticCurveTo(90 + f * 12, -88 + f * 18, 152 - f * 11, -36 + f * 24);
        fg.quadraticCurveTo(86, 6 + f * 14, 12, 14 + f * 8);
        fg.closePath();
        fg.fill();
      }
      fg.restore();
    }
    // Archon cloak & raised spear of light
    fg.fillStyle = '#201824';
    fg.beginPath();
    fg.moveTo(W * 0.5, 146);
    fg.lineTo(W * 0.5 + 32, 315);
    fg.lineTo(W * 0.5 - 32, 315);
    fg.closePath();
    fg.fill();
    fg.fillStyle = '#FFF8DF';
    fg.beginPath(); fg.arc(W * 0.5, 144, 15, 0, Math.PI * 2); fg.fill();
    fg.strokeStyle = '#FFF7D6';
    fg.lineWidth = 3.5;
    fg.beginPath(); fg.moveTo(W * 0.5, 76); fg.lineTo(W * 0.5, 310); fg.stroke();
    fg.fillStyle = '#FFFDF5';
    fg.beginPath();
    fg.moveTo(W * 0.5, 52); fg.lineTo(W * 0.5 + 11, 86); fg.lineTo(W * 0.5, 78); fg.lineTo(W * 0.5 - 11, 86);
    fg.closePath(); fg.fill();
  } else if (school === 'Tide') {
    // BG: Deep oceanic twilight & moonlight shafts
    const g = bg.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#071424');
    g.addColorStop(0.45, '#0F365E');
    g.addColorStop(0.85, '#1B618C');
    g.addColorStop(1, '#081C2E');
    bg.fillStyle = g;
    bg.fillRect(0, 0, W, H);
    // Diagonal caustic shafts
    for (let i = 0; i < 6; i++) {
      bg.fillStyle = 'rgba(140, 215, 255, 0.08)';
      bg.beginPath();
      bg.moveTo(40 + i * 68, 0);
      bg.lineTo(82 + i * 68, 0);
      bg.lineTo(20 + i * 68, H);
      bg.lineTo(-10 + i * 68, H);
      bg.closePath();
      bg.fill();
    }
    // Moon reflection disc
    const mg = bg.createRadialGradient(W * 0.52, 118, 6, W * 0.52, 118, 92);
    mg.addColorStop(0, 'rgba(224, 248, 255, 0.85)');
    mg.addColorStop(0.4, 'rgba(91, 175, 255, 0.28)');
    mg.addColorStop(1, 'rgba(91, 175, 255, 0)');
    bg.fillStyle = mg;
    bg.beginPath(); bg.arc(W * 0.52, 118, 92, 0, Math.PI * 2); bg.fill();

    // MID: Sunken spire ruins & coral arches
    mid.fillStyle = 'rgba(7, 24, 42, 0.72)';
    mid.beginPath();
    mid.moveTo(0, H); mid.lineTo(0, 230); mid.lineTo(70, 150); mid.lineTo(124, 245);
    mid.lineTo(295, 250); mid.lineTo(356, 138); mid.lineTo(W, 210); mid.lineTo(W, H);
    mid.closePath(); mid.fill();
    // Concentric undertow ripples
    mid.strokeStyle = 'rgba(140, 224, 255, 0.36)';
    mid.lineWidth = 1.8;
    for (let r = 1; r <= 4; r++) {
      mid.beginPath();
      mid.ellipse(W * 0.5, 245, 42 * r, 14 * r, 0, 0, Math.PI * 2);
      mid.stroke();
    }

    // FG: Coiling Abyssal Leviathan / Silver Tidal Serpent
    fg.strokeStyle = '#9BE3FF';
    fg.lineWidth = 18;
    fg.lineCap = 'round';
    fg.beginPath();
    fg.moveTo(78, 305);
    fg.bezierCurveTo(92, 155, 225, 290, 236, 165);
    fg.bezierCurveTo(246, 86, 338, 128, 304, 218);
    fg.stroke();
    fg.strokeStyle = '#E8FAFF';
    fg.lineWidth = 6;
    fg.stroke();
    // Pearl crest & bioluminescent droplets
    fg.fillStyle = '#0D2640';
    fg.beginPath(); fg.ellipse(234, 154, 28, 16, -0.35, 0, Math.PI * 2); fg.fill();
    fg.fillStyle = '#E5FAFF';
    fg.beginPath(); fg.arc(244, 149, 4.5, 0, Math.PI * 2); fg.fill();
    for (let b = 0; b < 18; b++) {
      const bx = 60 + ((b * 73) % 300);
      const by = 80 + ((b * 47) % 230);
      fg.fillStyle = 'rgba(180, 242, 255, 0.72)';
      fg.beginPath(); fg.arc(bx, by, 1.8 + (b % 3), 0, Math.PI * 2); fg.fill();
    }
  } else if (school === 'Dusk') {
    // BG: Violet-obsidian nocturnal sky + starfield + eclipse
    const g = bg.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0B0714');
    g.addColorStop(0.55, '#251442');
    g.addColorStop(1, '#120A22');
    bg.fillStyle = g;
    bg.fillRect(0, 0, W, H);
    // Stars
    for (let i = 0; i < 42; i++) {
      bg.fillStyle = i % 3 === 0 ? 'rgba(232, 210, 255, 0.85)' : 'rgba(176, 139, 255, 0.45)';
      bg.beginPath();
      bg.arc((i * 97) % W, (i * 53) % 270, (i % 2) + 0.9, 0, Math.PI * 2);
      bg.fill();
    }
    // Corona ring
    const eg = bg.createRadialGradient(W * 0.5, 150, 44, W * 0.5, 150, 118);
    eg.addColorStop(0, '#C7A6FF');
    eg.addColorStop(0.35, 'rgba(176, 139, 255, 0.42)');
    eg.addColorStop(1, 'rgba(176, 139, 255, 0)');
    bg.fillStyle = eg;
    bg.beginPath(); bg.arc(W * 0.5, 150, 118, 0, Math.PI * 2); bg.fill();
    bg.fillStyle = '#090612';
    bg.beginPath(); bg.arc(W * 0.5, 150, 46, 0, Math.PI * 2); bg.fill();
    // Diamond ring bead (Manaburn Eclipse nod)
    bg.fillStyle = '#FFF7F0';
    bg.beginPath(); bg.arc(W * 0.5 + 34, 118, 6.5, 0, Math.PI * 2); bg.fill();

    // MID: Ruined gothic obelisks & amethyst crystal shards
    mid.fillStyle = '#150C26';
    const spires = [[38, 170, 34], [108, 210, 28], [286, 195, 32], [352, 160, 36]];
    for (const [x, y, w] of spires) {
      mid.beginPath();
      mid.moveTo(x - w / 2, H); mid.lineTo(x - w / 3, y); mid.lineTo(x, y - 34);
      mid.lineTo(x + w / 3, y); mid.lineTo(x + w / 2, H);
      mid.closePath(); mid.fill();
      mid.strokeStyle = 'rgba(186, 150, 255, 0.35)';
      mid.lineWidth = 1.2; mid.stroke();
    }

    // FG: Hooded Dusk Sovereign & floating amethyst lantern
    fg.fillStyle = '#10081E';
    fg.beginPath();
    fg.moveTo(W * 0.5, 162);
    fg.quadraticCurveTo(W * 0.5 + 64, 218, W * 0.5 + 78, 340);
    fg.lineTo(W * 0.5 - 78, 340);
    fg.quadraticCurveTo(W * 0.5 - 64, 218, W * 0.5, 162);
    fg.closePath();
    fg.fill();
    fg.strokeStyle = '#B992FF';
    fg.lineWidth = 2;
    fg.stroke();
    // Amethyst spectral crown & lantern orb
    const lg = fg.createRadialGradient(W * 0.5, 224, 4, W * 0.5, 224, 52);
    lg.addColorStop(0, '#F5EBFF');
    lg.addColorStop(0.4, '#B08BFF');
    lg.addColorStop(1, 'rgba(176, 139, 255, 0)');
    fg.fillStyle = lg;
    fg.beginPath(); fg.arc(W * 0.5, 224, 52, 0, Math.PI * 2); fg.fill();
    fg.fillStyle = '#F7EEFF';
    fg.beginPath();
    fg.moveTo(W * 0.5, 202); fg.lineTo(W * 0.5 + 14, 224); fg.lineTo(W * 0.5, 246); fg.lineTo(W * 0.5 - 14, 224);
    fg.closePath(); fg.fill();
  } else if (school === 'Ember') {
    // BG: Volcanic caldera sky & molten horizon
    const g = bg.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#180908');
    g.addColorStop(0.42, '#5E1912');
    g.addColorStop(0.78, '#D94B26');
    g.addColorStop(1, '#FFAE42');
    bg.fillStyle = g;
    bg.fillRect(0, 0, W, H);
    // Smoke plumes
    for (let i = 0; i < 6; i++) {
      bg.fillStyle = 'rgba(26, 10, 10, 0.34)';
      bg.beginPath(); bg.arc(60 + i * 68, 120 + (i % 2) * 32, 62, 0, Math.PI * 2); bg.fill();
    }

    // MID: Jagged basalt caldera peaks & lava rivers
    mid.fillStyle = '#1E0D0D';
    mid.beginPath();
    mid.moveTo(0, H); mid.lineTo(0, 235); mid.lineTo(92, 162); mid.lineTo(175, 240);
    mid.lineTo(255, 148); mid.lineTo(340, 212); mid.lineTo(W, 175); mid.lineTo(W, H);
    mid.closePath(); mid.fill();
    mid.strokeStyle = '#FF7E42';
    mid.lineWidth = 2.5;
    mid.beginPath(); mid.moveTo(92, 162); mid.lineTo(135, 305); mid.moveTo(255, 148); mid.lineTo(232, 315); mid.stroke();

    // FG: Rising Cinder Phoenix with incandescent wings
    const pg = fg.createRadialGradient(W * 0.5, 176, 8, W * 0.5, 176, 106);
    pg.addColorStop(0, '#FFF6CC');
    pg.addColorStop(0.45, 'rgba(255, 120, 48, 0.65)');
    pg.addColorStop(1, 'rgba(232, 91, 58, 0)');
    fg.fillStyle = pg;
    fg.beginPath(); fg.arc(W * 0.5, 176, 106, 0, Math.PI * 2); fg.fill();

    for (const dir of [-1, 1]) {
      fg.save();
      fg.translate(W * 0.5, 196);
      fg.scale(dir, 1);
      fg.fillStyle = '#FF6432';
      fg.beginPath();
      fg.moveTo(0, 0);
      fg.bezierCurveTo(64, -108, 148, -94, 162, -26);
      fg.bezierCurveTo(116, -24, 92, 12, 12, 26);
      fg.closePath(); fg.fill();
      fg.fillStyle = '#FFD166';
      fg.beginPath();
      fg.moveTo(0, 4);
      fg.bezierCurveTo(50, -68, 114, -62, 122, -22);
      fg.bezierCurveTo(84, -18, 62, 6, 8, 18);
      fg.closePath(); fg.fill();
      fg.restore();
    }
    // Phoenix body & tail sparks
    fg.fillStyle = '#FFF4CE';
    fg.beginPath();
    fg.moveTo(W * 0.5, 112); fg.lineTo(W * 0.5 + 16, 188); fg.lineTo(W * 0.5, 290); fg.lineTo(W * 0.5 - 16, 188);
    fg.closePath(); fg.fill();
    for (let s = 0; s < 22; s++) {
      fg.fillStyle = s % 2 === 0 ? '#FFE899' : '#FF723A';
      fg.beginPath();
      fg.arc(65 + ((s * 61) % 290), 65 + ((s * 43) % 230), 1.8 + (s % 3), 0, Math.PI * 2);
      fg.fill();
    }
  } else {
    // Bloom — BG: Sun-dappled enchanted emerald forest
    const g = bg.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#091A14');
    g.addColorStop(0.45, '#154734');
    g.addColorStop(0.85, '#3A8F5E');
    g.addColorStop(1, '#102C1E');
    bg.fillStyle = g;
    bg.fillRect(0, 0, W, H);
    // Dappled canopy sunbeam
    const sg = bg.createRadialGradient(W * 0.5, 112, 12, W * 0.5, 155, 160);
    sg.addColorStop(0, 'rgba(222, 255, 168, 0.52)');
    sg.addColorStop(0.55, 'rgba(78, 201, 135, 0.16)');
    sg.addColorStop(1, 'rgba(78, 201, 135, 0)');
    bg.fillStyle = sg;
    bg.beginPath(); bg.arc(W * 0.5, 155, 160, 0, Math.PI * 2); bg.fill();

    // MID: Ancient rootwild trunks & bioluminescent canopy vines
    mid.fillStyle = '#0D261B';
    mid.fillRect(28, 0, 44, H);
    mid.fillRect(W - 76, 0, 48, H);
    mid.strokeStyle = 'rgba(136, 228, 158, 0.45)';
    mid.lineWidth = 3;
    for (let v = 0; v < 4; v++) {
      mid.beginPath();
      mid.moveTo(48 + v * 98, 0);
      mid.quadraticCurveTo(90 + v * 72, 150, 56 + v * 95, 295);
      mid.stroke();
    }

    // FG: Crowned Heartwood Stag silhouette & glowing emerald antlers
    fg.fillStyle = '#0A1E15';
    fg.beginPath();
    fg.moveTo(W * 0.5 - 46, 330);
    fg.quadraticCurveTo(W * 0.5 - 32, 232, W * 0.5 - 16, 186);
    fg.lineTo(W * 0.5 + 18, 186);
    fg.quadraticCurveTo(W * 0.5 + 34, 232, W * 0.5 + 48, 330);
    fg.closePath(); fg.fill();
    // Stag head
    fg.beginPath(); fg.ellipse(W * 0.5, 178, 22, 28, 0, 0, Math.PI * 2); fg.fill();
    // Luminous branching antlers
    fg.strokeStyle = '#9BF5B4';
    fg.lineWidth = 5;
    fg.lineCap = 'round';
    for (const dir of [-1, 1]) {
      fg.save();
      fg.translate(W * 0.5, 158);
      fg.scale(dir, 1);
      fg.beginPath();
      fg.moveTo(10, 0); fg.quadraticCurveTo(48, -56, 98, -76);
      fg.moveTo(46, -34); fg.lineTo(42, -84);
      fg.moveTo(74, -56); fg.lineTo(86, -104);
      fg.moveTo(64, -46); fg.lineTo(116, -42);
      fg.stroke();
      fg.restore();
    }
    // Glowing forest crown orb & pollen motes
    const og = fg.createRadialGradient(W * 0.5, 114, 4, W * 0.5, 114, 38);
    og.addColorStop(0, '#F5FFE0');
    og.addColorStop(0.5, 'rgba(136, 238, 160, 0.55)');
    og.addColorStop(1, 'rgba(78, 201, 135, 0)');
    fg.fillStyle = og;
    fg.beginPath(); fg.arc(W * 0.5, 114, 38, 0, Math.PI * 2); fg.fill();
    for (let m = 0; m < 24; m++) {
      fg.fillStyle = m % 2 === 0 ? '#E8FFB8' : '#6CE5A0';
      fg.beginPath();
      fg.arc(54 + ((m * 67) % 312), 54 + ((m * 53) % 250), 1.8 + (m % 3), 0, Math.PI * 2);
      fg.fill();
    }
  }
}

// ── 60FPS SPELL-CAST VFX PARTICLE ENGINE ─────────────────────────────────────
const vfxCanvas = document.getElementById('vfx-canvas');
const vfxCtx = vfxCanvas.getContext('2d');
let particles = [];
let rings = [];

function resizeVfx() {
  const rect = vfxCanvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  vfxCanvas.width = Math.max(1, Math.round(rect.width * dpr));
  vfxCanvas.height = Math.max(1, Math.round(rect.height * dpr));
  vfxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function triggerSpellVfx(school) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  resizeVfx();
  const rect = vfxCanvas.getBoundingClientRect();
  const cx = rect.width * 0.5;
  const cy = rect.height * 0.45;
  const palettes = {
    Dawn: ['#FFFDF0', '#F7D278', '#E5B85C', '#FF9F5A'],
    Tide: ['#F0FCFF', '#8CD7FF', '#5B9BFF', '#38D9C0'],
    Dusk: ['#F6ECFF', '#C9A8FF', '#B08BFF', '#E068B8'],
    Ember: ['#FFF5CC', '#FFB84D', '#E85B3A', '#FF4D2E'],
    Bloom: ['#F2FFCC', '#9CF5B0', '#4EC987', '#D6F56B'],
  };
  const cols = palettes[school] || palettes.Dawn;

  rings.push({ x: cx, y: cy, r: 16, maxR: Math.max(rect.width, rect.height) * 0.62, color: cols[1], alpha: 0.95, school });
  if (school === 'Tide' || school === 'Dawn') {
    rings.push({ x: cx, y: cy, r: 4, maxR: Math.max(rect.width, rect.height) * 0.48, color: cols[0], alpha: 0.85, school });
  }

  const count = 64;
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
    const speed = school === 'Ember' ? 2.4 + Math.random() * 5.2
      : school === 'Dusk' ? 1.8 + Math.random() * 3.4
      : 1.6 + Math.random() * 4.2;
    particles.push({
      x: cx + (Math.random() - 0.5) * 28,
      y: cy + (Math.random() - 0.5) * 28,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (school === 'Bloom' ? 1.4 : school === 'Ember' ? 1.8 : 0),
      size: 2.2 + Math.random() * 4.2,
      life: 1,
      decay: 0.014 + Math.random() * 0.014,
      color: cols[i % cols.length],
      school,
      swirl: school === 'Dusk' ? (i % 2 === 0 ? 0.06 : -0.06) : 0,
    });
  }
}

function stepVfx() {
  if (!particles.length && !rings.length) return;
  const rect = vfxCanvas.getBoundingClientRect();
  vfxCtx.clearRect(0, 0, rect.width, rect.height);

  for (let i = rings.length - 1; i >= 0; i--) {
    const rg = rings[i];
    rg.r += (rg.maxR - rg.r) * 0.095 + 2.2;
    rg.alpha *= 0.93;
    vfxCtx.save();
    vfxCtx.strokeStyle = rg.color;
    vfxCtx.globalAlpha = Math.max(0, rg.alpha);
    vfxCtx.lineWidth = rg.school === 'Tide' ? 2.4 : 3.2;
    vfxCtx.beginPath();
    vfxCtx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
    vfxCtx.stroke();
    vfxCtx.restore();
    if (rg.alpha < 0.02 || rg.r >= rg.maxR) rings.splice(i, 1);
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    if (p.school === 'Ember') p.vy += 0.11;
    if (p.school === 'Bloom') { p.vy -= 0.04; p.vx *= 0.985; }
    if (p.school === 'Dusk') {
      const nvx = p.vx * Math.cos(p.swirl) - p.vy * Math.sin(p.swirl);
      const nvy = p.vx * Math.sin(p.swirl) + p.vy * Math.cos(p.swirl);
      p.vx = nvx * 0.985; p.vy = nvy * 0.985;
    } else {
      p.vx *= 0.975; p.vy *= 0.975;
    }
    p.x += p.vx;
    p.y += p.vy;
    p.life -= p.decay;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    vfxCtx.save();
    vfxCtx.globalAlpha = p.life;
    vfxCtx.fillStyle = p.color;
    vfxCtx.beginPath();
    vfxCtx.arc(p.x, p.y, p.size * (0.45 + 0.55 * p.life), 0, Math.PI * 2);
    vfxCtx.fill();
    vfxCtx.restore();
  }
}

// ── 60FPS 3D TILT-PARALLAX + SIMULATED GYRO CONTROLLER ───────────────────────
const state = {
  school: 'Dawn',
  finish: 'mythic',
  gyro: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  xray: false,
  pointerActive: false,
  dragging: false,
  targetRx: 0,
  targetRy: 0,
  curRx: 0,
  curRy: 0,
  compareMode: 'both',
  schoolMetric: 'deck',
  outlierSchool: 'ALL',
  mechFilter: 'headline',
  mechSearch: '',
};

const foilStage = document.getElementById('foil-stage');
const cardHitbox = document.getElementById('card-hitbox');
const foilCard = document.getElementById('foil-card');
const layerBg = document.getElementById('layer-bg');
const layerMid = document.getElementById('layer-mid');
const layerFg = document.getElementById('layer-fg');
const foilSheen = document.getElementById('foil-sheen');
const foilGlare = document.getElementById('foil-glare');
const hudTilt = document.getElementById('hud-tilt');
const hudDepth = document.getElementById('hud-depth');

function setTiltFromClient(clientX, clientY) {
  const rect = cardHitbox.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const nx = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
  const ny = Math.max(-1, Math.min(1, ((clientY - rect.top) / rect.height) * 2 - 1));
  const maxDeg = state.finish === 'matte' ? 3.5 : 13.5;
  state.targetRy = nx * maxDeg;
  state.targetRx = -ny * maxDeg;
}

cardHitbox.addEventListener('pointerenter', (e) => {
  if (e.pointerType === 'mouse') { state.pointerActive = true; setTiltFromClient(e.clientX, e.clientY); }
});
cardHitbox.addEventListener('pointermove', (e) => {
  if (state.pointerActive || state.dragging) setTiltFromClient(e.clientX, e.clientY);
});
cardHitbox.addEventListener('pointerleave', () => {
  state.pointerActive = false;
  if (!state.dragging) { state.targetRx = 0; state.targetRy = 0; }
});
cardHitbox.addEventListener('pointerdown', (e) => {
  state.dragging = true;
  cardHitbox.setPointerCapture?.(e.pointerId);
  setTiltFromClient(e.clientX, e.clientY);
});
cardHitbox.addEventListener('pointerup', () => {
  state.dragging = false;
  if (!state.pointerActive) { state.targetRx = 0; state.targetRy = 0; }
});
cardHitbox.addEventListener('dblclick', () => triggerSpellVfx(state.school));

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function animate(now) {
  stepVfx();
  if (!reducedMotion()) {
    let tx = state.targetRx;
    let ty = state.targetRy;
    if (state.gyro && !state.pointerActive && !state.dragging && state.finish !== 'matte') {
      const t = now * 0.0012;
      tx = Math.sin(t * 0.9) * 7.8;
      ty = Math.cos(t * 1.15) * 9.8;
    }
    const k = 0.14;
    state.curRx += (tx - state.curRx) * k;
    state.curRy += (ty - state.curRy) * k;

    const nx = state.curRy / 13.5;
    const ny = -state.curRx / 13.5;

    if (state.finish === 'matte') {
      foilCard.style.transform = 'rotateX(' + (state.curRx * 0.25).toFixed(2) + 'deg) rotateY(' + (state.curRy * 0.25).toFixed(2) + 'deg)';
      layerBg.style.transform = 'none';
      layerMid.style.transform = 'none';
      layerFg.style.transform = 'none';
    } else {
      foilCard.style.transform = 'rotateX(' + state.curRx.toFixed(2) + 'deg) rotateY(' + state.curRy.toFixed(2) + 'deg)';
      const bgX = (-nx * 10).toFixed(1), bgY = (-ny * 10).toFixed(1);
      const midX = (nx * 4).toFixed(1), midY = (ny * 4).toFixed(1);
      const fgX = (nx * 14).toFixed(1), fgY = (ny * 14).toFixed(1);
      layerBg.style.transform = 'translate3d(' + bgX + 'px,' + bgY + 'px,0)';
      layerMid.style.transform = 'translate3d(' + midX + 'px,' + midY + 'px,0)';
      layerFg.style.transform = 'translate3d(' + fgX + 'px,' + fgY + 'px,0)';

      const sx = (-nx * 24).toFixed(1), sy = (-ny * 22).toFixed(1);
      const mag = Math.min(1, Math.hypot(nx, ny));
      foilSheen.style.transform = 'translate3d(' + sx + '%,' + sy + '%,0)';
      foilSheen.style.opacity = (0.34 + mag * 0.42).toFixed(3);
      foilGlare.style.transform = 'translate3d(' + (nx * 18).toFixed(1) + '%,' + (ny * 18).toFixed(1) + '%,0)';
      foilGlare.style.opacity = (0.14 + mag * 0.34).toFixed(3);

      if (state.xray) {
        hudTilt.textContent = 'Tilt ' + state.curRx.toFixed(1) + '° / ' + state.curRy.toFixed(1) + '°';
        hudDepth.textContent = 'BG ' + bgX + 'px · MID ' + midX + 'px · FG ' + fgX + 'px';
      }
    }
  }
  requestAnimationFrame(animate);
}

// ── SELECT SCHOOL CARD & RENDER EDITORIAL FOLIO ──────────────────────────────
function selectSchool(school, fireVfx = false) {
  state.school = school;
  const c = CARDS[school];
  const hex = SCHOOL_HEX[school];
  foilStage.style.setProperty('--active-school', hex);
  foilCard.style.setProperty('--card-school', hex);

  document.getElementById('card-cost').innerHTML = c.cost.map((p) => pipSvg(p, 17)).join('');
  document.getElementById('card-pt').textContent = c.pt;
  document.getElementById('card-title').textContent = c.title;
  document.getElementById('card-type').textContent = c.type;
  document.getElementById('card-rules').innerHTML = c.rules;
  document.getElementById('card-flavor').textContent = c.flavor;

  document.getElementById('folio-name').textContent = c.title;
  document.getElementById('folio-badge').textContent = c.badge;
  document.getElementById('folio-lead').textContent = c.lead;
  document.getElementById('folio-specs').innerHTML = c.specs.map(([k, v, cls]) =>
    '<div class="spec-box"><span class="spec-k">' + k + '</span><span class="spec-v ' + cls + '">' + v + '</span></div>'
  ).join('');

  setFinish(c.finish);
  drawSchoolLayers(school);
  renderSchoolRail();
  if (fireVfx) triggerSpellVfx(school);
}

function setFinish(finish) {
  state.finish = finish;
  foilCard.setAttribute('data-finish', finish);
  const labels = { mythic: 'Mythic Foil', legendary: 'Legendary Foil', rare: 'Rare Foil', matte: 'Matte Common' };
  document.getElementById('card-rarity-badge').textContent = labels[finish] || finish;
  document.querySelectorAll('#finish-pills .mini-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.finish === finish);
  });
}

function renderSchoolRail() {
  const rail = document.getElementById('school-rail');
  rail.innerHTML = DATA.schools.map((s) => {
    const active = s.name === state.school;
    const delta = s.pDeck - s.bDeck;
    const sign = delta >= 0 ? '+' : '';
    return '<button class="school-chip' + (active ? ' active' : '') + '" style="--chip-color:' + SCHOOL_HEX[s.name] + '" data-school="' + s.name + '" role="tab" aria-selected="' + active + '">' +
      pipSvg(SCHOOL_CODE[s.name], 18) +
      '<span>' + s.name + '</span>' +
      '<span class="school-chip-delta">' + (s.pDeck * 100).toFixed(1) + '% (' + sign + (delta * 100).toFixed(1) + ')</span>' +
      '</button>';
  }).join('');
  rail.querySelectorAll('.school-chip').forEach((btn) => {
    btn.addEventListener('click', () => selectSchool(btn.dataset.school, true));
  });
}

// ── BEFORE VS AFTER BALANCE PATCH LAB CHARTS & TABLES ────────────────────────
const pct = (v, d = 2) => (v * 100).toFixed(d) + '%';
const spct = (v, d = 2) => (v >= 0 ? '+' : '') + (v * 100).toFixed(d) + '%';

function renderKpis() {
  const g = DATA.global;
  const items = [
    {
      lbl: 'School Win-Rate Spread',
      before: pct(g.bSpreadDeck),
      after: pct(g.pSpreadDeck),
      note: 'All 5 schools inside 49.5%–51.4% (card spread 1.46%)',
    },
    {
      lbl: 'Slow-Timing Sig Delta',
      before: spct(g.bSlowSig),
      after: spct(g.pSlowSig),
      note: 'second / answer / spell flipped positive (±' + pct(g.pSlowSigCi) + ')',
    },
    {
      lbl: 'Spark Trigger-Lethals',
      before: pct(g.bSparkTl),
      after: pct(g.pSparkTl),
      note: '0 of 3,072 spark duels ended before blockers mattered',
    },
    {
      lbl: 'Skill Separation',
      before: pct(g.bSkill),
      after: pct(g.pSkill),
      note: 'Strong vs Novice (+' + ((g.pSkill - g.bSkill) * 100).toFixed(2) + ' pts) · CB≥6 ' + pct(g.pCb6, 1),
    },
  ];
  document.getElementById('kpi-grid').innerHTML = items.map((k) =>
    '<div class="kpi-cell">' +
      '<span class="kpi-lbl">' + k.lbl + '</span>' +
      '<div class="kpi-nums"><span class="kpi-before">' + k.before + '</span><span class="kpi-after">' + k.after + '</span></div>' +
      '<span class="kpi-note">' + k.note + '</span>' +
    '</div>'
  ).join('');
}

function renderSchoolChart() {
  const svg = document.getElementById('school-chart');
  const useDeck = state.schoolMetric === 'deck';
  const mode = state.compareMode;
  const minX = 0.455, maxX = 0.545;
  const padL = 74, padR = 64, padT = 20, padB = 34;
  const W = 560, H = 250;
  const plotW = W - padL - padR;
  const xOf = (v) => padL + ((Math.max(minX, Math.min(maxX, v)) - minX) / (maxX - minX)) * plotW;

  let out = '';
  // Vertical gridlines
  for (const tick of [0.46, 0.48, 0.50, 0.52, 0.54]) {
    const x = xOf(tick).toFixed(1);
    const isMid = tick === 0.50;
    out += '<line x1="' + x + '" y1="' + padT + '" x2="' + x + '" y2="' + (H - padB) + '" stroke="' +
      (isMid ? 'var(--mb-line-strong)' : 'var(--mb-line)') + '" stroke-dasharray="' + (isMid ? '4 3' : '') + '" stroke-width="' + (isMid ? '1.5' : '1') + '"/>';
    out += '<text x="' + x + '" y="' + (H - 12) + '" text-anchor="middle" fill="var(--mb-muted)" font-family="var(--font-mono)" font-size="11">' + Math.round(tick * 100) + '%</text>';
  }
  out += '<text x="' + xOf(0.50).toFixed(1) + '" y="12" text-anchor="middle" fill="var(--mb-muted)" font-family="var(--font-mono)" font-size="10">50% PARITY</text>';

  const rowH = (H - padT - padB) / DATA.schools.length;
  DATA.schools.forEach((s, i) => {
    const y = padT + rowH * (i + 0.5);
    const bVal = useDeck ? s.bDeck : s.bCard;
    const pVal = useDeck ? s.pDeck : s.pCard;
    const bCi = useDeck ? s.bDeckCi : 0.005;
    const pCi = useDeck ? s.pDeckCi : 0.005;
    const bx = xOf(bVal), px = xOf(pVal);
    const col = SCHOOL_HEX[s.name];

    out += '<text x="' + (padL - 12) + '" y="' + (y + 4) + '" text-anchor="end" fill="var(--mb-ink)" font-size="13" font-weight="500">' + s.name + '</text>';

    if (mode === 'both') {
      out += '<line x1="' + bx.toFixed(1) + '" y1="' + y + '" x2="' + px.toFixed(1) + '" y2="' + y + '" stroke="' + col + '" stroke-width="2.5" opacity="0.65"/>';
    }
    if (mode === 'both' || mode === 'before') {
      if (useDeck) {
        out += '<line x1="' + xOf(bVal - bCi).toFixed(1) + '" y1="' + (y - 5) + '" x2="' + xOf(bVal + bCi).toFixed(1) + '" y2="' + (y - 5) + '" stroke="var(--mb-muted)" stroke-width="1.2" opacity="0.55"/>';
      }
      out += '<circle cx="' + bx.toFixed(1) + '" cy="' + y + '" r="6" fill="var(--mb-surface)" stroke="' + col + '" stroke-width="2.2"/>';
    }
    if (mode === 'both' || mode === 'after') {
      if (useDeck) {
        out += '<line x1="' + xOf(pVal - pCi).toFixed(1) + '" y1="' + (y + 5) + '" x2="' + xOf(pVal + pCi).toFixed(1) + '" y2="' + (y + 5) + '" stroke="' + col + '" stroke-width="1.5" opacity="0.8"/>';
      }
      out += '<circle cx="' + px.toFixed(1) + '" cy="' + y + '" r="6.8" fill="' + col + '" stroke="var(--mb-canvas)" stroke-width="1.5"/>';
    }

    const labelVal = mode === 'before' ? pct(bVal, 1) : mode === 'after' ? pct(pVal, 1) : spct(pVal - bVal, 1);
    const labelCol = mode === 'both'
      ? (Math.abs(pVal - 0.5) < Math.abs(bVal - 0.5) ? 'var(--mb-good)' : 'var(--mb-muted)')
      : 'var(--mb-ink)';
    out += '<text x="' + (W - 6) + '" y="' + (y + 4) + '" text-anchor="end" fill="' + labelCol + '" font-family="var(--font-mono)" font-size="11.5" font-weight="600">' + labelVal + '</text>';
  });

  svg.innerHTML = out;
  document.getElementById('school-chart-desc').textContent = useDeck
    ? 'Hollow circle = Live Edition 2 (±95% pod CI); solid circle = Candidate Patch v1. Non-mirror deck spread narrows from 4.14% to 1.96%.'
    : 'Wave-1 per-card inclusion metric across 429k+ card-games. Per-card spread narrows from 3.08% to 1.46%; Dawn draft volume rises +16.5%.';
}

function renderTimingChart() {
  const svg = document.getElementById('timing-chart');
  const mode = state.compareMode;
  const minX = -0.028, maxX = 0.032;
  const padL = 78, padR = 66, padT = 18, padB = 34;
  const W = 560, H = 250;
  const plotW = W - padL - padR;
  const xOf = (v) => padL + ((Math.max(minX, Math.min(maxX, v)) - minX) / (maxX - minX)) * plotW;
  const x0 = xOf(0);

  let out = '';
  for (const tick of [-0.02, -0.01, 0, 0.01, 0.02, 0.03]) {
    const x = xOf(tick).toFixed(1);
    out += '<line x1="' + x + '" y1="' + padT + '" x2="' + x + '" y2="' + (H - padB) + '" stroke="' +
      (tick === 0 ? 'var(--mb-line-strong)' : 'var(--mb-line)') + '" stroke-width="' + (tick === 0 ? '1.5' : '1') + '"/>';
    out += '<text x="' + x + '" y="' + (H - 12) + '" text-anchor="middle" fill="var(--mb-muted)" font-family="var(--font-mono)" font-size="10.5">' + (tick > 0 ? '+' : '') + (tick * 100).toFixed(0) + '%</text>';
  }

  const rowH = (H - padT - padB) / DATA.timings.length;
  DATA.timings.forEach((t, i) => {
    const y = padT + rowH * (i + 0.5);
    if (t.slow) {
      out += '<rect x="0" y="' + (padT + rowH * i + 1) + '" width="' + W + '" height="' + (rowH - 2) + '" fill="var(--mb-warn-soft)" opacity="0.48" rx="2"/>';
    }
    out += '<text x="' + (padL - 10) + '" y="' + (y + 4) + '" text-anchor="end" fill="' + (t.slow ? 'var(--mb-ink)' : 'var(--mb-muted)') + '" font-family="var(--font-mono)" font-size="11.5" font-weight="' + (t.slow ? '600' : '400') + '">' + t.name + '</text>';

    const drawBar = (val, yOff, h, fill, opacity) => {
      const x = xOf(val);
      const rx = Math.min(x0, x);
      const rw = Math.max(1.5, Math.abs(x - x0));
      out += '<rect x="' + rx.toFixed(1) + '" y="' + (y + yOff).toFixed(1) + '" width="' + rw.toFixed(1) + '" height="' + h + '" fill="' + fill + '" opacity="' + opacity + '" rx="2"/>';
    };

    if (mode === 'both' || mode === 'before') {
      drawBar(t.bSig, mode === 'both' ? -7 : -5, mode === 'both' ? 6 : 10, t.bSig < 0 ? 'var(--mb-bad)' : 'var(--mb-muted)', 0.72);
    }
    if (mode === 'both' || mode === 'after') {
      drawBar(t.pSig, mode === 'both' ? 1 : -5, mode === 'both' ? 7 : 10, t.pSig >= 0 ? 'var(--mb-good)' : 'var(--mb-bad)', 0.95);
    }

    const txt = mode === 'before' ? spct(t.bSig, 1) : spct(t.pSig, 1);
    const col = (mode === 'before' ? t.bSig : t.pSig) >= 0 ? 'var(--mb-good)' : 'var(--mb-bad)';
    out += '<text x="' + (W - 6) + '" y="' + (y + 4) + '" text-anchor="end" fill="' + col + '" font-family="var(--font-mono)" font-size="11" font-weight="600">' + txt + '</text>';
  });
  svg.innerHTML = out;
}

function renderOutliers() {
  const tbl = document.getElementById('outlier-table');
  let rows = DATA.cards.slice();
  if (state.outlierSchool === 'ALL') {
    // Highlight the key diagnostic cards: Dawn art=22, top Dawn lifts, top Bloom/Ember trims
    const picks = new Set(['Dawn:22', 'Dawn:19', 'Dawn:6', 'Dawn:8', 'Dawn:15', 'Dawn:2', 'Bloom:13', 'Bloom:14', 'Bloom:0', 'Ember:13']);
    rows = rows.filter((r) => picks.has(r.school + ':' + r.art));
    rows.sort((a, b) => ((b.pwr ?? 0) - (b.bwr ?? 0.45)) - ((a.pwr ?? 0) - (a.bwr ?? 0.45)));
  } else {
    rows = rows.filter((r) => r.school === state.outlierSchool);
    rows.sort((a, b) => (b.pwr ?? 0) - (a.pwr ?? 0));
    rows = rows.slice(0, 10);
  }
  tbl.innerHTML = '<thead><tr><th>Card Slot</th><th class="num">Before</th><th class="num">After</th><th class="num">Delta</th><th class="num">Games (After)</th></tr></thead><tbody>' +
    rows.map((r) => {
      const bTxt = r.bwr === null ? 'n=0' : pct(r.bwr, 1);
      const pTxt = r.pwr === null ? 'n=0' : pct(r.pwr, 1);
      const delta = r.bwr !== null && r.pwr !== null ? r.pwr - r.bwr : null;
      const dTxt = delta === null ? 'NEW' : spct(delta, 1);
      const dCls = delta === null ? 'pos' : delta >= 0 ? 'pos' : 'neg';
      return '<tr>' +
        '<td><span class="school-dot" style="background:' + SCHOOL_HEX[r.school] + '"></span><strong>' + r.school + ' art=' + r.art + '</strong> <span class="muted-num">' + r.role + '</span></td>' +
        '<td class="num muted-num">' + bTxt + '</td>' +
        '<td class="num"><strong>' + pTxt + '</strong></td>' +
        '<td class="num ' + dCls + '">' + dTxt + '</td>' +
        '<td class="num muted-num">' + r.pg.toLocaleString() + '</td>' +
      '</tr>';
    }).join('') + '</tbody>';
}

function renderMechanics() {
  const tbl = document.getElementById('mech-table');
  const q = state.mechSearch.trim().toLowerCase();
  let rows = DATA.mechanics.filter((m) => {
    if (q && !m.label.toLowerCase().includes(q)) return false;
    if (state.mechFilter === 'headline') return m.headline;
    if (state.mechFilter === 'pareto') return m.pareto;
    if (state.mechFilter === 'spark') return m.reward === 'spark';
    if (state.mechFilter === 'slow') return m.slow;
    return true;
  });

  tbl.innerHTML = '<thead><tr><th>Mechanic</th><th class="num">1st Seat</th><th class="num">Skill</th><th class="num">CB ≥ 6</th><th class="num">Trig Kill</th></tr></thead><tbody>' +
    rows.map((m) => {
      const tag = m.pareto ? '<span class="tag-chip tag-pareto">Pareto</span>'
        : m.reward === 'spark' ? '<span class="tag-chip tag-spark">Spark</span>'
        : m.slow ? '<span class="tag-chip tag-slow">Slow</span>' : '';
      const mode = state.compareMode;
      const fmtCell = (b, p, goodUp = true) => {
        if (mode === 'before') return pct(b, 1);
        if (mode === 'after') return '<strong>' + pct(p, 1) + '</strong>';
        const diff = p - b;
        const cls = Math.abs(diff) < 0.005 ? '' : (goodUp ? diff > 0 : diff < 0) ? 'pos' : 'muted-num';
        return '<span class="muted-num">' + pct(b, 1) + '</span> → <span class="' + cls + '">' + pct(p, 1) + '</span>';
      };
      return '<tr>' +
        '<td><code>' + m.label + '</code>' + tag + '</td>' +
        '<td class="num">' + fmtCell(m.bFirst, m.pFirst, Math.abs(m.pFirst - 0.5) < Math.abs(m.bFirst - 0.5)) + '</td>' +
        '<td class="num">' + fmtCell(m.bSkill, m.pSkill, true) + '</td>' +
        '<td class="num">' + fmtCell(m.bCb6, m.pCb6, true) + '</td>' +
        '<td class="num">' + fmtCell(m.bTl, m.pTl, false) + '</td>' +
      '</tr>';
    }).join('') + '</tbody>';
}

function renderDiff() {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const lines = DATA.diff.trimEnd().split('\\n').map((ln) => {
    if (ln.startsWith('+++') || ln.startsWith('---') || ln.startsWith('@@')) return '<span class="diff-hdr">' + esc(ln) + '</span>';
    if (ln.startsWith('+')) return '<span class="diff-add">' + esc(ln) + '</span>';
    if (ln.startsWith('-')) return '<span class="diff-del">' + esc(ln) + '</span>';
    return '<span class="diff-ctx">' + esc(ln) + '</span>';
  }).join('');
  document.getElementById('diff-box').innerHTML = lines;
}

// ── WIRING CONTROLS ──────────────────────────────────────────────────────────
document.getElementById('cast-btn').addEventListener('click', () => triggerSpellVfx(state.school));

document.getElementById('gyro-btn').addEventListener('click', (e) => {
  state.gyro = !state.gyro;
  e.currentTarget.classList.toggle('active', state.gyro);
  e.currentTarget.setAttribute('aria-pressed', String(state.gyro));
  if (!state.gyro && !state.pointerActive) { state.targetRx = 0; state.targetRy = 0; }
});

document.getElementById('xray-btn').addEventListener('click', (e) => {
  state.xray = !state.xray;
  e.currentTarget.classList.toggle('active', state.xray);
  e.currentTarget.setAttribute('aria-pressed', String(state.xray));
  foilStage.classList.toggle('xray', state.xray);
});

document.querySelectorAll('#finish-pills .mini-pill').forEach((btn) => {
  btn.addEventListener('click', () => setFinish(btn.dataset.finish));
});

document.querySelectorAll('#compare-mode .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.compareMode = btn.dataset.mode;
    document.querySelectorAll('#compare-mode .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    renderSchoolChart();
    renderTimingChart();
    renderMechanics();
  });
});

document.querySelectorAll('#school-metric-pills .mini-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.schoolMetric = btn.dataset.smetric;
    document.querySelectorAll('#school-metric-pills .mini-pill').forEach((b) => b.classList.toggle('active', b === btn));
    renderSchoolChart();
  });
});

document.querySelectorAll('#outlier-school-pills .mini-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.outlierSchool = btn.dataset.oschool;
    document.querySelectorAll('#outlier-school-pills .mini-pill').forEach((b) => b.classList.toggle('active', b === btn));
    renderOutliers();
  });
});

document.querySelectorAll('#mech-filter-pills .mini-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.mechFilter = btn.dataset.mfilter;
    document.querySelectorAll('#mech-filter-pills .mini-pill').forEach((b) => b.classList.toggle('active', b === btn));
    renderMechanics();
  });
});

document.getElementById('mech-search').addEventListener('input', (e) => {
  state.mechSearch = e.target.value;
  renderMechanics();
});

document.getElementById('copy-diff-btn').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  try {
    await navigator.clipboard.writeText(DATA.diff);
    btn.textContent = 'Copied';
    setTimeout(() => { btn.textContent = 'Copy diff'; }, 1600);
  } catch {
    btn.textContent = 'Select text below';
    setTimeout(() => { btn.textContent = 'Copy diff'; }, 1600);
  }
});

document.querySelectorAll('.seg-nav [data-jump]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.seg-nav [data-jump]').forEach((b) => {
      b.classList.toggle('active', b === btn);
      b.setAttribute('aria-selected', String(b === btn));
    });
    document.getElementById(btn.dataset.jump)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  });
});

document.getElementById('theme-toggle').addEventListener('click', (e) => {
  const root = document.documentElement;
  const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  root.setAttribute('data-theme', next);
  e.currentTarget.textContent = next === 'dark' ? 'Light paper' : 'Dark slate';
});

window.addEventListener('resize', resizeVfx);

// Boot
resizeVfx();
selectSchool('Dawn', false);
renderKpis();
renderSchoolChart();
renderTimingChart();
renderOutliers();
renderMechanics();
renderDiff();
requestAnimationFrame(animate);
</script>
</body>
</html>
`

const outPath = resolve(dir, '../../docs/labs/maelstrom-foil-patch-studio.html')
writeFileSync(outPath, html, 'utf8')
console.log('Built studio HTML:', outPath, 'size:', (Buffer.byteLength(html) / 1024).toFixed(1), 'KB')
