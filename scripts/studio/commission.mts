// The only networked part of a trial. Use an isolated table, the normal
// operator path and in-memory cookies. Never read a browser profile.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { validateIdea } from '../../src/ideas'
import type { Entry, Index, LedgerItem } from '../../src/ledger'
import type { Card, World } from '../../src/world'

const origin = 'https://maelstrom.mistystep.io'
const config = () => join(homedir(), '.config', 'maelstrom')
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
function load(path: string) {
  const info = lstatSync(path)
  assert(info.isFile() && !(info.mode & 0o077), 'Expected a private regular file')
  return readFileSync(path, 'utf8').trim()
}
function store(dir: string, file: string, data: unknown) {
  const temp = join(dir, '.' + randomUUID())
  writeFileSync(temp, data instanceof Uint8Array ? data : JSON.stringify(data), {
    flag: 'wx',
    mode: 0o600,
  })
  renameSync(temp, join(dir, file))
}
type Home = { user: { id: string }; rooms: { code: string }[] }
type Table = {
  code: string
  version: number
  making?: { progress: string }
  failure?: string
  view: { world?: World; pack?: Card[] }
}
function connection() {
  const cookies = new Map<string, string>()
  let seat: string | undefined
  return async function api<T>(route: string, body?: object): Promise<T> {
    const res = await fetch(origin + '/api/' + route, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      headers: {
        origin,
        'content-type': 'application/json',
        cookie: [...cookies].map(([k, v]) => k + '=' + v).join('; '),
        ...(seat && { 'X-WM-Seat': seat }),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(Object.hasOwn(body ?? {}, 'forge') ? 365000 : 30000),
    })
    for (const header of res.headers.getSetCookie()) {
      const kv = header.split(';')[0],
        i = kv.indexOf('=')
      if (i < 1) throw Error('Invalid session cookie')
      const key = kv.slice(0, i),
        value = kv.slice(i + 1)
      if (value) cookies.set(key, value)
      else cookies.delete(key)
    }
    const label = route.split('/')[0] + ' HTTP ' + res.status
    if (!res.headers.get('content-type')?.includes('application/json'))
      throw Error(label + ' expected JSON')
    const result = (await res.json()) as T & { error?: string; user?: { id: string } }
    if (!res.ok) throw Error(label + ' ' + String(result.error).slice(0, 180))
    if (result.user) seat = result.user.id
    return result
  }
}
type API = ReturnType<typeof connection>
async function receipt(api: API, generation: string, dir: string, world?: World) {
  for (let offset = 0; ;) {
    const page = await api<Index>('admin?offset=' + offset)
    const item = page.items.find((r) => r.generation === generation)
    if (item) {
      assert(item.funding === 'studio' && item.receiptCents === null, 'Unexpected funding record')
      if (world) assert.equal(item.id, world.id, 'Ledger and player see different editions')
      assert(/^[\w-]{1,64}$/.test(item.id))
      const detail = await api<Entry>('admin/sets/' + item.id)
      if (world) assert.equal(detail.world?.id, world.id, 'Wrong trace')
      store(dir, 'detail.json', detail)
      store(dir, 'receipt.json', item)
      return { item, detail }
    }
    assert(page.more && page.items.length, 'Commission missing from the ledger')
    offset += page.items.length
  }
}
export function checkReceipt(item: LedgerItem, incomplete = false) {
  assert(
    item.funding === 'studio' && item.receiptCents === null,
    'Expected studio funding without a purchase',
  )
  assert(
    !item.drafting &&
      (incomplete
        ? item.failure === 'Art review' && item.ready === 5
        : !item.failure && item.ready === 6),
    'Commission or painting failed. See receipt.json',
  )
  assert(item.calls > 0 && item.priced === item.calls, 'Incomplete spend record. See receipt.json')
}
export async function paintings(dir: string, world: World, incomplete = false) {
  const ids = new Set(
    (incomplete ? world.cards : [...world.cards, ...world.extras!]).map((c) => c.sheet?.id),
  )
  assert.equal(ids.size, incomplete ? 5 : 6, 'Incomplete art')
  for (const id of ids) {
    assert(id && uuid.test(id), 'Invalid painting id')
    const r = await fetch(origin + '/api/paintings/' + id, {
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
    })
    assert(
      r.ok && r.headers.get('content-type') === 'image/webp',
      'Painting unavailable, HTTP ' + r.status,
    )
    const bytes = Buffer.from(await r.arrayBuffer())
    assert(
      bytes.toString('ascii', 8, 12) === 'WEBP' && bytes.readUInt32LE(4) + 8 === bytes.length,
      'Truncated painting',
    )
    store(dir, id + '.webp', bytes)
  }
}

