import type { View } from './engine'

// Guests get a random table name such as "Mage #CFD02EB4". To its owner that
// reads as a stranger, so their own view says "You". Chosen names stay.
const generated = /^Mage #[0-9A-F]{8}$/

const verbs: Record<string, string> = {
  activates: 'activate',
  attacks: 'attack',
  blocks: 'block',
  casts: 'cast',
  concedes: 'concede',
  creates: 'create',
  declines: 'decline',
  draws: 'draw',
  gains: 'gain',
  gives: 'give',
  has: 'have',
  hits: 'hit',
  keeps: 'keep',
  passes: 'pass',
  plays: 'play',
  restores: 'restore',
  reveals: 'reveal',
  takes: 'take',
  wins: 'win',
}

export function youify(text: string, name: string) {
  return text
    .split(name + '’s')
    .join('your')
    .replace(new RegExp(name + ' (' + Object.keys(verbs).join('|') + ')\\b', 'g'), (_, v) => 'You ' + verbs[v])
    .replace(new RegExp('\\b(for|to|from|with) ' + name, 'g'), '$1 you')
    .split(name)
    .join('You')
    .replace(/^your/, 'Your')
}

/** Display only. Saved rooms, moves and other seats keep the table name. */
export function asYou<V extends View>(view: V): V {
  const name = view.players.find((p) => p.id === view.me)?.name
  if (!name || !generated.test(name)) return view
  // The name is unique to this seat, so every occurrence refers to the viewer.
  // The set never names a player. Keep its identity so card indexes stay memoized.
  const { world, ...table } = view
  const read = JSON.parse(JSON.stringify(table), (_, value) => {
    if (typeof value !== 'string' || !value.includes(name)) return value
    return value === name ? 'You' : youify(value, name)
  })
  return { ...read, world } as V
}
