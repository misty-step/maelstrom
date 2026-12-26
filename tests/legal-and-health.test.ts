import test from 'node:test'
import assert from 'node:assert/strict'
import { createTestHarness } from 'wrangler'
import pkg from '../package.json'

test('Standalone /privacy, /terms and live /api/health version contract', async (t) => {
  const testSha = '0123456789abcdef0123456789abcdef01234567'
  const server = createTestHarness({
    workers: [
      {
        config: {
          name: 'maelstrom-legal-test',
          main: 'src/worker.ts',
          compatibility_date: '2026-12-01',
          vars: {
            COMMIT_SHA: testSha,
          },
          assets: {
            directory: './dist',
            binding: 'ASSETS',
            not_found_handling: 'none',
            run_worker_first: [
              '/',
              '/api/*',
              '/openapi.json',
              '/llms.txt',
              '/privacy',
              '/privacy/',
              '/terms',
              '/terms/',
              '/how-to-play',
              '/how-to-play/',
            ],
          },
          d1_databases: [
            {
              binding: 'DB',
              database_name: 'maelstrom-legal-test',
              database_id: '00000000-0000-4000-9000-000000000000',
              migrations_dir: 'migrations',
            },
          ],
        },
      },
    ],
  })
  t.after(() => server.close())
  const {
    url: { origin },
  } = await server.listen()
  await server.getWorker().applyD1Migrations('DB')

  await t.test('app screens answer 200 and everything missing is a real 404 page', async () => {
    for (const path of [
      '/',
      '/sets',
      '/sets/crossing-the-rubicon',
      '/how-to-play',
      '/sign-in',
      '/settings',
    ]) {
      const res = await fetch(origin + path)
      assert.equal(res.status, 200, path)
      assert.match(await res.text(), /id="root"/, path)
    }
    const misses = [
      '/nope-xyz',
      '/sets/nope',
      '/how-to-play/nope',
      '/assets/nope.js',
      '/nope.png',
      '/.env',
    ]
    for (const path of [...misses, '/sitemap.xml']) {
      const res = await fetch(origin + path, { headers: { 'If-None-Match': '*' } })
      assert.equal(res.status, 404, path)
      assert.match(res.headers.get('content-type') ?? '', /text\/html/, path)
      assert.match(await res.text(), /id="root"/, path)
    }
    const table = await fetch(origin + '/api/tables/ZZZZZZ')
    assert.deepEqual(await table.json(), { found: false })
  })

  await t.test('/api/health reports real semver version and commit sha', async () => {
    const res = await fetch(origin + '/api/health')
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type') ?? '', /application\/json/)
    const data = (await res.json()) as {
      ok: boolean
      version: string
      sha: string
      service: string
      release: string
      openapi: string
      llms: string
      links: { openapi: string; llms: string; agents: string; personalApi: string }
      signIn: { on: boolean; email: boolean }
    }
    assert.equal(data.ok, true)
    assert.equal(data.version, pkg.version)
    assert.match(data.version, /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/)
    assert.equal(data.sha, testSha)
    assert.equal(typeof data.signIn?.on, 'boolean')
    assert.equal(typeof data.signIn?.email, 'boolean')
    assert.equal(data.service, 'maelstrom')
    assert.equal(data.release, testSha)
    assert.equal(data.openapi, '/openapi.json')
    assert.equal(data.llms, '/llms.txt')
    assert.equal(data.links?.openapi, '/openapi.json')
    assert.equal(data.links?.llms, '/llms.txt')
  })

  await t.test('/openapi.json, /llms.txt, and /api/worlds are served cleanly by the Worker', async () => {
    const specRes = await fetch(origin + '/openapi.json')
    assert.equal(specRes.status, 200)
    assert.match(specRes.headers.get('content-type') ?? '', /application\/json/)
    const spec = (await specRes.json()) as { openapi: string; paths: Record<string, unknown> }
    assert.equal(spec.openapi, '3.1.0')
    assert.ok(spec.paths['/api/health'])
    assert.ok(spec.paths['/api/worlds'])

    const llmsRes = await fetch(origin + '/llms.txt')
    assert.equal(llmsRes.status, 200)
    assert.match(llmsRes.headers.get('content-type') ?? '', /^text\/plain;\s*charset=utf-8/i)
    assert.match(await llmsRes.text(), /\/openapi\.json/)

    const worldsRes = await fetch(origin + '/api/worlds')
    assert.equal(worldsRes.status, 200)
    const worlds = (await worldsRes.json()) as { worlds: Array<{ id: string }> }
    assert.ok(worlds.worlds.length >= 8)
  })

  await t.test('/privacy and /privacy/ serve standalone plain-English Privacy Policy HTML', async () => {
    for (const path of ['/privacy', '/privacy/']) {
      const res = await fetch(origin + path, { redirect: 'manual' })
      assert.equal(res.status, 200, path + ' should return 200 directly without redirecting')
      assert.match(res.headers.get('content-type') ?? '', /text\/html/)
      const html = await res.text()
      assert.ok(html.length > 4000, path + ' must not be the 1KB SPA shell')
      assert.doesNotMatch(html, /<div id="root"><\/div>/, path + ' must not render root SPA mount')
      assert.match(html, /<title>Privacy Policy — Maelstrom<\/title>/)
      assert.match(html, /<script src="\/theme-init\.js"><\/script>/)
      assert.match(html, /Misty Step/)
      assert.match(html, /Tennessee/)
      assert.match(html, /hello@mistystep\.io/)
      assert.match(html, /Guest play/i)
      assert.match(html, /Optional sign-in/i)
      assert.match(html, /Saved decks/i)
      assert.match(html, /telemetry/i)
      assert.match(html, /href="\/terms"/)
    }
  })

  await t.test('/terms and /terms/ serve standalone plain-English Terms of Service HTML', async () => {
    for (const path of ['/terms', '/terms/']) {
      const res = await fetch(origin + path, { redirect: 'manual' })
      assert.equal(res.status, 200, path + ' should return 200 directly without redirecting')
      assert.match(res.headers.get('content-type') ?? '', /text\/html/)
      const html = await res.text()
      assert.ok(html.length > 4000, path + ' must not be the 1KB SPA shell')
      assert.doesNotMatch(html, /<div id="root"><\/div>/, path + ' must not render root SPA mount')
      assert.match(html, /<title>Terms of Service — Maelstrom<\/title>/)
      assert.match(html, /<script src="\/theme-init\.js"><\/script>/)
      assert.match(html, /Misty Step/)
      assert.match(html, /Tennessee/)
      assert.match(html, /hello@mistystep\.io/)
      assert.match(html, /Guest play/i)
      assert.match(html, /optional sign-in/i)
      assert.match(html, /saved decks/i)
      assert.match(html, /telemetry/i)
      assert.match(html, /href="\/privacy"/)
    }
  })
})
