import { cardPainting } from './gamemasterScenes'
import { CommissionError } from './commissionError'
import { artDirection } from './printing'
import { original } from './originality'
import { retakeCapacity, sheetCards } from './gamemasterArt'
import type { StudioState } from './studioAgent'
import { session } from './studioTools'
import { provider } from './director'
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
  return [...picked].slice(0, retakeCapacity(world))
}

// A proof reader can only redirect selected cells. Keep its notes, private
// trace and malformed instructions out of the illustrator's prompt.
export function retakeDirections(slots: number[], changes: unknown) {
  const result: Record<number, string> = {}
  if (!Array.isArray(changes)) return result
  for (const row of changes) {
    if (!Array.isArray(row) || row.length !== 2) continue
    const [n, text] = row
    if (
      !slots.includes(n) ||
      result[n] ||
      typeof text !== 'string' ||
      !text.trim() ||
      text.length > 150 ||
      /[|<>\u0000-\u001f\u2028-\u202e]|https?:\/\/|\S+@\S+/iu.test(text) ||
      !original(text)
    )
      continue
    result[n] = text.trim()
  }
  return result
}

export async function artReview(
  env: { IMAGES?: ImagesBinding; NEON_KEY?: string; DB: D1Database },
  world: World,
  meter: StudioState,
  trace?: Trace,
) {
  const images: string[] = []
  const layout: unknown[] = []
  {
    const sheetIds = [...new Set(world.cards.flatMap((c) => (c.sheet ? [c.sheet.id] : [])))]
    for (const id of sheetIds) {
      const bytes = await env.DB.prepare('SELECT image FROM sheet_images WHERE id=?')
        .bind(id)
        .first<ArrayBuffer>('image')
      if (!bytes) throw new CommissionError('Missing visual proof')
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
      // Paid review replay matches the entire original request, byte for byte.
      const directed = !!world.design?.artVersion
      const guidance = directed
        ? (world.design?.artVersion === 3
            ? cardPainting + ' Flag craft treatments and repeated background motifs for repaint. '
            : '') +
          'Compare sheets as if reduced to black silhouettes. Which share an eye for the same pose, scale, anatomy, horizon or moment despite different paint? Cite specific pairs by card number. Prioritize crop and subject failures, then break those repetitions with the sixth illustrator. Their brief: ' +
          world.design!.illustrators![5]
        : world.design?.independentArt
          ? 'Look at the five sheets together at card size. Which pictures blend into one another? Use the sixth illustrator to break up visual repetition. Prioritize broken crops and mismatched subjects.'
          : world.design?.illustrators
            ? 'Each sheet has its own illustrator. Protect differences in medium, palette and mark making across sheets. Find repeated compositions, identical settings, broken crops, unreadable grids and mismatched subjects.'
            : 'Find repeated compositions, same backgrounds, broken crops, illegible grid mismatched subjects or drift from the chosen print process.'
      const res = (await provider(env.NEON_KEY, meter, trace)(
        'Visual review',
        {
          tool: 'inspect_proofs',
          session: session(meter),
          ...(world.design?.independentArt ? {} : { set: meter.plan }),
          style: world.design?.illustrators
            ? sheetIds.map((id) => {
                const sheet = [0, 1, 2, 3, 4].find((i) =>
                  sheetCards(world, i).some((c) => c.sheet?.id === id),
                )
                if (sheet === undefined) throw new CommissionError('Unassigned proof sheet')
                return world.design!.illustrators![sheet]
              })
            : artDirection(world),
          layout,
          task: `Inspect the actual paintings. Each image is a six-column four-row sheet. Entries are [tile position from one, card number, title, brief]. ${guidance} Pick up to ${retakeCapacity(world)} card numbers most deserving a repaint. ${directed ? 'Each repaint replaces the whole scene. Write a stand-alone visual brief retaining the card’s idea. Change the staging, focal subject or moment decisively. Maximum 150 characters.' : 'For each repaint give a fresh setting and focal point in 6–14 words, retaining the subject and action.'} Describe only the desired scene. Give specific visible findings in your note. Empty arrays if sound.`,
        },
        // The output allowance also covers reasoning over all 120 pictures.
        world.design?.independentArt ? 18000 : 9000,
        images,
        ['inspect_proofs'],
      )) as { slots: unknown; changes?: unknown; note: string }
      if (!Array.isArray(res.slots) || typeof res.note !== 'string' || !res.note.trim())
        throw new CommissionError('Invalid proof response')
      const ids = selectRetakes(world, res.slots)
      if (
        res.slots.some((n) => !ids.includes(n)) ||
        world.cards.some((c) => !c.sheet && !ids.includes(c.bell!))
      )
        throw new CommissionError('Invalid repaint selection')
      const directions = retakeDirections(ids, res.changes)
      if (
        new Set(res.slots).size !== res.slots.length ||
        res.slots.some((n) => !directions[n]) ||
        !Array.isArray(res.changes) ||
        res.changes.length !== res.slots.length
      )
        throw new CommissionError('Missing or invalid repaint directions')
      await trace?.step('Retouch list', res.note.slice(0, 1200), 'ok', [
        'Sixth sheet replacement slots · ' + ids.join(', '),
      ])
      return { slots: ids, directions }
    }
  }
  throw new CommissionError('Visual review unavailable')
}
