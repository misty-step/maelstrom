# Maelstrom Offline Macro-Choice System-1 Bot Eval

> **Recommendation: HOLD** — Keep deterministic stepBellBot live; Arm C (google/gemini-decision-2) shows partial parity but needs tighter macro gating or stronger gameplay edge before live wiring

**Audience & goal:** This offline study is written for Maelstrom engineers and `research.mistystep.io` readers deciding whether a zero-token System-1 decision model should replace or enrich Maelstrom's deterministic solo opponent (`stepBellBot`) on high-leverage choices — without touching live solo gameplay or exceeding the **<400 ms added per turn** responsiveness bar.

## Verdict against the <400 ms/turn bar

- Arm B (liquid/d1.3-ultra) -> HOLD: Competitive or promising signal, but blocked from live wiring: p95 tail latency 722.32ms exceeds 400ms bar; win rate 52.8% (95% CI 37.0–68.0%) does not decisively beat Control (50.0%); more obvious blunders than Control (4 vs 2).
- Arm C (google/gemini-decision-2) -> HOLD: Competitive or promising signal, but blocked from live wiring: p95 tail latency 578.19ms exceeds 400ms bar; win rate 58.3% (95% CI 42.2–72.9%) does not decisively beat Control (50.0%); more obvious blunders than Control (6 vs 2).

## Head-to-head results (36 mirrored seeded games per arm)

Every arm played the exact same **36 complete seeded games** (18 mirrored play/draw pairs across 6 curated Free Sets) against the fixed deterministic `stepBellBot` opponent. Mirroring guarantees exact 50/50 deck-strength and play/draw symmetry (Control vs Control finishes at exact **50.0%**).

| Arm | Win rate | Wilson 95% CI | Paired delta vs Control | Illegal moves | Obvious blunders | Added ms/bot-turn (p50 / p95) | $/game |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Arm A** · Control (stepBellBot) | **50.0%** (18W-18L-0D) | 34.5%–65.5% | baseline | 0.0% (0) | 2 (0.06/g) | 0 ms / 0 ms | $0.00000 |
| **Arm B** · System 1 · liquid/d1.3-ultra | **52.8%** (19W-17L-0D) | 37.0%–68.0% | +2.8pp (5↑ / 4↓, p=1.000) | 0.0% (0) | 4 (0.11/g) | 250 ms / 722 ms | $0.00089 |
| **Arm C** · System 1 · google/gemini-decision-2 | **58.3%** (21W-15L-0D) | 42.2%–72.9% | +8.3pp (5↑ / 2↓, p=0.453) | 0.0% (0) | 6 (0.17/g) | 221 ms / 578 ms | $0.00168 |

## Macro-choice seam & latency breakdown

Only non-trivial strategic forks (`legal.length >= 2`: opening mulligan, main-phase casts/targets after deterministic land drops, instant responses, and 1-shot macro combat attack/block plans) call System 1. All `d.payment` mana taps, forced `d.pending` triggers, legend/damage micro-steps, single-option steps, auto land drops, and incremental combat toggles stay 100% deterministic in `src/bell/`.

| Arm | Total engine steps | Macro decisions | Deterministic bypasses (rate) | Live API calls (fallbacks) | Per-call ms (p50 / p95) | Active-call turn ms (p50 / p95) | Total added s/game (mean) | Total spend |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Arm A** (deterministic) | 1499 | 519 | 629 (54.8%) | 0 (0) | 0 ms / 0 ms | 0 ms / 0 ms | 0.00 s | $0.00000 |
| **Arm B** (liquid/d1.3-ultra) | 1696 | 608 | 693 (53.3%) | 608 (0) | 238 ms / 286 ms | 250 ms / 705 ms | 4.15 s | $0.03208 |
| **Arm C** (google/gemini-decision-2) | 1417 | 503 | 579 (53.5%) | 503 (0) | 159 ms / 353 ms | 248 ms / 560 ms | 2.62 s | $0.06034 |

## Per-set breakdown (all 6 curated sets)

