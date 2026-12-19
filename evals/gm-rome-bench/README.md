# Rome, headless

Compare one commission and the first draft pack per Game Master. [Observed results](../../docs/gm-ancient-rome-eval.md). This is a fixed case study, not a population ranking. A missing arm, an invalid file or an unpaired reading is not a win for its opponent.

From the repository root, install with `npm ci`. The control suite and replay need no accounts, database, network, artwork or Worker.

```sh
npx tsc -p evals/gm-rome-bench
node --import tsx --test evals/gm-rome-bench/bench.test.ts
node --import tsx evals/gm-rome-bench/run.mts replay /path/to/private-receipts
```

Replay rebuilds the prompts, compiles the returned rows again, deals and plays again, and checks both orders. It does not start a provider. Read `report.md` and `results.json` in the receipt directory. Keep that directory private and outside the checkout: it includes model outputs and can contain diagnostics. An incomplete report exits nonzero.

## Commissioning

**Live commands consume model capacity.** Use only independently approved subscription accounts, models and budget, with paid overage disabled. Verify the three local CLIs are signed in first. No hosted Maelstrom key, account, checkout, studio CLI or room API participates. The subprocess environment is allowlisted; the CLIs still use their own local logins. These are not hardened sandboxes for arbitrary inputs.

```sh
bench=evals/gm-rome-bench/run.mts
directory=$(mktemp -d)
node --import tsx "$bench" live "$directory" A B
# Only with explicit approval for both Neon and Helium:
node --import tsx "$bench" live "$directory" C --allow-helium
node --import tsx "$bench" judge "$directory"
```

- A: Claude Opus 5.5. B: Codex GPT-6.3 Astra. C: Antigravity Gemini 4 Neon. Medium effort. The table, schema, validator, draft policy, retry limits and player events are common. The CLIs have different system defaults. Only C has an internal delegation envelope: Neon writes up to three free-form tasks for fresh Gemini Helium processes in one round per response, then synthesizes their answers. Delegation is required at the opening. No substitute or solo fallback.
- Each label reserves a file before launch. A matching receipt reuses its output, not its model call. Changed prompts and outstanding reservations fail closed. Inspect an interrupted call separately; never delete a reservation to force another request. A fresh directory is a new experiment.
- Freeze the revision as well as seed 753. The production design prompts and rules are imported from this checkout; changing them changes the experiment. Two retries per invalid JSON/schema response. Two whole-file repair rounds with explicit slot replacements. The separate fourth plan attempt, added after observing a generic originality failure, reports a diagnostic rescue rather than an ordinary pass. It applies equally to every arm. Do not mix it into pass-at-three.
- A draft turn is one pick by each of eight seats. The evaluator is seat zero. Every pick goes through the game engine. The Game Master narrates seat zero's actual choice and receives the preceding story. These are draft turns, not duels. Surprise events cannot add cards or modify the rules.
- Each pair goes to the remaining family in both orders. Judges see anonymous printed files and histories, never costs, authors, validation records or the other reading. Score by identity after reversing order. Check evidence before interpreting a disagreement. Model judgments can be biased even when anonymous.
- Cost uses CLI-reported token counts and USD estimates, not list prices or inferred subscription charges. All calls within a commission are serial, including corrections and delegates. Report call percentiles and cumulative time per arm, not a misleading set-level distribution with one sample. Judge usage is recorded separately. A failed transport is not a zero-cost response.
