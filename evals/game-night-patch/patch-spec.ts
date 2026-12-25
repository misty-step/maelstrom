import { BASELINE, type PatchSpec } from './patcher.ts'

export const CANDIDATE_PATCH: PatchSpec = {
  id: 'game-night-v1',
  name: 'Game-Night Patch v1',
  dawnBlastRitual: true,
  dawnCommonBurn: false,
  dawnHealthMaxCost: 3,
  dawnPowerBonus: false,
  shieldGiftCost: 2,
  lifestealGiftCost: 2,
  bloomHealthExact2: true,
  rareOutlierStatTrim: true,
  exemptSlowTimingTax: true,
  nonLethalSpark: true,
}

export { BASELINE }
