// Browser QA only. Simulated checkpoints, selected public Noonfall paintings.
// Serve /api/me and /api/rooms/REEF23 from Playwright's in-memory route handler
// and load the one public painting endpoint. No provider or checkout needed.
import { createRoom, view } from '../src/engine'
import { projectMaking } from '../src/procession'
import { openStudio } from '../src/studioAgent'
import { compileFile } from '../src/designFile'
import { SCHOOLS } from '../src/world'
import { plan, rows } from './designer-fixture'

const user = { id: 'singer', name: 'Sable', guest: false, hasRecovery: false }
const room = createRoom('REEF23', user, true, 41)
room.players[0].idea = 'A city of silk kites above a canyon. Every day at noon, the wind stops.'
const world = {
  ...plan,
  name: 'Noonfall',
  law: 'Cutline',
  event: 'loss' as const,
  reward: 'summon' as const,
  tokens: ['Wind Spool', 'Line Mouse', 'Gale Condor'],
  lore: 'High above a bottomless canyon, a metropolis of silk kites hangs by braided tethers that slacken every day when the noon wind dies.',
  concepts: [
    'A city where every sail falls still at noon.',
    'A rescue guild of mice running the ropes beneath the city.',
  ],
  decision: 'The mice know which lines to cut to keep the city aloft.',
}
const designer = { ...openStudio([room.players[0].idea], 41), plan: world }
const written = { ...designer, rows: SCHOOLS.flatMap((_, i) => rows(i)) }
written.rows[21] =
  'Ignis, the Sun-Kite|3|Legendary Phoenix|2/3|Flying;die:bottle|A gilded phoenix glides over the canyon.|The Cinder Weavers claim the first kite was stitched from its shed feathers.|ET'
const proof = compileFile(written).world!
const sheet = 'dbeaaf54-3bd1-453f-92f1-91cdc9a25913'
const scenes = [
  [0, 'Cinder-Line Runner', '“If the tether snaps, catch the reel before it hits the mist!”'],
  [6, 'Soot-Crest Drake', 'Weavers leave scraps of oiled silk on the masts to keep it fed.'],
  [8, 'Flare-Silk Snap', 'One flash of vermilion cloth turns a desperate trade into a rout.'],
  [14, 'Abyssal Ember-Hawk', 'Its dying cry always draws the bigger shadows up from the abyss.'],
  [19, 'Sky-Furnace Condor', 'Its wings beat like bellows, turning a stalled afternoon into a wildfire.'],
  [
    21,
    'Ignis, the Sun-Kite',
    'The Cinder Weavers claim the first kite was stitched from its shed feathers.',
  ],
  [22, 'Gale-Spark Rigmaster', '“One spool to catch the breeze, two spools to burn the sky.”'],
] as const
for (const [tile, name, flavor] of scenes) {
  Object.assign(proof.cards[tile], { name, flavor, sheet: { id: sheet, tile } })
}
const frames = [
  projectMaking({ step: 0 }),
  projectMaking({ step: 0, designer }),
  projectMaking({ step: 0, designer: written }),
  projectMaking({ step: 2, designer: written, proof }),
  projectMaking({ step: 6, designer: written, proof }),
].map((making, i) => ({
  code: room.code,
  view: view(room, user.id),
  version: i + 1,
  studio: true,
  making,
}))
console.log(
  JSON.stringify({
    account: { user, rooms: [{ code: room.code, phase: 'lobby', title: world.name }], worlds: [] },
    frames,
  }),
)
