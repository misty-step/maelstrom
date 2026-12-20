# Maelstrom Offline Macro-Choice System-1 Bot Eval (`evals/bot-bench/`)

Empirical head-to-head offline benchmark comparing Maelstrom's deterministic `stepBellBot` heuristic (`best()`) against two real OpenRouter System-1 Decision Models (`output_tokens = 0`) wired strictly to high-leverage macro choices — with zero changes to live `src/worker.ts`, live solo play, `src/simulation.ts`, or `src/bell/*`.

## Design

- **Macro-choice seam (`seam.ts`):** Only non-trivial strategic decisions (`legal.length >= 2`: opening mulligan, main-phase play/cast/target decisions after free land drops, instant responses, and one-shot macro combat attack/block formations) are sent to System 1. Every `d.payment` mana-tap plan, forced `d.pending` trigger, `d.choice`/`d.legend`/`d.assigning`/`Cleanup` step, opening bottoming, single-option step, auto land drop, and mid-selection combat toggle stays 100% deterministic in `src/bell/`.
- **0% illegal moves by construction:** Every candidate is enumerated from live `decision(g)` moves (and dry-run verified on a cloned `Game` for combat formations) and executed strictly through engine-validated `decision(g)` indices.
- **Mirrored 36-game seeded schedule (`runner.ts`):** 6 curated Free Sets from `src/published.json` × 3 drafted deck pairings × 2 mirrored seat-control games = **36 complete seeded games per arm** against the fixed deterministic `stepBellBot` opponent.
  - **Arm A (Control):** Deterministic `stepBellBot` (`best()`), guaranteed exact 50.0% win rate on mirrored pairs.
  - **Arm B:** Live OpenRouter `liquid/d1.3-ultra` via `POST /api/alpha/decisions`.
  - **Arm C:** Live OpenRouter `google/gemini-decision-2` via `POST /api/alpha/decisions`.
- **Pre-committed verdict (`stats.ts`):** Evaluates **SHIP / HOLD / KILL** against the `<400 ms` added-per-turn latency bar, Wilson 95% CI, paired win delta, 0% illegal-move invariant, deterministic six-rule obvious-blunder count, and `$/game`.

## Commands

```sh
# Typecheck eval harness
npx tsc -p evals/bot-bench

# Run unit tests (0% illegal actions, deterministic micro-step bypass, blunder mutations, receipt auditor)
node --import tsx --test evals/bot-bench/bench.test.ts

# Audit saved results offline (re-verifies stats, SHA-256, OpenRouter gen-dec-* receipts, and exact Arm A replay)
node --import tsx evals/bot-bench/run.mts audit evals/bot-bench/results

# Execute a fresh live 3-arm OpenRouter benchmark (requires OPENROUTER_DECISIONS_API_KEY)
node --import tsx evals/bot-bench/run.mts live --games 36 --out evals/bot-bench/results
```

## Outputs

- [`results/summary.md`](results/summary.md) — Human-readable Research summary and explicit **SHIP / HOLD / KILL** recommendation.
- [`results/summary.json`](results/summary.json) — Structured JSON ready for `research.mistystep.io`.
- [`results/raw-games.json`](results/raw-games.json) — Full per-game and per-decision logs with verifiable OpenRouter provider receipts (`requestId`, `servedModel`, `provider`, `inputTokens`, `outputTokens`, `costUsd`, `latencyMs`, `probabilities`).