| Curated set | Games/arm | Control (A) | liquid/d1.3-ultra (B) | gemini-decision-2 (C) | Blunders (A / B / C) |
| --- | --- | --- | --- | --- | --- |
| Crossing the Rubicon | 6 | 50.0% | 50.0% (+0.0pp) | 50.0% (+0.0pp) | 0 / 0 / 1 |
| Under the Eternal Sky | 6 | 50.0% | 50.0% (+0.0pp) | 83.3% (+33.3pp) | 0 / 1 / 1 |
| The Copper Canopy | 6 | 50.0% | 66.7% (+16.7pp) | 50.0% (+0.0pp) | 0 / 0 / 1 |
| Saltglass Reach | 6 | 50.0% | 33.3% (-16.7pp) | 50.0% (+0.0pp) | 2 / 0 / 1 |
| Sunken Cadence | 6 | 50.0% | 50.0% (+0.0pp) | 66.7% (+16.7pp) | 0 / 2 / 2 |
| The Mirror-Steeped Drift | 6 | 50.0% | 66.7% (+16.7pp) | 50.0% (+0.0pp) | 0 / 1 / 0 |

## Deterministic obvious-blunder taxonomy

All three arms are audited by the exact same six objective engine-state blunder checks (zero subjective LLM grading):

| Blunder type | Arm A (Control) | Arm B (liquid/d1.3-ultra) | Arm C (gemini-decision-2) |
| --- | --- | --- | --- |
| Missed guaranteed lethal attack | 0 | 0 | 1 |
| Missed lethal direct-damage spell | 0 | 0 | 0 |
| Failed to block lethal combat damage | 1 | 0 | 0 |
| Suicidal 0-for-1 attack into larger blocker | 1 | 3 | 3 |
| Passed Second main with castable creature & no instants | 0 | 0 | 0 |
| Kept 0/7-land hand or mulliganed balanced 3–4 land hand | 0 | 1 | 2 |

## Notable game divergences & blunder examples

### Arm B (liquid/d1.3-ultra)
- **Flipped losses into wins (5 total):** `g04-second` in *Under the Eternal Sky* (TA vs EA, won on turn 16 at 14 life); `g09-first` in *Sunken Cadence* (EB vs ET, won on turn 15 at 11 life)
- **Flipped wins into losses (4 total):** `g10-second` in *Sunken Cadence* (ET vs EB, lost on turn 33); `g19-first` in *Saltglass Reach* (BA vs ET, lost on turn 12)
- **Sample logged blunder:** `g04-second` (*Under the Eternal Sky*, T0 Opening): Mulliganed a balanced 4-land hand with on-color early play(s).

### Arm C (google/gemini-decision-2)
- **Flipped losses into wins (5 total):** `g04-second` in *Under the Eternal Sky* (TA vs EA, won on turn 14 at 13 life); `g09-first` in *Sunken Cadence* (EB vs ET, won on turn 15 at 11 life)
- **Flipped wins into losses (2 total):** `g10-second` in *Sunken Cadence* (ET vs EB, lost on turn 17); `g29-first` in *The Copper Canopy* (BA vs TB, lost on turn 18)
- **Sample logged blunder:** `g04-second` (*Under the Eternal Sky*, T0 Opening): Mulliganed a balanced 4-land hand with on-color early play(s).

## Provider receipt & honesty audit

- **Live OpenRouter Decisions calls recorded:** 1111 (unique request IDs: 1111)
- **Zero output tokens verified (`output_tokens === 0` on every call):** YES
- **Served models observed:** Arm B = `liquid/d1.3-ultra-20261130` (Liquid); Arm C = `google/gemini-decision-2-20261215` (Google, Google AI Studio)
- **Total fallback calls:** 0
- **Total recorded OpenRouter spend:** $0.09242
- **Seed & raw-log digest:** seed `20261220`, `raw-games.json` SHA-256 `35f59fe71c9bceaf21a262501067a514a18d40556529593735a022b4fbcf1676`
- **Live production impact:** Zero edits to `src/worker.ts`, `src/simulation.ts`, or `src/bell/*`; live `https://maelstrom.mistystep.io` untouched.

## Reproducing & auditing

```sh
# Verify offline receipts, zero-mock invariants, Wilson CIs, and Arm A exact replay (no credentials needed):
node --import tsx evals/bot-bench/run.mts audit evals/bot-bench/results

# Run unit tests (0% illegal move invariant, deterministic micro-step bypass, blunder mutations):
node --import tsx --test evals/bot-bench/bench.test.ts

# Re-run live 3-arm OpenRouter benchmark (requires OPENROUTER_DECISIONS_API_KEY):
node --import tsx evals/bot-bench/run.mts live --games 36 --out evals/bot-bench/results
```
