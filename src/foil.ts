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
  edge: 0,
}

const FOIL_PROPS = [
  '--foil-rx',
  '--foil-ry',
  '--foil-px',
  '--foil-py',
  '--foil-angle',
  '--foil-art-x',
  '--foil-art-y',
  '--foil-edge',
  '--foil-sx',
  '--foil-sy',
  '--foil-active',
] as const

const clamp01 = (n: number) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0.5))

export function computeFoilTilt(
  relX: number,
  relY: number,
  { maxDeg = 8, maxParallaxPx = 4.5 }: { maxDeg?: number; maxParallaxPx?: number } = {},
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

export function clearFoilStyle(el: HTMLElement | null) {
  if (!el) return
  el.removeAttribute('data-tilting')
  for (const prop of FOIL_PROPS) el.style.removeProperty(prop)
}

export function applyFoilStyle(el: HTMLElement, state: FoilTilt, activeStrength: number) {
  if (activeStrength > 0.015) el.setAttribute('data-tilting', 'true')
  else el.removeAttribute('data-tilting')
  el.style.setProperty('--foil-rx', state.rx.toFixed(2) + 'deg')
  el.style.setProperty('--foil-ry', state.ry.toFixed(2) + 'deg')
  el.style.setProperty('--foil-px', state.px.toFixed(1) + '%')
  el.style.setProperty('--foil-py', state.py.toFixed(1) + '%')
  el.style.setProperty('--foil-angle', state.angle.toFixed(1) + 'deg')
  el.style.setProperty('--foil-art-x', state.artX.toFixed(2) + 'px')
  el.style.setProperty('--foil-art-y', state.artY.toFixed(2) + 'px')
  el.style.setProperty('--foil-edge', state.edge.toFixed(3))
  el.style.setProperty('--foil-sx', (-state.ry * 0.85).toFixed(1) + 'px')
  el.style.setProperty('--foil-sy', (10 + state.rx * 0.7).toFixed(1) + 'px')
  el.style.setProperty('--foil-active', activeStrength.toFixed(3))
}

type FoilTarget = {
  host: HTMLElement
  face: HTMLElement
  maxDeg: number
  maxParallaxPx: number
  mirrorPeek: boolean
}

function resolveFoilTarget(node: EventTarget | null): FoilTarget | null {
  if (!(node instanceof Element)) return null
  const print = node.closest<HTMLElement>('.reading-print')
  if (print && !print.closest('.card-peek')) {
    const face = print.querySelector<HTMLElement>(':scope > .card-face[data-finish="foil"]')
    if (face) return { host: print, face, maxDeg: 6.2, maxParallaxPx: 4.5, mirrorPeek: false }
  }
  const btn = node.closest<HTMLButtonElement>('button')
  if (btn && !btn.disabled) {
    const face = btn.querySelector<HTMLElement>(':scope > .card-face[data-finish="foil"]')
    if (face) return { host: btn, face, maxDeg: 6.5, maxParallaxPx: 3.5, mirrorPeek: true }
  }
  return null
}

type Entry = {
  host: HTMLElement
  face: HTMLElement
  cur: FoilTilt
  target: FoilTilt
  opacity: number
  targetOpacity: number
  active: boolean
  mirrorPeek: boolean
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k

/**
 * Delegated 60fps pointer tilt-parallax controller for foil cards.
 * Uses stationary outer hit containers so 3D transforms never shift or clip hitboxes,
 * halts requestAnimationFrame when settled, and disables cleanly under reduced motion.
 */
export function installFoilTilt(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {}

  const entries = new Map<HTMLElement, Entry>()
  let activeHost: HTMLElement | null = null
  let mirroredPeek: HTMLElement | null = null
  let raf = 0
  let lastTime = 0

  function clearMirroredPeek() {
    if (mirroredPeek) {
      clearFoilStyle(mirroredPeek)
      mirroredPeek = null
    }
  }

  function clearAll() {
    if (raf) {
      cancelAnimationFrame(raf)
      raf = 0
    }
    lastTime = 0
    activeHost = null
    for (const entry of entries.values()) clearFoilStyle(entry.face)
    entries.clear()
    clearMirroredPeek()
  }

  function deactivate(face?: HTMLElement | null) {
    if (face) {
      const entry = entries.get(face)
      if (entry) {
        entry.active = false
        entry.target = { ...NEUTRAL }
        entry.targetOpacity = 0
      }
      return
    }
    activeHost = null
    for (const entry of entries.values()) {
      entry.active = false
      entry.target = { ...NEUTRAL }
      entry.targetOpacity = 0
    }
    clearMirroredPeek()
  }

  function step(now: number) {
    raf = 0
    if (prefersReducedMotion()) {
      clearAll()
      return
    }
    const dt = lastTime ? Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000)) : 1 / 60
    lastTime = now
    const k = 1 - Math.exp(-dt * 20)
    let hasActiveMirror = false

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
      entry.cur.edge = lerp(entry.cur.edge, entry.target.edge, k)
      entry.opacity = lerp(entry.opacity, entry.targetOpacity, k)

      const settled =
        !entry.active &&
        entry.opacity < 0.015 &&
        Math.abs(entry.cur.rx) < 0.04 &&
        Math.abs(entry.cur.ry) < 0.04

      if (settled) {
        clearFoilStyle(face)
        entries.delete(face)
        continue
      }

      applyFoilStyle(face, entry.cur, entry.opacity)

      if (entry.mirrorPeek && entry.active) {
        const peekFace = document.querySelector<HTMLElement>('.card-peek .card-face[data-finish="foil"]')
        if (peekFace) {
          if (mirroredPeek && mirroredPeek !== peekFace) clearFoilStyle(mirroredPeek)
          mirroredPeek = peekFace
          applyFoilStyle(peekFace, entry.cur, entry.opacity)
          hasActiveMirror = true
        }
      }
    }

    if (!hasActiveMirror && mirroredPeek) clearMirroredPeek()

    if (entries.size > 0) raf = requestAnimationFrame(step)
    else lastTime = 0
  }

  function schedule() {
    if (!raf) raf = requestAnimationFrame(step)
  }

  function onMove(e: PointerEvent) {
    if (e.pointerType !== 'mouse' || e.buttons !== 0 || !canHoverFoil()) {
      if (entries.size > 0) deactivate()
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
    const { host, face, maxDeg, maxParallaxPx, mirrorPeek } = resolved
    const rect = host.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return

    const relX = (e.clientX - rect.left) / rect.width
    const relY = (e.clientY - rect.top) / rect.height
    const target = computeFoilTilt(relX, relY, { maxDeg, maxParallaxPx })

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

    let entry = entries.get(face)
    if (!entry) {
      entry = {
        host,
        face,
        cur: { ...NEUTRAL, px: target.px, py: target.py, angle: target.angle },
        target,
        opacity: 0,
        targetOpacity: 1,
        active: true,
        mirrorPeek,
      }
      entries.set(face, entry)
    } else {
      entry.host = host
      entry.target = target
      entry.active = true
      entry.targetOpacity = 1
      entry.mirrorPeek = mirrorPeek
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
    if (entries.size > 0 || mirroredPeek) clearAll()
  }

  const scope = new AbortController()
  const passive = { capture: true, passive: true, signal: scope.signal }
  document.addEventListener('pointermove', onMove, passive)
  document.addEventListener('pointerout', onOut, passive)
  document.addEventListener('pointerdown', onReset, passive)
  window.addEventListener('blur', onReset, { signal: scope.signal })
  window.addEventListener('scroll', onReset, passive)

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
