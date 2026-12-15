import { generateWorld, type World } from './world'

export const FEATURED_ID = 'moonfall'
export const featuredSeed = 4119118253
export const featuredName = 'The Drowned Observatory'
export function featuredWorld(): World {
  const world = generateWorld(
    [
      'A sky full of luminous jellyfish drifting above a flooded observatory. A young star-whale has swallowed the moon.',
    ],
    [],
    featuredSeed,
    {
      name: featuredName,
      lore: 'A star-whale swallowed the moon. Now the astronomers search the flooded sky by the light of a thousand drifting jellyfish.',
      motifs: ['Moonlit', 'Opaline', 'Pearl', 'Astral', 'Starglass', 'Starwhale', 'Lantern', 'Nebula'],
    },
  )
  return { ...world, id: FEATURED_ID }
}
