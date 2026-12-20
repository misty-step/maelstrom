# Changelog

## v0.4.0 · 2026-12-20

- Remove Draft Night coaching completely from Maelstrom (`DraftCoach` inline UI and `G` shortcut in Draft Night, `/coaching-check` route and page, `POST /api/rooms/:code/coach`, `GET /api/coaching-check`, `POST /api/coaching-check/live`, coaching prompt/LLM modules `src/draftCoaching.ts`, `src/draftCoachLive.ts`, `src/romeCoachingProof.ts`, `src/romeGroundedSnapshot.json`, `evals/gm-rome-bench/coaching-eval.mts`, `tests/draft-coaching.test.ts`, and `intent/gm-card-rule-coaching-accuracy.md`).
- Keep core Game Master set creation, Draft Night pack opening, picking, mana curve & card interactions lens, Sealed, deckbuilding, rules-enforced duels, Better Auth sign-in, and the read-only `/api/v1/*` Personal API intact.

## v0.3.0 · 2026-12-20

- Ground live Draft Night Game Master coaching (`POST /api/rooms/:code/coach`, `src/draftCoaching.ts`, `src/draftCoachLive.ts`) in the exact printed card rules, printed types (`Ritual`, `Reaction`, `Creature`), compiled mechanic triggers, tokens, and unambiguous non-hybrid `+` mana costs of every drafted and pack card.
- Add the collapsible inline Game Master coaching panel in Draft Night (`src/DraftNight.tsx`) with pick recommendations, referenced printed rules disclosure, custom rules Q&A, pick-to-pick callbacks, and automatic deterministic self-correction retry (`auditDraftAdvice`) covering token-type restrictions, opponent-only targeting, hybrid-mana hallucinations, stat mismatches, unowned pool references, and incomplete mechanic triggers.
- Add `/coaching-check`, `GET /api/coaching-check`, `POST /api/coaching-check/live`, and the reproducible Ancient Rome CLI suite (`evals/gm-rome-bench/coaching-eval.mts`) with calibrated System 1 decision verification (`liquid/d1.3-ultra`, `output_tokens = 0`), cutting Ancient Rome card-rule errors from `7` to `0` across all `45` compiled picks (including Demagogue, Go Home, and Tithe Warden).
- Enrich read-only Personal API responses (`/api/v1/worlds/{id}`, `/api/v1/drafts/{code}`) with canonical `mana_rule`, `mana_code`, `mana_requirement`, compiled mechanic printed rules, tokens, and player-private `current_pack`; refresh `@misty-step/manaburn` to `0.6.1` (`master`).

## v0.2.0 · 2026-12-19

- Standardize accounts on self-hosted Better Auth with Cloudflare D1 (`migrations/0014_better_auth.sql`) and Cloudflare Email Sending (`maelstrom@forms.mistystep.io`) for one-tap magic-link sign-in and passkey authentication.
- Preserve instant guest play with automatic seat, deck, and saved-world promotion or merge on sign-in, alongside zero-lockout migration and sign-in continuity for existing password accounts, recovery codes, passkeys, `studio_hosts` aliases, and `dashboard_access` grants.
- Add scoped read-only Personal API Keys (`/api/keys`, `/api/v1/{me,worlds,drafts,matches}`) with once-only key reveal, instant revocation, and plain-text `/agents.md` guide.
- Refresh `@misty-step/manaburn` to `0.6.0` (`master`) and ship Light/Dark and 390px mobile parity across sign-in, passkey, settings, and API key surfaces.

## v0.1.0 · 2026-12-19

- Publish the Ancient Rome Game Master comparison and a headless, offline-replayable benchmark with three compiled editions, eight-seat draft histories and six blind readings.
- Refresh Manaburn to upstream master. No new game routes, migrations, production commissions or payment changes.
