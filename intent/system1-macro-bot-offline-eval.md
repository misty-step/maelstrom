# Maelstrom Slice #3: Offline Macro-Choice System-1 Bot Eval Harness (Before Any Live Wiring)

## Why
Maelstrom's solo opponent (`stepBellBot` in `src/bell/`) runs synchronously on 5–15 micro-steps per turn. Calling a remote System-1 Decision Model on every micro-step would add 1.5–4.5s of dead stall per click, risk Worker subrequest blowups in 8-seat brackets, and might even play *worse* than `best()` if a zero-token classifier blunders combat math. Before touching `src/worker.ts` or live gameplay, prove empirically whether a macro-only System-1 selector beats or enriches the deterministic heuristic within a strict latency and cost budget.

## Experiment Design (`evals/bot-bench/`)
1. **Macro-choice seam only (zero micro-step LLM spam):** Identify high-leverage non-trivial choices (`legal.length >= 2`: mulligan, main-phase play/cast, combat attack/target decisions) while keeping `d.payment`, forced triggers, and single-option steps 100% deterministic in `src/bell/`.
2. **Real head-to-head offline benchmark (30–40 complete seeded games across curated sets):**
   - **Arm A (Control):** Existing deterministic `stepBellBot` heuristic (`best()`).
   - **Arm B (System 1 — `liquid/d1.3-ultra`):** Real OpenRouter `liquid/d1.3-ultra` choosing strictly among engine-enumerated legal macro actions.
   - **Arm C (System 1 — `google/gemini-decision-2`):** Real OpenRouter `google/gemini-decision-2` choosing strictly among engine-enumerated legal macro actions.
3. **Hard decision metrics & export:** Record win rate (with Wilson 95% CI), illegal-move rate (must be `0%` by construction), obvious-blunder count, p50/p95 ms added per turn, and `$/game`. Emit a clean reproducible JSON + Markdown summary in `evals/bot-bench/results/` ready for `research.mistystep.io` with an explicit **SHIP / HOLD / KILL** recommendation against the `<400 ms` added-per-turn bar.
4. **Zero live production churn:** Do **not** alter live `src/worker.ts`, live solo play, `simulation.ts`, or bot-vs-bot brackets in this slice. (Also fix the tiny 1-line crimson drop-cap underline spacing nit on Free Set pages ONLY if cleanly isolated, or leave it untouched — zero scope creep.)

## Verification
- Unit tests verify the legal-action enumerator enforces `0%` illegal actions and deterministic micro-step bypass.
- Real live OpenRouter eval run (no stubbed/fake scores) executes across all 3 arms and produces verifiable raw JSON logs + summary report.
- Independent blind review checks real provider receipts/metrics (honesty audit: zero mocked model scores) and verifies live `https://maelstrom.mistystep.io` remains unaffected.
