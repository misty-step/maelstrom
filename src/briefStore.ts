// Keep unpublished ideas in this tab, partitioned by account and play mode.
// Web storage can be unavailable. Keep the in-memory draft usable in that case.
const memory = new Map<string, string>()
export function saved(key: string) {
  try {
    return sessionStorage.getItem(key) ?? memory.get(key) ?? ''
  } catch {
    return memory.get(key) ?? ''
  }
}
export function remember(key: string, value: string) {
  if (value) memory.set(key, value)
  else memory.delete(key)
  try {
    if (value) sessionStorage.setItem(key, value)
    else sessionStorage.removeItem(key)
  } catch {
    return false
  }
  return true
}
export function briefKey(id: string, solo: boolean) {
  return 'maelstrom-brief-' + id + (solo ? '-solo' : '-friends')
}
export function checkoutKey(id: string) {
  return 'maelstrom-order-' + id
}
export function checkoutContext(id: string, fallbackTable: string) {
  const context = saved(checkoutKey(id))
  if (/^table:[A-Z2-9]{6}$/.test(context)) return { table: context.slice(6) }
  if (context.startsWith('solo:')) return { table: '', idea: context.slice(5) }
  return { table: fallbackTable }
}
