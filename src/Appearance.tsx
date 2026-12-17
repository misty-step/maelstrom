import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { createTheme } from '@misty-step/manaburn/theme.mjs'
import { Monitor, Sun, Moon } from 'lucide-react'
import { cutFor, engraving, isProcess, processOf, validSpot, type Process } from './printing'
import type { World } from './world'

const theme = typeof window === 'undefined' ? null : createTheme()
const subscribe = (listener: () => void) => theme?.subscribe(listener) ?? (() => {})
const modes = { system: Monitor, light: Sun, dark: Moon }
export function Appearance() {
  const mode = useSyncExternalStore(
    subscribe,
    () => theme?.preference ?? 'system',
    () => 'system' as const,
  )
  const Icon = modes[mode]
  return (
    <label className="appearance" title={'Appearance · ' + mode}>
      <Icon size={19} aria-hidden="true" />
      <select
        aria-label="Appearance"
        value={mode}
        onChange={(e) => theme?.set(e.target.value as keyof typeof modes)}
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  )
}

// Document scope also covers native dialogs and previews rendered into the body.
export function useEdition(
  world: World | null | undefined,
  making?: { process?: Process; spot?: string },
) {
  const process = world ? processOf(world) : making?.process
  const cut = world ? cutFor(world.id) : 37
  const spot = world?.design?.spot ?? making?.spot
  useLayoutEffect(() => {
    const root = document.documentElement
    if (!isProcess(process)) return
    root.dataset.print = process
    root.style.setProperty('--cut', cut + 'deg')
    root.style.setProperty('--seal', engraving(cut))
    root.style.setProperty('--origin', 12 + (cut % 74) + '%')
    if (validSpot(spot)) {
      root.dataset.spot = ''
      root.style.setProperty('--spot', spot)
    }
    return () => {
      delete root.dataset.print
      delete root.dataset.spot
      root.style.removeProperty('--origin')
      root.style.removeProperty('--cut')
      root.style.removeProperty('--seal')
      root.style.removeProperty('--spot')
    }
  }, [process, cut, spot])
}

export function LivingCover() {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let closed = false
    let detach: (() => void) | undefined
    void import('@misty-step/manaburn/field.mjs')
      .then(({ mountField }) => {
        if (closed || !theme || !box.current || !canvas.current) return
        const field = mountField(box.current, canvas.current, theme.resolved)
        field.setForm('currents')
        field.tune({ speed: 0.36, dot: 0.62, cell: 4 })
        const off = theme.subscribe(() => field.setTheme(theme.resolved))
        detach = () => {
          off()
          field.destroy()
        }
      })
      .catch(() => {
        /* The static print is complete without motion. */
      })
    return () => {
      closed = true
      detach?.()
    }
  }, [])
  return (
    <div className="living-cover" aria-hidden="true">
      <div ref={box} className="currents">
        <canvas ref={canvas} />
      </div>
      <div className="crossing" />
    </div>
  )
}
