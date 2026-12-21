# Better Auth Parity Check & Model Currency Audit

Confirm and complete Maelstrom's Better Auth parity (repo already declares `better-auth`, `@better-auth/passkey`, and `@better-auth/api-key` — verify end-to-end flows with zero legacy auth gaps) and eliminate every retired model reference anywhere in `maelstrom`.

## Outcomes

1. **Better Auth Parity Confirmation & Hardening**
   - Verify passwordless sign-in (email link / passkey / API key), session persistence, account linkage, and sign-out work end to end against real bindings/D1 migrations with zero competing legacy auth plumbing.
   - Fix any incomplete wiring, edge cases, or broken redirect/origin handling discovered during the audit.
   - Confirm universal theme rule: default to OS `prefers-color-scheme`, react live to system theme changes, and verify crisp contrast in **both Light and Dark themes** across sign-in modals, account chrome, and live gameplay (`1280px+` and `390px`).

2. **Model Currency Audit (Retire `opus-5-5` Everywhere)**
   - Known hits to update right away: `evals/gm-rome-bench/cli.ts` (`claude/opus-5-5`) and `evals/gm-rome-bench/bench.test.ts` (`claude-opus-5-5`) — replace with approved roster models (e.g., `claude-sonnet-5-6` / `opus-5-6` as appropriate for the benchmark arm).
   - Audit the **entire repository** (source, workers, scripts, evals, tests, docs, configs) for any other retired models (`opus-5.5`, `opus-5-5`, `fable-5`, `gpt-5.6`, `haiku`, bare `sonnet` alias) and update all live/executable references cleanly.

## Verification & Done Criteria
- `npm run typecheck`, `npm test`, and `npm run build` pass on the Boat worker.
- Repo-wide grep confirms zero remaining executable references to `opus-5-5`, `opus-5.5`, `fable-5`, `gpt-5.6`, or `haiku`.
- Capture and inspect real screenshots of auth flow and main UI in **both Light and Dark themes** on desktop (`1280px+`) and mobile (`390px`).
- Require an independent blind reviewer with fresh context before merging/releasing.
