import { legendary } from './edition'
import type { Card } from './world'

export type FoilTier = 'rare' | 'mythic' | 'legendary'

/**
 * Rare, Mythic, and Legendary cards carry embossed tabletop foil.
 * Common and non-legendary Uncommon cards keep a crisp matte print finish.
 */
export function isFoilCard(card: Card, modern = true): boolean {
  return card.rarity === 'rare' || card.rarity === 'mythic' || (modern && legendary(card))
}

export function foilTier(card: Card, modern = true): FoilTier | null {
  if (!isFoilCard(card, modern)) return null
  if (card.rarity === 'mythic') return 'mythic'
  if (modern && legendary(card)) return 'legendary'
  return 'rare'
}

export type FoilTilt = {
  rx: number
  ry: number
  px: number
  py: number
  angle: number
  artX: number
  artY: number
  sheenX: number
  sheenY: number
  glareX: number
  glareY: number
  edge: number
}

const NEUTRAL: FoilTilt = {
  rx: 0,
  ry: 0,
  px: 50,
  py: 50,
  angle: 118,
  artX: 0,
  artY: 0,
  sheenX: 0,
  sheenY: 0,
  glareX: 0,
  glareY: 0,
  edge: 0,
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0.5))

export function computeFoilTilt(
  relX: number,
  relY: number,
  { maxDeg = 7.5, maxParallaxPx = 4.5 }: { maxDeg?: number; maxParallaxPx?: number } = {},
): FoilTilt {
  const cx = clamp01(relX)
  const cy = clamp01(relY)
  const nx = (cx - 0.5) * 2
  const ny = (cy - 0.5) * 2
  return {
    rx: Number((-ny * maxDeg).toFixed(2)),
    ry: Number((nx * maxDeg).toFixed(2)),
    px: Number((cx * 100).toFixed(1)),
    py: Number((cy * 100).toFixed(1)),
    angle: Number((118 + nx * 32 - ny * 18).toFixed(1)),
    artX: Number((-nx * maxParallaxPx).toFixed(2)),
    artY: Number((-ny * maxParallaxPx).toFixed(2)),
    sheenX: Number((-nx * 14).toFixed(2)),
    sheenY: Number((-ny * 12).toFixed(2)),
    glareX: Number((nx * 14).toFixed(2)),
    glareY: Number((ny * 12).toFixed(2)),
    edge: Number(Math.min(1, Math.hypot(nx, ny)).toFixed(3)),
  }
}

