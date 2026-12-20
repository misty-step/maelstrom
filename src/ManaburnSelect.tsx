import {
  useEffect,
  useLayoutEffect,
  useRef,
  type ComponentPropsWithoutRef,
} from 'react'
import { mountSelect, type SelectHandle } from '@misty-step/manaburn/select.mjs'

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

export interface ManaburnSelectProps
  extends Omit<ComponentPropsWithoutRef<'select'>, 'onChange'> {
  placement?: 'bottom-start' | 'bottom-end' | 'bottom-center' | 'top-start' | 'top-end' | 'top-center'
  triggerClassName?: string
  wrapperClassName?: string
  onValueChange?: (value: string) => void
}

const noop = () => {}

export function ManaburnSelect({
  placement = 'bottom-start',
  triggerClassName,
  wrapperClassName,
  onValueChange,
  className,
  value,
  defaultValue,
  disabled,
  children,
  title,
  'aria-label': ariaLabel,
  'aria-keyshortcuts': ariaKeyshortcuts,
  ...rest
}: ManaburnSelectProps) {
  const selectRef = useRef<HTMLSelectElement>(null)
  const handleRef = useRef<SelectHandle | null>(null)
  const onValueChangeRef = useRef(onValueChange)
  onValueChangeRef.current = onValueChange

  useIsoLayoutEffect(() => {
    const el = selectRef.current
    if (!el) return
    const handle = mountSelect(el, { placement })
    handleRef.current = handle

    const applyAttrs = () => {
      if (triggerClassName) {
        for (const token of triggerClassName.split(/\s+/).filter(Boolean)) {
          handle.trigger.classList.add(token)
        }
      }
      if (ariaKeyshortcuts) handle.trigger.setAttribute('aria-keyshortcuts', ariaKeyshortcuts)
      if (title) handle.trigger.setAttribute('title', title)
    }
    applyAttrs()

    const onNativeChange = () => {
      onValueChangeRef.current?.(el.value)
    }
    el.addEventListener('change', onNativeChange)

    const label = el.closest('label')
    const onLabelClick = (event: MouseEvent) => {
      const target = event.target as Node | null
      if (!target || handle.trigger.contains(target) || handle.list.contains(target)) return
      event.preventDefault()
      handle.trigger.focus()
    }
    label?.addEventListener('click', onLabelClick)

    return () => {
      label?.removeEventListener('click', onLabelClick)
      el.removeEventListener('change', onNativeChange)
      handle.destroy()
      handleRef.current = null
    }
  }, [placement, triggerClassName])

  useIsoLayoutEffect(() => {
    const el = selectRef.current
    const handle = handleRef.current
    if (!el || !handle) return
    if (value !== undefined) {
      const next = String(value)
      if (el.value !== next) el.value = next
    }
    if (ariaLabel) {
      handle.trigger.setAttribute('aria-label', ariaLabel)
      handle.list.setAttribute('aria-label', ariaLabel)
    }
    if (ariaKeyshortcuts) handle.trigger.setAttribute('aria-keyshortcuts', ariaKeyshortcuts)
    else handle.trigger.removeAttribute('aria-keyshortcuts')
    if (title) handle.trigger.setAttribute('title', title)
    else handle.trigger.removeAttribute('title')
    handle.sync()
  }, [value, disabled, children, ariaLabel, ariaKeyshortcuts, title])

  return (
    <span className={wrapperClassName ? `mb-select-field ${wrapperClassName}` : 'mb-select-field'}>
      <select
        ref={selectRef}
        className={className ? `mb-select ${className}` : 'mb-select'}
        value={value}
        defaultValue={value === undefined ? defaultValue : undefined}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-keyshortcuts={ariaKeyshortcuts}
        title={title}
        onChange={value !== undefined ? noop : undefined}
        {...rest}
      >
        {children}
      </select>
    </span>
  )
}
