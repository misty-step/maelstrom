declare module '@misty-step/manaburn/theme.mjs' {
  type Mode = 'light' | 'dark' | 'system'
  export function createTheme(): {
    preference: Mode
    resolved: Exclude<Mode, 'system'>
    set(mode: Mode): void
    subscribe(fn: () => void): () => void
    destroy(): void
  }
}
declare module '@misty-step/manaburn/field.mjs' {
  export function mountField(
    box: HTMLElement,
    canvas: HTMLCanvasElement,
    theme: 'light' | 'dark',
  ): {
    setForm(form: string): void
    setTheme(value: 'light' | 'dark'): void
    tune(settings: { speed: number; dot: number; cell: number }): void
    destroy(): void
  }
}
declare module '@misty-step/manaburn/icons.mjs' {
  export function createIcon(
    name: string,
    options?: { size?: number; label?: string; doc?: Document },
  ): SVGSVGElement
}
declare module '@misty-step/manaburn/select.mjs' {
  export interface SelectHandle {
    trigger: HTMLButtonElement
    list: HTMLDivElement
    sync(): void
    open(): void
    close(): void
    isOpen(): boolean
    destroy(): void
  }
  export function mountSelect(
    select: HTMLSelectElement,
    options?: {
      placement?: string
      onChange?: (value: string | string[], index: number) => void
      placeholder?: string
    },
  ): SelectHandle
}
declare module '@misty-step/manaburn/primitives.css' {}
