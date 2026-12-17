import { artDirection, processOf, validSpot, type Process } from './printing'
import type { World } from './world'

// One image call produces a whole sheet. Keep a single hand per call so
// competing descriptions cannot converge on one compromise texture.
const guests: [Process | 'oil' | 'ink' | 'watercolor' | 'pastel', string][][] = [
  [
    [
      'oil',
      'Oil on rough linen. Carve naturalistic faces and heavy forms out of warm darkness with thick, wet highlights. Umber, lake red, glints of gold.',
    ],
    [
      'pastel',
      'Soft pastel on sanded paper. Broken strokes, velvety contours lost in twilight, apricot light in deep violet shadows.',
    ],
  ],
  [
    [
      'watercolor',
      'Transparent watercolor. A delicate wandering pencil line, generous untouched ivory, washes of pale jade and rose bleeding across the page.',
    ],
    [
      'paper',
      'Hand-cut paper collage. Flat interlocking silhouettes of saffron, teal and plum, scissor edges and tiny cast shadows.',
    ],
  ],
  [
    [
      'woodblock',
      'Two-color relief print. Heavy carved black forms, slashing white cuts, one bold vermilion shape against unprinted cream.',
    ],
    [
      'ink',
      'Black pen and ink engraving on white. Precise anatomy, dense curving crosshatching, crisp highlights and fine stipple.',
    ],
  ],
  [
    [
      'halftone',
      'Pulp adventure comics. Elastic brush outlines, extreme foreshortening and punchy cyan, yellow and hot pink dot screens.',
    ],
    [
      'gouache',
      'Midcentury gouache. Exaggerated angular silhouettes, opaque blocks of ultramarine and tangerine, dry chalky edges and sly humor.',
    ],
  ],
  [
    [
      'tapestry',
      'Silk embroidery on dark cloth. Stepped folk shapes in peacock blue, coral and ivory, satin stitches turning with the contours.',
    ],
    [
      'cyanotype',
      'Cyanotype dream imagery. Glowing white silhouettes and delicate translucent details float in deep Prussian blue with feathery blooms.',
    ],
  ],
]

export function illustrators(world: World) {
  const lead = processOf(world)
  const spot = world.design?.spot
  return [
    artDirection(world),
    ...guests.map((pair, i) => {
      const pick = (world.seed >>> i) & 1
      const [, brief] = pair[pick][0] === lead ? pair[1 - pick] : pair[pick]
      return brief + (validSpot(spot) ? ' One small shared ink accent ' + spot + '.' : '')
    }),
  ]
}
