import type { School } from './world'

// School IDs stay stable in saved games, art paths and rule scripts.
export const colors: Record<School, string> = {
  Ember: 'red',
  Tide: 'blue',
  Bloom: 'green',
  Dusk: 'black',
  Dawn: 'white',
}
export function color(s: School) {
  return colors[s]
}
export function colorName(s: School) {
  const name = color(s)
  return name[0].toUpperCase() + name.slice(1)
}
// For mechanical labels only. Never run this over names, lore or player ideas.
export function colorText(text: string) {
  return text.replace(/\b(Ember|Tide|Bloom|Dusk|Dawn)\b/g, (s) => colorName(s as School))
}