type Record = { player: string; idea: string; room?: string; generation?: string; started: string }
export async function commission(dir: string, idea?: string) {
  const fresh = idea !== undefined
  const key = load(join(config(), 'operator-key.txt'))
  assert(/^[A-Za-z0-9_-]{43}$/.test(key), 'Invalid operator key')
  if (fresh) {
    const issue = validateIdea(idea)
    if (issue) throw Error(issue)
    // An existing directory can never initiate another paid request.
    mkdirSync(dir, { mode: 0o700 })
  }
  const stat = lstatSync(dir)
  assert(stat.isDirectory() && !(stat.mode & 0o077), 'Use a private trial directory')
  const record: Record = fresh
    ? { player: randomUUID(), idea, started: new Date().toISOString() }
    : JSON.parse(load(join(dir, 'attempt.json')))
  assert(uuid.test(record.player), 'Unknown benchmark player')
  const account = join(config(), 'trial-' + record.player + '.json')
  if (fresh) {
    store(dir, 'attempt.json', record)
    writeFileSync(
      account,
      JSON.stringify({
        name: 'Trial_' + record.player.slice(0, 12),
        password: randomBytes(32).toString('hex'),
      }),
      { flag: 'wx', mode: 0o600 },
    )
  }
  const auth = JSON.parse(load(account))
  const api = connection()
  const home = await api<Home>(fresh ? 'signup' : 'login', auth)
  try {
    assert(home.user?.id, 'Missing trial seat')
    const before = await api<{ operator?: boolean; available: boolean; pending: boolean }>('funding')
    assert(!before.operator && !before.available && !before.pending, 'Unexpected prior funding')
    await api('admin/unlock', { key })
    try {
      const allowed = await api<typeof before>('funding')
      assert(allowed.operator && !allowed.available && !allowed.pending, 'Operator funding unavailable')
      if (fresh) {
        const desk = await api<Index>('admin')
        for (const b of [desk.balances?.design, desk.balances?.art])
          assert(b?.status === 'ready', 'Provider cap unavailable')
        const prior = new Set(desk.items.map((i) => i.generation))
        const opened = await api<Table>('rooms', {
          solo: true,
          studio: true,
          format: 'draft',
          funding: 'operator',
          idea,
        })
        record.room = opened.code
        store(dir, 'attempt.json', record)
        assert(opened.making && !opened.view.world, 'Expected a new studio job')
        const current = await api<Index>('admin')
        const created = current.items.filter(
          (i) => !prior.has(i.generation) && i.drafting && i.funding === 'studio',
        )
        assert(
          created.length === 1 && created[0].generation,
          'Ambiguous new ledger record. Collect this table only.',
        )
        record.generation = created[0].generation
        store(dir, 'attempt.json', record)
      } else {
        assert(
          home.rooms.length === 1,
          'Cannot identify this trial’s table. Inspect the ledger before taking further action.',
        )
        if (record.room) assert.equal(home.rooms[0].code, record.room)
        record.room = home.rooms[0].code
      }
      assert(record.room && /^[A-Z2-9]{6}$/.test(record.room), 'Invalid trial table')
      const path = 'rooms/' + record.room
      let state = await api<Table>(path)
      while (state.making) {
        console.log(new Date().toISOString(), state.making.progress)
        const step = await api<{ ok: boolean }>(path, { forge: true })
        const next = await api<Table>(path)
        if (!step.ok && !next.failure)
          throw Error('Checkpoint rejected. Inspect the running table with collect.')
        if (next.making && next.version === state.version) await wait(10000)
        state = next
      }
      const { world, pack } = state.view
      if (!record.generation && world) {
        const item = (await api<Index>('admin')).items.find((i) => i.id === world.id)
        assert(item?.generation, 'No matching ledger row. Inspect the ledger.')
        record.generation = item.generation
        store(dir, 'attempt.json', record)
      }
      assert(record.generation, 'Unknown attempt. Inspect the ledger.')
      const { item, detail } = await receipt(
        api,
        record.generation,
        dir,
        state.failure ? undefined : world,
      )
      if (state.failure && item.failure === 'Art review' && item.ready === 5 && detail.world) {
        store(dir, 'world.json', detail.world)
        await paintings(dir, detail.world, true)
        throw Error(
          'Visual review failed. Use study for the unpublished draft or trace to inspect the failure.',
        )
      }
      if (state.failure) throw Error('Commission stopped at ' + state.failure + '. See detail.json')
      assert(world && world.cards.length === 120 && pack?.length === 15, 'Expected a full opening pack')
      store(dir, 'world.json', world)
      store(dir, 'pack.json', pack)
      await paintings(dir, world)
      checkReceipt(item)
      console.log(
        world.name,
        item.calls,
        'provider calls, $' + ((item.writing + item.art) / 1e9).toFixed(4),
      )
    } finally {
      await api('admin/lock', {})
      assert(!(await api<typeof before>('funding')).operator, 'Failed to lock operator session')
    }
  } finally {
    await api('logout', {})
  }
}
