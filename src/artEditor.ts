import { provider, type Meter } from './director'
import type { Trace } from './trace'
import type { World } from './world'

export function selectRetakes(world: World, slots: unknown) {
  const picked = new Set<number>()
  if (Array.isArray(slots))
    for (const n of slots) {
      if (Number.isInteger(n) && world.cards.some((c) => c.bell === n)) picked.add(n)
    }
  // Unused space in the sixth sheet is a second chance for failed deliveries.
  for (const rarity of ['mythic', 'rare', 'uncommon', 'common']) {
    for (const c of world.cards) if (c.rarity === rarity && !c.sheet) picked.add(c.bell!)
  }
  return [...picked].slice(0, 16)
}

export async function artReview(
  env: { IMAGES?: ImagesBinding; NEON_KEY?: string; DB: D1Database },
  world: World,
  meter: Meter,
  trace?: Trace,
) {
  const images: string[] = []
  const layout: unknown[] = []
  try {
    const ids = [...new Set(world.cards.flatMap((c) => (c.sheet ? [c.sheet.id] : [])))]
    for (const id of ids) {
      const bytes = await env.DB.prepare('SELECT image FROM paintings WHERE id=?')
        .bind(id)
        .first<ArrayBuffer>('image')
      if (!bytes) continue
      const input = new Response(Array.isArray(bytes) ? new Uint8Array(bytes) : bytes)
      const thumb = await env
        .IMAGES!.input(input.body!)
        .transform({ width: 960, height: 640, fit: 'cover' })
        .output({ format: 'image/jpeg', quality: 78 })
      const jpeg = new Uint8Array(await thumb.response().arrayBuffer())
      let s = ''
      for (let i = 0; i < jpeg.length; i += 16384)
        s += String.fromCharCode(...jpeg.subarray(i, i + 16384))
      images.push('data:image/jpeg;base64,' + btoa(s))
      layout.push(
        world.cards
          .filter((c) => c.sheet?.id === id)
          .map((c) => [c.sheet!.tile + 1, c.bell, c.name, c.subject]),
      )
    }
    if (images.length && env.NEON_KEY) {
      const res = (await provider(env.NEON_KEY, meter, trace)(
        'Visual review',
        {
          tool: 'inspect_proofs',
          style: world.design?.style,
          layout,
          task: 'Inspect the actual paintings. Each image is a six-column four-row sheet. Entries are [tile position from one, card number, title, brief]. Find repeated compositions, same backgrounds, broken crops, illegible grid or mismatched subjects. Pick up to 16 card numbers most deserving a repaint. Return {"slots":[card numbers],"note":"specific visible findings"}. Empty slots array if sound.',
        },
        9000,
        images,
      )) as { slots: unknown; note: string }
      if (!Array.isArray(res.slots) || typeof res.note !== 'string') throw Error('Invalid proof response')
      const ids = selectRetakes(world, res.slots)
      await trace?.step('Retouch list', res.note.slice(0, 1200), 'ok', [
        'Sixth sheet replacement slots · ' + ids.join(', '),
      ])
      return ids
    }
  } catch {
    await trace?.step(
      'Visual review unavailable',
      'Filling spare tiles from missing deliveries.',
      'fallback',
    )
  }
  return selectRetakes(world, [])
}
