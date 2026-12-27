# Offline macro-choice bot comparison

1. **Macro-choice seam only (zero micro-step LLM spam):** Identify high-leverage non-trivial choices (`legal.length >= 2`: mulligan, main-phase play/cast, combat attack/target decisions) while keeping `d.payment`, forced triggers, and single-option steps 100% deterministic in `src/bell/`.
2. **Real head-to-head offline benchmark (30–40 complete seeded games across curated sets):** **Arm A (Control):** Existing deterministic `stepBellBot` heuristic (`best()`). **Arm B (System 1 — `liquid/d1.3-ultra`):** Real OpenRouter `liquid/d1.3-ultra` choosing strictly among engine-enumerated legal macro actions. **Arm C (System 1 — `google/gemini-decision-2`):** Real OpenRouter `google/gemini-decision-2` choosing strictly among engine-enumerated legal macro actions.
3. **Hard decision metrics & export:** Record win rate (with Wilson 95% CI), illegal-move rate (must be `0%` by construction), obvious-blunder count, p50/p95 ms added per turn, and `$/game`. Emit a clean reproducible JSON + Markdown summary in `evals/bot-bench/results/` ready for `research.mistystep.io` with an explicit **SHIP / HOLD / KILL** recommendation against the `<400 ms` added-per-turn bar.
4. Keep this experiment entirely offline in `evals/bot-bench/`. Leave live solo play, the Worker, simulation.ts and bot brackets independent of these models. Synchronous bots take 5–15 micro-steps per turn. Per-step remote decisions risk 1.5–4.5 seconds of delay, excess subrequests in eight-seat brackets and combat blunders.

## Verification

- Unit tests verify the legal-action enumerator enforces `0%` illegal actions and deterministic micro-step bypass.
- Real live OpenRouter eval run (no stubbed/fake scores) executes across all 3 arms and produces verifiable raw JSON logs + summary report.
- Independent blind review checks real provider receipts/metrics (honesty audit: zero mocked model scores) and verifies live `https://maelstrom.mistystep.io` remains unaffected.
