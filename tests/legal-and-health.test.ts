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
    for (const path of ['/', '/sets', '/sets/crossing-the-rubicon', '/how-to-play', '/sign-in', '/settings']) {
      const res = await fetch(origin + path)
      assert.equal(res.status, 200, path)
      assert.match(await res.text(), /id="root"/, path)
    }
    const misses = ['/nope-xyz', '/sets/nope', '/how-to-play/nope', '/assets/nope.js', '/nope.png', '/.env']
    for (const path of [...misses, '/sitemap.xml']) {
      const res = await fetch(origin + path, { headers: { 'If-None-Match': '*' } })
      assert.equal(res.status, 404, path)
      assert.match(res.headers.get('content-type') ?? '', /text\/html/, path)
      assert.match(await res.text(), /id="root"/, path)
    }
    const table = await fetch(origin + '/api/tables/ZZZZZZ')
    assert.equal(table.status, 404)
    assert.match(table.headers.get('content-type') ?? '', /application\/json/)
  })

  await t.test('/api/health reports real semver version and commit sha', async () => {
    const res = await fetch(origin + '/api/health')
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type') ?? '', /application\/json/)
    const data = (await res.json()) as {
      ok: boolean
      version: string
      sha: string
      signIn: { on: boolean; email: boolean }
    }
    assert.equal(data.ok, true)
    assert.equal(data.version, pkg.version)
    assert.match(data.version, /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/)
    assert.equal(data.sha, testSha)
    assert.equal(typeof data.signIn?.on, 'boolean')
    assert.equal(typeof data.signIn?.email, 'boolean')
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
