import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

export interface PatchSpec {
  id: string
  name: string
  dawnBlastRitual: boolean          // schools.Dawn.spells[6]: 'heal' -> 'blast'
  dawnCommonBurn: boolean           // schools.Dawn.spells[1]: 'heal' -> 'burn'
  dawnHealthMaxCost: number         // 0 = none, 2 = cost<=2, 3 = cost<=3
  dawnPowerBonus: boolean           // +1 power on Dawn cost >= 4
  shieldGiftCost: number            // live = 2, patched = 1
  lifestealGiftCost: number         // live = 2, patched = 1
  bloomHealthExact2: boolean        // live = cost<=2, patched = cost===2
  rareOutlierStatTrim: boolean      // art===13 || art===14 rare bonus 2 -> 1
  exemptSlowTimingTax: boolean      // second, answer, spell keep full power
  nonLethalSpark: boolean           // world & signature spark cannot drop foe below 1 life
}

export const BASELINE: PatchSpec = {
  id: 'baseline',
  name: 'Live Edition 2',
  dawnBlastRitual: false,
  dawnCommonBurn: false,
  dawnHealthMaxCost: 0,
  dawnPowerBonus: false,
  shieldGiftCost: 2,
  lifestealGiftCost: 2,
  bloomHealthExact2: false,
  rareOutlierStatTrim: false,
  exemptSlowTimingTax: false,
  nonLethalSpark: false,
}

function replaceExact(src: string, target: string, replacement: string, label: string): string {
  if (!src.includes(target)) {
    throw new Error(`Patch target not found for ${label}:\n${target}`)
  }
  return src.replace(target, replacement)
}

