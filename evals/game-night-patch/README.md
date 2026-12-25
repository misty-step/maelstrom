# Maelstrom Edition-2 · Game-Night Balance Patch Evaluation

Paired headless simulation study building directly on Wave 1's 147,456-duel Blood × Maelstrom Darwin sweep (`evals/blood-maelstrom-darwin`, 384/384 parity).

## Pre-Registered Tries

1. **Try 1 — Pilot Calibration (`pilot.ts`, 8,192 duels across 4 variants):** Compared Live Edition 2 against 3 candidate balance patches (`Patch A`, `Patch B`, `Patch C`) across 16 stratified mechanics (8 pods/mechanic) to test whether Dawn could reach 50% without overshooting or starving Tide.
   - *Result:* `Patch C` (`Shield: 2 → 1`) over-buffed Dawn to 52.31% and dragged Tide to 45.85% (spread 6.46%). **`Patch B`** converged 4 of 5 schools inside `[50.10%, 50.93%]` (spread `7.14% → 2.89%`) while slashing unblockable `spark` trigger-lethals `32.03% → 0.00%`. Selected `Patch B` as **Game-Night Patch v1**.
2. **Try 2 — Full Paired Verification (`run.ts`, 30,720 paired duels):** Ran 15,360 Live Edition 2 vs 15,360 Game-Night Patch v1 duels across all 48 stratified `(timing × condition)` cells (exact 12 mechanics per reward: `draw`, `mend`, `spark`, `drain`), with 16 independent 8-seat draft pods per mechanic (12,288 equal-bot paired duels) plus 4 independent pods per mechanic of seat-reversed Strong-vs-Novice skill duels (3,072 skill duels per variant). All confidence intervals use independent draft-pod cluster SE (`±1.96 × draftSE`).

## Surgical Candidate Patch (`candidate-patch.diff`)

Only **3 files, 6 hunks** against Maelstrom's live Edition-2 engine:
1. **`src/world.ts` (Dawn Deficit + Bloom Curve Symmetry + `art=13/14` Outlier Trim):**
   - Replace Dawn's Legendary Ritual (`schools.Dawn.spells[6]`, `art=22`) from `'heal'` → `'blast'` (giving Dawn an actual board-wipe Reckoning alongside Ember/Tide instead of a duplicate lifegain spell).
   - Give Dawn `+1 health` on `cost <= 3` creatures (offsetting Dawn's uniquely expensive `Shield:2` / `Lifesteal:2` keyword tax) while narrowing Bloom's early bonus from `cost <= 2` (5 slots) to `cost === 2` (exact mirror of Ember's `cost === 2`).
   - Trim the `rare` stat bonus on `art=13` (on-entry lifegain) and `art=14` (on-death draw 2) from `2 → 1`.
2. **`src/designSet.ts` (Slow-Timing Signature Tax Exemption):**
   - Exempt `second`, `answer`, and `spell` from the `−1 power` signature tax on `cost >= 3` creatures so signature cards stop acting as net draft traps on low-frequency timings.
3. **`src/duel.ts` (Non-Lethal `spark` Floor at 1 Life):**
   - World `spark` (`2 dmg`) and signature `spark` (`1 dmg`) deal full damage down to a minimum of 1 life (`Math.min(dmg, Math.max(0, foe.life - 1))`) and sync `worldDamage()` for bot combat forecasting. Triggers still race the opponent down from 20→1, while blockers and spells decide the killing blow.

## Verified Before vs After Results (30,720 Paired Duels)

| Metric | Live Edition 2 | Game-Night Patch v1 | Delta |
|---|---:|---:|---:|
| **School Spread (Non-Mirror Deck)** | 4.14% | **1.96%** | **−2.19%** |
| **School Spread (Per-Card Wave-1 Metric)** | 3.08% | **1.46%** | **−1.62%** |
| **Dawn Non-Mirror Win Rate** | 48.04% ± 1.29% | **49.74% ± 1.27%** | **+1.70%** |
| **Bloom Non-Mirror Win Rate** | 52.19% ± 1.24% | **51.43% ± 1.32%** | **−0.76%** |
| **Slow-Timing Signature Delta (`second`/`answer`/`spell`)** | −0.52% ± 0.74% | **+1.27% ± 0.84%** | **+1.79%** |
| **Unblockable `spark` Trigger-Lethals** | 23.44% ± 2.83% | **0.00% ± 0.00%** | **−23.44%** |
| **First-Seat Parity (Global)** | 46.21% ± 0.95% | **46.40% ± 0.87%** | +0.19% |
| **Skill Separation (Strong vs Novice)** | 78.22% ± 1.49% | **79.88% ± 1.58%** | **+1.66%** |
| **Comeback Rate (≥ 6 Life Deficit)** | 34.40% ± 1.05% | **35.54% ± 1.04%** | **+1.14%** |
| **Card-Slot Spread (`n ≥ 400`)** | 9.19% (45.1%–54.3%) | **5.18% (47.5%–52.6%)** | **−4.01%** |

## Reproduce

```bash
bun run evals/game-night-patch/run.ts
```

Interactive Studio & Foil Lab: [`docs/labs/maelstrom-foil-patch-studio.html`](../../docs/labs/maelstrom-foil-patch-studio.html).
