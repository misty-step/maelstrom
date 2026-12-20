import editions from './shelf.json'
export const noonfall = '1b43ff1f-d025-4a1f-96a2-7ed69ee186f5'
export type Listing = {
  id: string
  slug: string
  title: string
  cover: string
  hook: string
  released: string
  size: number
}
export const premieres: Listing[] = editions
export const shelf: Listing[] = [
  ...premieres,
  {
    id: 'bell',
    slug: 'the-thirteenth-bell',
    title: 'The Thirteenth Bell',
    cover: '/art/bell/night.webp',
    hook: 'At midnight, bid for one hour of tomorrow.',
    released: 'Dec 15, 2026',
    size: 120,
  },
  {
    id: noonfall,
    slug: 'noonfall',
    title: 'Noonfall',
    cover: '/editions/noonfall.webp',
    hook: 'Save a city of silk kites when the wind falls still.',
    released: 'Dec 15, 2026',
    size: 120,
  },
  {
    id: 'moonfall',
    slug: 'the-drowned-observatory',
    title: 'The Drowned Observatory',
    cover: '/art/observatory.webp',
    hook: 'A star-whale has swallowed the moon. Dive for its light.',
    released: 'Dec 15, 2026',
    size: 115,
  },
]
export const listed = (id?: string) => shelf.find((s) => s.id === id)
