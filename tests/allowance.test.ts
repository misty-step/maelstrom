import test from 'node:test'
import assert from 'node:assert/strict'
import { allowance, balances } from '../src/allowance'
import { advanceWork, type Work } from '../src/commission'

test('Operator gets separate remaining allowances, never account metadata or credentials', async (t) => {
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  globalThis.fetch = async (url, init) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/key')
    assert.equal(init?.redirect, 'manual')
    assert.equal(init?.cache, 'no-store')
    const auth = new Headers(init?.headers).get('authorization')
    const design = auth === 'Bearer writing-demo'
    if (!design) assert.equal(auth, 'Bearer art-demo')
    return Response.json({
      data: {
        label: 'private',
        limit: design ? 19 : 11,
        limit_remaining: design ? 7.95 : 0,
        limit_reset: design ? 'monthly' : null,
      },
    })
  }
  assert.deepEqual(await balances({ NEON_KEY: 'writing-demo', BELL_STUDIO_KEY: 'art-demo' }), {
    design: { status: 'ready', cap: 19, left: 7.95, reset: 'monthly' },
    art: { status: 'ready', cap: 11, left: 0, reset: null },
  })
})

test('Unknown, invalid and unlimited keys never authorize a paid design or painting', async (t) => {
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  assert.deepEqual(await allowance(), { status: 'offline' })
  for (const body of [
    { limit: null },
    { limit: 3, limit_remaining: '2' },
    { limit: 1, limit_remaining: 8, limit_reset: null },
    { limit: 10, limit_remaining: 9, limit_reset: 'unknown' },
    { limit: 5, limit_remaining: 0.8, limit_reset: null },
  ]) {
    const urls: string[] = []
    globalThis.fetch = async (url) => {
      urls.push(String(url))
      return Response.json({ data: body })
    }
    const DB = {
      prepare() {
        return {
          bind() {
            return { all: async () => ({ results: [] }) }
          },
        }
      },
    } as unknown as D1Database
    const state: Work = { step: 0 }
    await assert.rejects(
      advanceWork(
        { DB, NEON_KEY: 'writer', BELL_STUDIO_KEY: 'artist', IMAGES: {} as ImagesBinding },
        'room',
        state,
        ['Singing clocks'],
      ),
      /Design allowance unavailable/,
    )
    assert.equal(state.designer, undefined)
    assert.equal(state.proof, undefined)
    assert.deepEqual(urls, ['https://openrouter.ai/api/v1/key'])
  }
  globalThis.fetch = async () => {
    throw new Error('connection error')
  }
  assert.deepEqual(await allowance('mock'), { status: 'unavailable' })
})

test('Funded studio reserves the design before starting inference and never pays for a balance lookup', async (t) => {
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  let calls = 0
  globalThis.fetch = async (url) => {
    calls++
    assert.equal(url, 'https://openrouter.ai/api/v1/key')
    return Response.json({ data: { limit: 12, limit_remaining: 1.8, limit_reset: null } })
  }
  const DB = {
    prepare() {
      return {
        bind() {
          return { all: async () => ({ results: [] }), run: async () => ({ meta: { changes: 1 } }) }
        },
      }
    },
  } as unknown as D1Database
  const state: Work = { step: 0 }
  assert.equal(
    await advanceWork({ DB, NEON_KEY: 'writer' }, 'room', state, ['Singing clocks']),
    undefined,
  )
  assert.equal(calls, 1)
  assert.equal(state.designer?.calls, 0)
  assert.equal(
    state.designer?.editionVersion,
    undefined,
    'an already funded job keeps the earlier contract',
  )
  const fresh: Work = { step: 0, editionVersion: 2 }
  await advanceWork({ DB, NEON_KEY: 'writer' }, 'room', fresh, ['Singing clocks'])
  assert.equal(fresh.designer?.editionVersion, 2)
  assert.equal(fresh.designer?.calls, 0)
})
