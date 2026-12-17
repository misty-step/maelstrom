import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyEdit, openStudio } from '../src/studioAgent'
import { compileFile, validatePlan } from '../src/designFile'
import { remember } from '../src/director'
import { readCall } from '../src/studioTools'
import { sheetPrompt, SHEET_COUNT } from '../src/gamemasterArt'
import { projectMaking } from '../src/procession'
import { cutFor, engraving, processes, processOf, validSpot } from '../src/printing'
import { SCHOOLS } from '../src/world'
import { premieres } from '../src/catalog'
import { plan, rows } from './designer-fixture'

const file = () => ({
  ...openStudio(['The river sings'], 41),
  plan: structuredClone(plan),
  rows: SCHOOLS.flatMap((_, i) => rows(i)),
})

test('Every print is available to the Game Master through revisions, previews, illustration and replay', () => {
  const designer = file()
  const css = readFileSync(new URL('../src/press.css', import.meta.url), 'utf8')
  for (const [process, brief] of Object.entries(processes)) {
    assert.ok(css.replaceAll(/['"]/g, '').includes('[data-print=' + process + ']'))
    const edit = { process, spot: '#9A8b3f', note: 'Carry the rhythm through the entire set.' }
    const response = readCall(
      ['revise'],
      [{ function: { name: 'revise', arguments: JSON.stringify(edit) } }],
    )
    applyEdit(designer, JSON.parse(response))
    const preview = projectMaking({ step: 0, designer })
    assert.equal(preview.process, process)
    assert.equal(preview.spot, edit.spot)
    const proof = compileFile(designer).world!
    assert.equal(processOf(JSON.parse(JSON.stringify(proof))), process)
    assert.equal(remember(proof).spot, edit.spot)
    for (let sheet = 0; sheet < SHEET_COUNT; sheet++) {
      const prompt = sheetPrompt(proof, sheet, [1])
      assert.equal(prompt.includes(brief), sheet === 0)
      assert.ok(prompt.includes(proof.design!.illustrators![sheet]))
      assert.ok(prompt.includes(edit.spot))
    }
  }
})
test('Untrusted print names and ink values cannot become presentation instructions', () => {
  const designer = file()
  for (const process of ['constructor', '__proto__', 'url(x)', 'unknown', 0, null]) {
    assert.throws(() => validatePlan({ ...plan, process }))
    assert.throws(() =>
      readCall(
        ['revise'],
        [{ function: { name: 'revise', arguments: JSON.stringify({ note: 'test', process }) } }],
      ),
    )
  }
  for (const spot of ['#123456;background:red', '#abc', 'url(x)', ' #eeeeee', 1, null]) {
    assert.equal(validSpot(spot), false)
    assert.throws(() => applyEdit(designer, { tool: 'revise', note: 'test', spot: spot as string }))
    assert.deepEqual(designer.plan, plan)
  }
})
test('Older editions inherit a repeatable print without changing stored worlds, even if game seeds repeat', () => {
  const old = file()
  old.plan.style = 'Blue ink on folded cut paper'
  const world = compileFile(old).world!
  const before = JSON.stringify(world)
  assert.equal(processOf(world), 'paper')
  assert.equal(processOf(JSON.parse(before)), 'paper')
  assert.equal(JSON.stringify(world), before)
  assert.equal(new Set(premieres.map((e) => engraving(cutFor(e.id)))).size, premieres.length)
})
