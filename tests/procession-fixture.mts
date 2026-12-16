// Browser QA only. Serve these checkpoints from Playwright's in-memory route
// handler to watch a real projected file without calling a provider or checkout.
import { createRoom, view } from '../src/engine'
import { projectMaking } from '../src/procession'
import { openStudio } from '../src/studioAgent'
import { compileFile } from '../src/designFile'
import { SCHOOLS } from '../src/world'
import { plan, rows } from './designer-fixture'

const user = { id: 'singer', name: 'Sable', guest: false, hasRecovery: false }
const room = createRoom('REEF23', user, true, 41)
room.players[0].idea = 'A reef where a choir of crabs can sing a river back to life.'
const world = {
  ...plan,
  lore: 'The river vanished overnight. In the empty bed, a chorus of tiny voices is trying to sing the water home.',
  concepts: [
    'A choir of crabs piecing a lost song together.',
    'A market where musicians buy and sell the tides.',
  ],
}
const designer = { ...openStudio([room.players[0].idea], 41), plan: world }
const written = { ...designer, rows: SCHOOLS.flatMap((_, i) => rows(i)) }
written.rows[0] =
  'Pearl, the Last Soloist|3|Legendary Crab|2/3|Flying;die:bottle|A blue crab sings to a crescent moon over the reef.|Where my song ends, the current begins.|ET'
const proof = compileFile(written).world!
const frames = [
  projectMaking({ step: 0 }),
  projectMaking({ step: 0, designer }),
  projectMaking({ step: 0, designer: written }),
  projectMaking({ step: 1, designer: written, proof }),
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