export function prefersReducedMotion(): boolean {
  return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

function canHoverFoil(): boolean {
  if (prefersReducedMotion()) return false
  if (!globalThis.matchMedia) return true
  return globalThis.matchMedia('(hover: hover) and (pointer: fine)').matches
}

type FoilLayers = {
  sheen: HTMLElement | null
  glare: HTMLElement | null
  bevel: HTMLElement | null
  art: HTMLElement | null
  liftY: number
  scale: number
  perspective: number
  restSheen: number
  peakSheen: number
  lastSheenOp: string
  lastGlareOp: string
  lastBevelOp: string
}

function readLayers(face: HTMLElement, isPrint: boolean): FoilLayers {
  const tier = face.dataset?.foil
  const restSheen = tier === 'mythic' ? 0.44 : tier === 'legendary' ? 0.4 : 0.36
  const peakSheen = tier === 'mythic' ? 0.96 : tier === 'legendary' ? 0.92 : 0.88
  return {
    sheen: face.querySelector?.<HTMLElement>('.foil-sheen') ?? null,
    glare: face.querySelector?.<HTMLElement>('.foil-glare') ?? null,
    bevel: face.querySelector?.<HTMLElement>('.foil-bevel') ?? null,
    art: face.querySelector?.<HTMLElement>('.art.atlas > span, .art > img') ?? null,
    liftY: isPrint ? 0 : -5,
    scale: isPrint ? 1.018 : 1.024,
    perspective: isPrint ? 980 : 920,
    restSheen,
    peakSheen,
    lastSheenOp: '',
    lastGlareOp: '',
    lastBevelOp: '',
  }
}

/**
 * Apply compositor-only transform and opacity updates directly to the face and its
 * pre-painted foil layers (zero inherited CSS custom-property recalcs on children,
 * zero per-frame gradient or box-shadow repaints).
 */
export function applyFoilStyle(
  el: HTMLElement,
  state: FoilTilt,
  activeStrength: number,
  layers?: FoilLayers,
) {
  const active = activeStrength > 0.015
  if (active) {
    if (el.getAttribute('data-tilting') !== 'true') el.setAttribute('data-tilting', 'true')
  } else if (el.hasAttribute('data-tilting')) {
    el.removeAttribute('data-tilting')
  }

  const l = layers ?? readLayers(el, Boolean(el.classList?.contains('full')))
  const s = 1 + (l.scale - 1) * activeStrength
  const y = l.liftY * activeStrength
  el.style.transform = `perspective(${l.perspective}px) translate3d(0,${y.toFixed(2)}px,0) rotateX(${state.rx.toFixed(2)}deg) rotateY(${state.ry.toFixed(2)}deg) scale3d(${s.toFixed(4)},${s.toFixed(4)},1)`

  if (l.art) {
    const artScale = 1 + 0.06 * activeStrength
    l.art.style.transform = `translate3d(${state.artX.toFixed(2)}px,${state.artY.toFixed(2)}px,0) scale(${artScale.toFixed(4)})`
  }
  if (l.sheen) {
    l.sheen.style.transform = `translate3d(${state.sheenX.toFixed(2)}%,${state.sheenY.toFixed(2)}%,0)`
    const nextOp = (l.restSheen + (l.peakSheen - l.restSheen) * activeStrength).toFixed(2)
    if (nextOp !== l.lastSheenOp) {
      l.sheen.style.opacity = nextOp
      l.lastSheenOp = nextOp
    }
  }
  if (l.glare) {
    l.glare.style.transform = `translate3d(${state.glareX.toFixed(2)}%,${state.glareY.toFixed(2)}%,0)`
    const nextOp = (0.14 + 0.78 * activeStrength).toFixed(2)
    if (nextOp !== l.lastGlareOp) {
      l.glare.style.opacity = nextOp
      l.lastGlareOp = nextOp
    }
  }
  if (l.bevel) {
    const nextOp = (0.55 + 0.45 * activeStrength).toFixed(2)
    if (nextOp !== l.lastBevelOp) {
      l.bevel.style.opacity = nextOp
      l.lastBevelOp = nextOp
    }
  }
}

export function clearFoilStyle(el: HTMLElement | null, layers?: FoilLayers) {
  if (!el) return
  el.removeAttribute('data-tilting')
  el.style.removeProperty('transform')
  const l = layers ?? readLayers(el, Boolean(el.classList?.contains('full')))
  l.art?.style.removeProperty('transform')
  if (l.sheen) {
    l.sheen.style.removeProperty('transform')
    l.sheen.style.removeProperty('opacity')
  }
  if (l.glare) {
    l.glare.style.removeProperty('transform')
    l.glare.style.removeProperty('opacity')
  }
  l.bevel?.style.removeProperty('opacity')
}

type FoilTarget = {
  host: HTMLElement
  face: HTMLElement
  isPrint: boolean
  maxDeg: number
  maxParallaxPx: number
}

function resolveFoilTarget(node: EventTarget | null): FoilTarget | null {
  if (!(node instanceof Element)) return null
  const print = node.closest<HTMLElement>('.reading-print')
  if (print && !print.closest('.card-peek')) {
    const face = print.querySelector<HTMLElement>(':scope > .card-face[data-finish="foil"]')
    if (face) return { host: print, face, isPrint: true, maxDeg: 6.4, maxParallaxPx: 4.5 }
  }
  const btn = node.closest<HTMLButtonElement>('button')
  if (btn && !btn.disabled) {
    const face = btn.querySelector<HTMLElement>(':scope > .card-face[data-finish="foil"]')
    if (face) return { host: btn, face, isPrint: false, maxDeg: 7.5, maxParallaxPx: 3.5 }
  }
  return null
}

type Entry = {
  host: HTMLElement
  face: HTMLElement
  layers: FoilLayers
  cur: FoilTilt
  target: FoilTilt
  opacity: number
  targetOpacity: number
  active: boolean
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k

/**
 * Delegated 60fps pointer tilt-parallax controller for foil cards.
 * Caches stationary outer hit-box rects on hover entry (zero layout thrash per pointermove),
 * drives GPU compositor-only transform/opacity updates directly on pre-painted foil layers,
 * halts requestAnimationFrame when settled, and disables cleanly under reduced motion.
 */
export function installFoilTilt(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {}

  const entries = new Map<HTMLElement, Entry>()
  let activeHost: HTMLElement | null = null
  let cachedRect: DOMRect | null = null
  let raf = 0
  let lastTime = 0

  function clearAll() {
    if (raf) {
      cancelAnimationFrame(raf)
      raf = 0
    }
    lastTime = 0
    activeHost = null
    cachedRect = null
    for (const entry of entries.values()) clearFoilStyle(entry.face, entry.layers)
    entries.clear()
  }

  function deactivate() {
    activeHost = null
    cachedRect = null
    for (const entry of entries.values()) {
      entry.active = false
      entry.target = { ...NEUTRAL }
      entry.targetOpacity = 0
    }
  }

  function step(now: number) {
    raf = 0
    if (prefersReducedMotion()) {
      clearAll()
      return
    }
    const dt = lastTime ? Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000)) : 1 / 60
    lastTime = now
    const k = 1 - Math.exp(-dt * 22)

    for (const [face, entry] of entries) {
      if (!face.isConnected) {
        entries.delete(face)
        continue
      }
      entry.cur.rx = lerp(entry.cur.rx, entry.target.rx, k)
      entry.cur.ry = lerp(entry.cur.ry, entry.target.ry, k)
      entry.cur.px = lerp(entry.cur.px, entry.target.px, k)
      entry.cur.py = lerp(entry.cur.py, entry.target.py, k)
      entry.cur.angle = lerp(entry.cur.angle, entry.target.angle, k)
      entry.cur.artX = lerp(entry.cur.artX, entry.target.artX, k)
      entry.cur.artY = lerp(entry.cur.artY, entry.target.artY, k)
      entry.cur.sheenX = lerp(entry.cur.sheenX, entry.target.sheenX, k)
      entry.cur.sheenY = lerp(entry.cur.sheenY, entry.target.sheenY, k)
      entry.cur.glareX = lerp(entry.cur.glareX, entry.target.glareX, k)
      entry.cur.glareY = lerp(entry.cur.glareY, entry.target.glareY, k)
      entry.cur.edge = lerp(entry.cur.edge, entry.target.edge, k)
      entry.opacity = lerp(entry.opacity, entry.targetOpacity, k)

      const settled =
        !entry.active &&
        entry.opacity < 0.015 &&
        Math.abs(entry.cur.rx) < 0.04 &&
        Math.abs(entry.cur.ry) < 0.04

      if (settled) {
        clearFoilStyle(face, entry.layers)
        entries.delete(face)
        continue
      }

      applyFoilStyle(face, entry.cur, entry.opacity, entry.layers)
    }

    if (entries.size > 0) raf = requestAnimationFrame(step)
    else lastTime = 0
  }

  function schedule() {
    if (!raf) raf = requestAnimationFrame(step)
  }

  function onMove(e: PointerEvent) {
    if (e.pointerType !== 'mouse' || e.buttons !== 0 || !canHoverFoil()) {
      if (entries.size > 0) {
        deactivate()
        schedule()
      }
      return
    }
    const resolved = resolveFoilTarget(e.target)
    if (!resolved) {
      if (activeHost) {
        deactivate()
        schedule()
      }
      return
    }
    const { host, face, isPrint, maxDeg, maxParallaxPx } = resolved
    if (activeHost !== host || !cachedRect) {
      if (activeHost && activeHost !== host) {
        for (const [otherFace, otherEntry] of entries) {
          if (otherFace !== face) {
            otherEntry.active = false
            otherEntry.target = { ...NEUTRAL }
            otherEntry.targetOpacity = 0
          }
        }
      }
      activeHost = host
      cachedRect = host.getBoundingClientRect()
    }
    const rect = cachedRect
    if (rect.width <= 0 || rect.height <= 0) return

    const relX = (e.clientX - rect.left) / rect.width
    const relY = (e.clientY - rect.top) / rect.height
    const target = computeFoilTilt(relX, relY, { maxDeg, maxParallaxPx })

    let entry = entries.get(face)
    if (!entry) {
      entry = {
        host,
        face,
        layers: readLayers(face, isPrint),
        cur: {
          ...NEUTRAL,
          px: target.px,
          py: target.py,
          angle: target.angle,
          sheenX: target.sheenX,
          sheenY: target.sheenY,
          glareX: target.glareX,
          glareY: target.glareY,
        },
        target,
        opacity: 0,
        targetOpacity: 1,
        active: true,
      }
      entries.set(face, entry)
    } else {
      entry.host = host
      entry.target = target
      entry.active = true
      entry.targetOpacity = 1
    }
    schedule()
  }

  function onOut(e: PointerEvent) {
    if (!activeHost) return
    if (e.relatedTarget instanceof Node && activeHost.contains(e.relatedTarget)) return
    deactivate()
    if (entries.size > 0) schedule()
  }

  function onReset() {
    if (entries.size > 0 || cachedRect) clearAll()
  }

  function onResize() {
    cachedRect = null
  }

  const scope = new AbortController()
  const passive = { capture: true, passive: true, signal: scope.signal }
  document.addEventListener('pointermove', onMove, passive)
  document.addEventListener('pointerout', onOut, passive)
  document.addEventListener('pointerdown', onReset, passive)
  window.addEventListener('blur', onReset, { signal: scope.signal })
  window.addEventListener('scroll', onReset, passive)
  window.addEventListener('resize', onResize, passive)

  const reducedQuery = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  const onReducedChange = () => {
    if (reducedQuery?.matches) clearAll()
  }
  reducedQuery?.addEventListener?.('change', onReducedChange)

  return () => {
    scope.abort()
    reducedQuery?.removeEventListener?.('change', onReducedChange)
    clearAll()
  }
}
