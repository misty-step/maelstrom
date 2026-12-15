import { forgeSet } from './forge'
import type { SetDef } from './types'

export const FEATURED_ID = 'drowned-observatory'
export const FEATURED_SEED = 4119118253
export const FEATURED_NAME = 'The Drowned Observatory'

export function featuredSet(): SetDef {
  return forgeSet({
    id: FEATURED_ID,
    seed: FEATURED_SEED,
    ideas: [
      'A sky full of luminous jellyfish drifting above a flooded observatory. A young star-whale has swallowed the moon.',
    ],
    name: FEATURED_NAME,
    lore: 'A star-whale swallowed the moon. Now the astronomers search the flooded sky by the light of a thousand drifting jellyfish.',
    motifs: ['Moonlit', 'Opaline', 'Pearl', 'Astral', 'Starglass', 'Starwhale', 'Lantern', 'Nebula', 'Jellyfish', 'Observatory'],
    factions: {
      W: 'Lantern Wardens',
      U: 'Tide Astronomers',
      B: 'Drowned Mourners',
      R: 'Starwhale Raiders',
      G: 'Coral Bloom',
    },
  })
}
