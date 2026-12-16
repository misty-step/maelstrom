// Coordinates are relative to the table, including after horizontal scrolling.
type Box = { x: number; y: number; w: number; h: number }
export type LinkKind = 'attack' | 'block' | 'aim' | 'stack' | 'mana'

export function arrow(a: Box, b: Box, kind: LinkKind) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const horizontal = Math.sign(dx)
  const vertical = Math.sign(dy)
  const gap = kind === 'block' ? 10 : 4
  const x = a.x
  const y = a.y + vertical * (a.h / 2 + gap)
  const endX = b.x
  const endY = b.y - vertical * (b.h / 2 + gap)
  const bend = (y + endY) / 2
  // Two stack entries are stacked flush. Loop around their shared left edge.
  if (kind === 'stack' && Math.abs(dx) < 2 && Math.abs(dy) < a.h + b.h) {
    const from = a.x - a.w / 2
    const to = b.x - b.w / 2
    const outside = Math.min(from, to) - 26
    return {
      path: `M${from} ${a.y} C${outside} ${a.y} ${outside} ${b.y} ${to} ${b.y}`,
      tip: `translate(${to} ${b.y})`,
    }
  }
  // On wide boards the stack sits beside the field. On phones it sits below.
  if (kind === 'stack' && Math.abs(dx) > (a.w + b.w) / 2) {
    const from = x + horizontal * (a.w / 2 + gap)
    const to = b.x - horizontal * (b.w / 2 + gap)
    const mid = (from + to) / 2
    return {
      path: `M${from} ${a.y} C${mid} ${a.y} ${mid} ${b.y} ${to} ${b.y}`,
      tip: `translate(${to} ${b.y}) rotate(${horizontal === 1 ? 0 : 180})`,
    }
  }
  // A spell between neighbors needs space for its head above the card rims.
  if (Math.abs(dy) < (a.h + b.h) / 2 + 10 && horizontal) {
    const from = a.y - a.h / 2 - gap
    const to = b.y - b.h / 2 - gap
    const outside = Math.min(from, to) - 35
    return {
      path: `M${x} ${from} C${x} ${outside} ${endX} ${outside} ${endX} ${to}`,
      tip: `translate(${endX} ${to}) rotate(90)`,
    }
  }
  return {
    path: `M${x} ${y} C${x} ${bend} ${endX} ${bend} ${endX} ${endY}`,
    tip: `translate(${endX} ${endY}) rotate(${90 * vertical})`,
  }
}
