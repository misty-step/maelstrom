import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

// Substitute only in the bundler's in-memory input. Production files stay untouched.
const changes = [
  ['mechanic', 'gain 3 life', 'gain 4 life'],
  ['duel', 'life(duel, side, 3, side.id)', 'life(duel, side, 2, side.id)'],
  ['mechanic', 'side.life <= foe.life', 'side.life < foe.life'],
  ['duel', "triggerWorld(duel, 'answer', caster)", "triggerWorld(duel, 'spell', caster)"],
  ['duel', 'side.mechanicUsed = true', 'side.mechanicUsed = false'],
  ['duel', 'if (battle.edition === 2) return card.cost', 'if (battle.edition === 2) return card.cost+1'],
  ['duel', '[battle.foe.id, ...battle.foe.units', '[battle.you.id, ...battle.foe.units'],
  ['duel', 'growth(duel, side, u, 1)', 'growth(duel, side, u, 2)'],
]
for (const [file, original, edit] of changes) {
  let loaded = false
  const bundle = await build({
    entryPoints: ['oracles.ts'],
    platform: 'node',
    bundle: true,
    format: 'cjs',
    write: false,
    plugins: [
      {
        name: 'substitute',
        setup(b) {
          b.onLoad({ filter: new RegExp('/src/' + file + '[.]ts$') }, ({ path }) => {
            const source = readFileSync(path, 'utf8')
            assert.equal(source.split(original).length, 2)
            loaded = true
            return { contents: source.replace(original, edit), loader: 'ts' }
          })
        },
      },
    ],
  })
  assert(loaded)
  const { createRequire } = await import('node:module')
  const mod = { exports: {} }
  new Function('module', 'require', bundle.outputFiles[0].text)(mod, createRequire(import.meta.url))
  let caught = 0
  try {
    const { ledger, specimens } = mod.exports.run()
    caught =
      ledger.filter((r) => !r.ok).length + specimens.filter((r) => r.checks.some((c) => !c.ok)).length
  } catch (e) {
    if (!/You cannot play|Choose a valid target/.test(e.message)) throw e
    caught = 'expected legal action refused'
  }
  console.log(original, caught)
  assert(caught)
}