export function materializePatchedEngine(srcDir: string, outDir: string, spec: PatchSpec) {
  mkdirSync(outDir, { recursive: true })

  // Copy/patch only the 4 modules that interact, pointing all other imports back to srcDir
  const relSrc = (file: string) => resolve(srcDir, file)

  // 1. world.ts
  let world = readFileSync(join(srcDir, 'world.ts'), 'utf8')
  world = world.replaceAll("from './", `from '${resolve(srcDir)}/`)
  world = world.replaceAll("import('./", `import('${resolve(srcDir)}/`)

  if (spec.dawnBlastRitual || spec.dawnCommonBurn) {
    const s1 = spec.dawnCommonBurn ? 'burn' : 'heal'
    const s6 = spec.dawnBlastRitual ? 'blast' : 'heal'
    world = replaceExact(
      world,
      `spells: ['burn', 'heal', 'grow', 'rally', 'draw', 'rally', 'heal'],`,
      `spells: ['burn', '${s1}', 'grow', 'rally', 'draw', 'rally', '${s6}'],`,
      'Dawn spells',
    )
  }
  if (spec.shieldGiftCost !== 2) {
    world = replaceExact(world, `  Shield: 2,`, `  Shield: ${spec.shieldGiftCost},`, 'giftCost.Shield')
  }
  if (spec.lifestealGiftCost !== 2) {
    world = replaceExact(world, `  Lifesteal: 2,`, `  Lifesteal: ${spec.lifestealGiftCost},`, 'giftCost.Lifesteal')
  }
  if (spec.rareOutlierStatTrim) {
    world = replaceExact(
      world,
      `  const bonus = rarity === 'mythic' ? 3 : rarity === 'rare' ? 2 : rarity === 'uncommon' ? 1 : 0`,
      `  const bonus = rarity === 'mythic' ? 3 : rarity === 'rare' ? (art === 13 || art === 14 ? 1 : 2) : rarity === 'uncommon' ? 1 : 0`,
      'rareOutlierStatTrim',
    )
  }
  if (spec.dawnPowerBonus) {
    world = replaceExact(
      world,
      `      : school === 'Tide' && cost > 2 && keyword === 'Flying' && art !== 2 && art !== 10
        ? Math.max(1, base - 1)
        : base`,
      `      : school === 'Tide' && cost > 2 && keyword === 'Flying' && art !== 2 && art !== 10
        ? Math.max(1, base - 1)
        : school === 'Dawn' && cost >= 4
          ? base + 1
          : base`,
      'dawnPowerBonus',
    )
  }
  if (spec.bloomHealthExact2 || spec.dawnHealthMaxCost > 0) {
    const bloomExpr = spec.bloomHealthExact2
      ? `(school === 'Bloom' && cost === 2 ? 1 : 0)`
      : `(school === 'Bloom' && cost <= 2 ? 1 : 0)`
    const dawnExpr =
      spec.dawnHealthMaxCost > 0 ? ` + (school === 'Dawn' && cost <= ${spec.dawnHealthMaxCost} ? 1 : 0)` : ''
    world = replaceExact(
      world,
      `  const health = total - base + (school === 'Bloom' && cost <= 2 ? 1 : 0)`,
      `  const health = total - base + ${bloomExpr}${dawnExpr}`,
      'bloom/dawn health',
    )
  }
  writeFileSync(join(outDir, 'world.ts'), world)

  // 2. designSet.ts
  let designSet = readFileSync(join(srcDir, 'designSet.ts'), 'utf8')
  designSet = designSet.replaceAll("from './world'", `from './world.ts'`)
  designSet = designSet.replaceAll("from './", `from '${resolve(srcDir)}/`)
  if (spec.exemptSlowTimingTax) {
    designSet = replaceExact(
      designSet,
      `      // Trade one point of printed power on larger bodies for repeatable value.
      const power = c.cost >= 3 && c.power >= 2 ? c.power - 1 : c.power`,
      `      // Trade one point of printed power on larger bodies for repeatable value,
      // exempting slow timings (second, answer, spell) where the tax was a draft trap.
      const slowTiming = mechanic.timing === 'second' || mechanic.timing === 'answer' || mechanic.timing === 'spell'
      const power = !slowTiming && c.cost >= 3 && c.power >= 2 ? c.power - 1 : c.power`,
      'exemptSlowTimingTax',
    )
  }
  writeFileSync(join(outDir, 'designSet.ts'), designSet)

  // 3. duel.ts
  let duel = readFileSync(join(srcDir, 'duel.ts'), 'utf8')
  duel = duel.replaceAll("from './world'", `from './world.ts'`)
  duel = duel.replaceAll("from './", `from '${resolve(srcDir)}/`)
  if (spec.nonLethalSpark) {
    // Update worldDamage so bot accurately models non-lethal spark (only drain can kill directly)
    duel = replaceExact(
      duel,
      `export function worldDamage({ mechanic: m, you }: BattleView) {
  return (
    (m?.reward === 'spark' ? 2 : m?.reward === 'drain' ? 1 : 0) +
    you.units.filter((u) => u.card.signature === 'spark').length
  )
}`,
      `export function worldDamage({ mechanic: m, you, foe }: BattleView) {
  const sparkTotal =
    (m?.reward === 'spark' ? 2 : 0) + you.units.filter((u) => u.card.signature === 'spark').length
  const sparkApplied = Math.min(sparkTotal, Math.max(0, foe.life - 1))
  return sparkApplied + (m?.reward === 'drain' ? 1 : 0)
}`,
      'worldDamage nonLethalSpark',
    )
    duel = replaceExact(
      duel,
      `      case 'spark':
        emit(duel, side, 'trigger', { text: label + ' deals 2 damage to ' + foe.name + '.' })
        life(duel, foe, -2, side.id)
        break`,
      `      case 'spark': {
        const dealt = Math.min(2, Math.max(0, foe.life - 1))
        if (dealt > 0) {
          emit(duel, side, 'trigger', { text: label + ' deals ' + dealt + ' damage to ' + foe.name + '.' })
          life(duel, foe, -dealt, side.id)
        }
        break
      }`,
      'triggerWorld reward spark',
    )
    duel = replaceExact(
      duel,
      `        case 'spark':
          emit(duel, side, 'trigger', {
            ...source,
            target: foe.id,
            text: title + ' deals 1 damage to ' + foe.name + '.',
          })
          life(duel, foe, -1, u.id)
          if (u.card.keyword === 'Lifesteal') life(duel, side, 1, u.id)
          break`,
      `        case 'spark': {
          const dealt = Math.min(1, Math.max(0, foe.life - 1))
          if (dealt > 0) {
            emit(duel, side, 'trigger', {
              ...source,
              target: foe.id,
              text: title + ' deals 1 damage to ' + foe.name + '.',
            })
            life(duel, foe, -dealt, u.id)
            if (u.card.keyword === 'Lifesteal') life(duel, side, 1, u.id)
          }
          break
        }`,
      'triggerWorld signature spark',
    )
  }
  writeFileSync(join(outDir, 'duel.ts'), duel)

  // 4. strategy.ts (imports patched duel.ts so bot uses updated worldDamage & combatBonus)
  let strategy = readFileSync(join(srcDir, 'strategy.ts'), 'utf8')
  strategy = strategy.replaceAll("from './duel'", `from './duel.ts'`)
  strategy = strategy.replaceAll("from './world'", `from './world.ts'`)
  strategy = strategy.replaceAll("from './", `from '${resolve(srcDir)}/`)
  writeFileSync(join(outDir, 'strategy.ts'), strategy)
}
