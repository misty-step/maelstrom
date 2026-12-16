import type { World } from './world'

// Draft cards keep their printed numbers. Every 25th slot is a land.
// New editions can omit any unused token without renumbering the others.
export function completeEdition(world: World) {
  const all = world.cards.concat(world.extras ?? [])
  return (
    !!world.bell &&
    world.cards.length === 120 &&
    all.length >= (world.design?.families?.length ? 125 : 128) &&
    all.length <= 128 &&
    [25, 50, 75, 100, 125].every((n) => world.extras?.some((c) => c.bell === n)) &&
    new Set(all.map((c) => c.id)).size === all.length &&
    new Set(all.map((c) => c.bell)).size === all.length &&
    all.every((c) => Number.isInteger(c.bell) && c.bell! >= 1 && c.bell! <= 128) &&
    world.cards.every((c) => c.bell! < 125 && c.bell! % 25 !== 0)
  )
}
