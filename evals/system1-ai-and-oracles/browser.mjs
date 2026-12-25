import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { writeFileSync, readFileSync } from 'node:fs'
const html = readFileSync('studio.html', 'utf8')
const url = pathToFileURL(resolve('studio.html')).href
const chrome = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-background-networking'],
})
const issues = [],
  checks = []
const symbol = /[\p{Extended_Pictographic}\p{Co}\uFE0F\u20e3\u{1F1E6}-\u{1F1FF}]/u
try {
  assert.equal(symbol.test(html), false)
  for (const width of [1440, 390])
    for (const dark of [false, true]) {
      const key = width + (dark ? '-obsidian' : '-paper')
      const p = await chrome.newPage({
        viewport: { width, height: width === 390 ? 844 : 980 },
        colorScheme: dark ? 'dark' : 'light',
        isMobile: width === 390,
        hasTouch: width === 390,
      })
      p.on('console', (msg) => {
        if (msg.type() === 'error') issues.push(msg.text())
      })
      p.on('pageerror', (error) => issues.push(error.message))
      p.on('request', (req) => {
        if (req.url() !== url && !req.url().startsWith('data:')) issues.push(req.url())
      })
      await p.route(/^https?:/, (r) => r.abort())
      p.setDefaultTimeout(3000)
      await p.goto(url)
      await p.evaluate(() => document.fonts.ready)
      async function verify(label, screen = false) {
        const bad = await p.evaluate(() =>
          Array.from(document.querySelectorAll('body,*'))
            .filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth)
            .map((e) => [e.tagName, e.id, e.className, e.scrollWidth, e.clientWidth])
            .slice(0, 8),
        )
        if (bad.length) issues.push([key, label, bad])
        const match = (await p.locator('body').innerText()).match(symbol)
        if (match) issues.push([key, label, 'symbol', match[0]])
        if (screen) await p.screenshot({ path: '.local/' + key + '-' + label + '.png', fullPage: true })
        checks.push([key, label])
      }
      const click = (s) => p.locator(s).first().click()
      const choose = (s, index) => p.selectOption(s, { index })
      await verify('report', true)
      assert.equal(await p.locator('.fold[open]').count(), 0)
      assert.equal(await p.locator('#winChart .win').count(), 3)
      await click('#setFold > summary')
      assert((await p.locator('.example').count()) >= 3)
      await verify('setExamples')
      await click('#setFold > summary')
      await click('#auditFold > summary')
      await verify('ledger', true)
      assert.equal(await p.locator('.row').count(), 8)
      assert.equal(await p.locator('html').evaluate((el) => el.classList.contains('dark')), dark)
      await click('#theme')
      await click('#theme')
      await choose('#scope', 5)
      await p.fill('#query', 'Wickwing')
      assert.equal(await p.locator('.row').count(), 1)
      assert.match(await p.locator('#evidence').innerText(), /Kindle/)
      await click('#evidence summary')
      await verify('setRecord')
      await click('#clear')
      await choose('#scope', 1)
      assert.equal(await p.locator('.row').count(), 4)
      for (let i = 0; i < 4; i++) {
        await click('[data-index="' + i + '"]')
        await verify('issue' + i)
      }
      await choose('#timing', 2)
      await choose('#condition', 3)
      await choose('#reward', 4)
      assert.equal(await p.locator('.row').count(), 1)
      await click('#evidence summary')
      await verify('detail')
      await click('#clear')
      await choose('#scope', 2)
      for (let i = 0; i < 24; i++) {
        await verify('page' + i)
        if (i < 23) await click('#next')
      }
      await click('#prev')
      await choose('#scope', 3)
      await verify('specimens')
      await choose('#scope', 4)
      await verify('failures')
      await click('#clear')
      await p.fill('#query', 'Wick Gale')
      assert.equal(await p.locator('.row').count(), 2)
      await p.fill('#query', 'nonsense')
      await verify('empty')
      await click('#clear')
      await click('#auditFold > summary')
      await click('#moveFold > summary')
      for (let i = 0; i < 4; i++) {
        await choose('#scene', i)
        await verify('scene' + i, i === 0)
        if (!i) {
          await click('#board summary')
          await verify('cardShare')
        }
        const snapshot = () => p.locator('#choices').innerText()
        const first = await snapshot()
        for (const slider of await p.locator('input[type=range]').all()) await slider.press('Home')
        assert.notEqual(await snapshot(), first)
        await click('#resetWeights')
        assert.equal(await snapshot(), first)
        await click('.action')
        await verify('after' + i)
        await click('#undo')
        assert.equal(await snapshot(), first)
        await click('#play')
        await click('#restart')
      }
      await click('#moveFold > summary')
      await click('#resultsFold > summary')
      await verify('standings', true)
      await p.locator('#standings details').evaluateAll((ds) => ds.forEach((d) => (d.open = true)))
      await verify('matches')
      await p.close()
      console.log(key, issues.length)
    }
  const report = {
    chrome: chrome.version(),
    views: checks.length,
    matrices: ['1440-paper', '1440-obsidian', '390-paper', '390-obsidian'],
    states: checks.slice(0, checks.length / 4).map((c) => c[1]),
    issues,
  }
  console.log(JSON.stringify(report).slice(0, 1500))
  assert.equal(issues.length, 0)
  writeFileSync('chrome.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await chrome.close()
}
