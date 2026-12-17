import type { World } from './world'

// A process describes how to lay down marks. The director still invents the
// subject, palette, composition and hybrids for the particular commission.
export const processes = {
  woodblock: 'Carved silhouettes, layered ink, bare paper for highlights and fine cut lines.',
  cyanotype: 'Contact printing, luminous exposed edges, broad negative space and soft chemical blooms.',
  gouache: 'Opaque hand-painted shapes, dry brush edges and selective flecks of light.',
  paper: 'Cut and folded paper planes, a crisp silhouette and grazing shadows.',
  halftone: 'Spot-color print with an expressive dot screen, solid blacks and open highlights.',
  silver: 'Silver gelatin photography, tactile grain, darkroom contrast and a thin rim of light.',
  tapestry: 'Woven illustration, directional yarn, stepped shapes and visible thread at the edges.',
} as const
export type Process = keyof typeof processes
export function isProcess(value: unknown): value is Process {
  return typeof value === 'string' && Object.hasOwn(processes, value)
}

const materials: [Process, RegExp][] = [
  ['woodblock', /wood(?:block|cut)|lino(?:cut|leum)|engraving/i],
  ['cyanotype', /cyanotype|blueprint|photogram/i],
  ['paper', /papercut|cut[ -]?paper|collage|origami|diorama/i],
  ['silver', /photograph|silver gelatin|daguerreotype|monochrome/i],
  ['tapestry', /tapestry|embroider|woven|needlework|brocade/i],
  ['halftone', /half[ -]?tone|screen[ -]?print|risograph|comic/i],
  ['gouache', /gouache|paint|chalk|watercolou?r|pastel/i],
]
export function validSpot(value: unknown): value is string {
  return typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value)
}

// Bind the engraving to the set, never the room or seat. Editions can share a game seed.
export function cutFor(id: string) {
  let code = 17
  for (const letter of id) code = (Math.imul(31, code) + letter.charCodeAt(0)) >>> 0
  return (code % 154) + 13
}
// A guilloché rosette engraved once per edition. Only the edition selects a
// pattern. Opponents cannot distinguish a rare card or a re-ordered pack.
export function engraving(cut: number) {
  const petals = 6 + (cut % 9)
  const width = 10 + (cut % 15)
  const tilt = (cut % 7) - 3
  const paths = Array.from({ length: petals }, (_, i) => {
    const turn = ((i * 360) / petals).toFixed(2)
    return (
      '<path transform="rotate(' +
      turn +
      ')" d="M0 -10 Q' +
      (width + tilt) +
      ' -20 0 -47 Q' +
      (-width + tilt) +
      ' -20 0 -10Z"/>'
    )
  })
  const seal =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100" fill="none" stroke="black" stroke-width="2.8"><circle r="5"/>' +
    paths.join('') +
    '</svg>'
  return 'url("data:image/svg+xml,' + encodeURIComponent(seal) + '")'
}
export function inferProcess(style: string, seed: number): Process {
  return (
    materials.find(([, test]) => test.test(style))?.[0] ?? materials[(seed >>> 0) % materials.length][0]
  )
}
export function processOf(world: Pick<World, 'design' | 'id'>): Process {
  if (isProcess(world.design?.process)) return world.design.process
  return inferProcess(world.design?.style ?? '', cutFor(world.id))
}
export function artDirection(world: World) {
  const style = world.design?.style ?? ''
  const key = world.design?.process
  const spot = world.design?.spot
  return isProcess(key)
    ? style +
        ' ' +
        processes[key] +
        (validSpot(spot) ? ' Shared spot ink ' + spot + ' used sparingly.' : '')
    : style
}
