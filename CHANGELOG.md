# Changelog

## v0.9.5 · 2026-12-22

- Keep the whole hand on screen on short phones: empty fields give up height first, the page scrolls to more choices and the turn buttons ride along the bottom edge.
- Answer unknown addresses and missing files with a real 404 that still offers a way home, and say “Table not found” for a code no table answers to.
- Keep creature names clear of status marks on phones, keep the turn number in the turn label and show identical cards in hand as one choice.
- Remember the deck builder’s filters and view across a reload.
- Say “You decline to block.”, raise the set filter’s contrast, enlarge small phone controls, keep the home sigil at 320px and state the $15 price before sign-in.
- Refresh Manaburn from master.

## v0.9.4 · 2026-12-22

- Keep the guide’s title light over its night-market art in both themes, and fold its chapters so it scans as a list.
- Fit a phone duel inside the window so End turn and To combat stay on screen, wrap action choices instead of cutting them off, and print each action’s mana once.
- Make every phone duel control at least 44px and set hand card names at a readable size.
- Give both duel boards a light appearance that follows the reader’s choice. Cards and creatures stay printed.
- Move draft and deck checkmarks and buff badges off the stats. Say “You” in place of a generated guest name, show a Guest badge at the table and offer “Back to game” only when there is one.
- Show a spell’s mana cost on its button when there are several ways to pay for it.
- Keep long card names clear in a phone hand: cost along the top, short-mana and ready marks along the bottom, and no type line on creature cards.
- Keep gallery filters in the address, give set mechanics and tokens their own menu, show the gallery first on phones and use one title size per card format.
- Send the visit measurement once a page settles, or as you leave it, so a quick reload no longer aborts it.
- Refresh Manaburn from master.

## v0.9.3 · 2026-12-22

- Send the renewed session cookie with `/api/me`, and let no other route renew, so active players are no longer signed out 90 days after signing in.
- Re-check the signed-in player when Settings opens or a tab returns to view, so signing in or out in another tab no longer leaves a stale account on screen.
- When an email link is opened in another tab, the tab showing “Check your email” signs in by itself. Other open tabs follow a sign-in, sign-out or newly confirmed address at once.
- Never strand an account: recovery-code sign-in sets a new password, the last passkey cannot be removed without an email or password, and sign-out waits until an account with no way back has an email or passkey.
- Tell a signed-in player who reopens a used email link that they are already signed in, send a rate-limited link back to sign-in instead of raw JSON, and return to the top of the home page after sign-out.
- Run the Rome benchmark's Claude arm on Opus 5.6. Published observations keep the model that produced them.
- Remove the unused pre-migration passkey sign-in route (production holds no old-style passkeys).
- Name the recovery code on the sign-in link for older accounts.
- Refresh Manaburn from master.

## v0.9.2 · 2026-12-21

- Render ordered SVG mana and tap symbols on prints, rules, payment choices and previews. Keep full left-aligned rules ahead of flavor and show a single readable rules column on narrow displays.
- Restrict Better Auth browser routes and keep session tokens out of verification and session JSON. Cover passwordless continuity with a Tear regression history.
- Refresh Manaburn and document the product's rendering, privacy, evaluation and release checks in SKILL.md.

## v0.9.1 · 2026-12-21

- Fix PostHog and Sentry delivery from the Worker: `src/signals.ts` used `fetch(..., { redirect: 'error' })`, which the Workers runtime rejects without the `fetch_redirect_error` compatibility flag, so every export threw and production had queued events but zero deliveries. Deliveries now use `redirect: 'manual'` and treat any non-2xx as a refusal; failures log their short reason.
- Accept `POSTHOG_API_KEY` (falling back to `POSTHOG_KEY`), default `POSTHOG_REGION` to `us`, and stamp every PostHog event with `$host: maelstrom.mistystep.io`, `project`, `repo` and `environment`.
- Send a `$pageview` (fixed public path, never a table code) alongside each home, sets, guide, settings and table opening; a random per-visit ID in `sessionStorage` keeps reloads to one visitor.
- Label `MistyStep-Simulacra` and `MistyStep-QA` User-Agents with `traffic_source` on visits, games (migration `0015_traffic.sql`) and Worker errors.
- Sentry envelopes carry `sent_at`, `sdk`, item `length`, `X-Sentry-Auth`, the deployed release and scope tags.

## v0.9.0 · 2026-12-20

- Add a delegated 60fps tactile 3D tilt-parallax foil engine (`src/foil.ts`, `src/foil.css`) strictly for Rare, Mythic, and Legendary cards (`rare`, `mythic`, and `legendary` tiers including uncommon Legendary artifacts and enchantments) across card inspection views, featured set showcases, and card galleries (`src/ui.tsx`, `src/preview.tsx`), keeping Common and non-legendary Uncommon cards in crisp matte tabletop print finish with subtle hover lift only.
- Confine iridescent prismatic foil refraction and warm lamplight specular sweeps inside the clipped portrait layer with a perimeter-masked embossed metallic bevel so printed left-aligned card rules and mana pips remain glare-free; track pointer coordinates on stationary outer hitboxes to preserve hover inspection and mobile tap-to-inspect, and disable all 3D tilt, art parallax, and dynamic sheen cleanly under `prefers-reduced-motion: reduce`.
- Add `INITIĀLIS`-inspired editorial drop-cap styling (`Instrument Serif` initial anchored by a vermilion hairline rule in Manaburn Light and Dark paper/ink harmony) paired with a 3-card Featured Foil showcase on curated Free Set pages (`Crossing the Rubicon`, `Under the Eternal Sky`, `The Copper Canopy`, and fellow editions in `src/PublicSets.tsx`, `src/publicSets.css`, `src/main.tsx`), and refresh `@misty-step/manaburn` to latest `master`.

## v0.8.0 · 2026-12-20

- Left-align card titles, type lines, rules text, and inspection typography across all card faces (thumbnails, full prints, hover popovers, and mobile detail sheets) and render structured `cardRuleSegments` on separate lines with bolded mechanics, triggers, activated costs, and keyword badges (`src/rules.ts`, `src/ui.tsx`, `src/cards.css`, `src/folio.css`, `src/press.css`).
- Replace spelled-out hover mana prose with inline visual mana symbol medallions matching the card face (keeping accessible `aria-label` text for screen readers), display full Oracle rules text above concise implied **Mechanics & Keywords** reminders (including token stats and card timing), stop mislabeling set-theme lore blurbs as mechanic rules, and remove verbose art-style credit lines (`src/reminders.ts`, `src/ui.tsx`, `src/Table.tsx`).
- Refresh `@misty-step/manaburn` to `0.7.0` (`master`) and upgrade every `<select>` menu across Appearance, Set Library, Table, Settings, Battle, Duel Feedback, Cover Studio, and Admin Desk to Manaburn's top-layer custom select combobox (`src/ManaburnSelect.tsx`, `@misty-step/manaburn/select.mjs`) with React controlled-state sync and full keyboard/mobile parity.
- Replace the minimal footer with a left-aligned editorial `SiteFooter` featuring the Maelstrom mark, tabletop colophon, organized navigation, MIT License / Source link, and live `v0.8.0` version tag (`src/SiteFooter.tsx`, `src/main.tsx`, `src/Settings.tsx`, `src/Guide.tsx`).

## v0.7.0 · 2026-12-20

- Assign rare or mythic legends across color chapters in new commissions. Reject revisions missing a Legendary Artifact, Land, Enchantment or Creature before playtesting. Preserve older commissions and published sets.
- Add a combinable Legendary filter to the gallery and let long gold type lines wrap within the frame.

## v0.6.0 · 2026-12-20

- Serve true standalone plain-English Privacy Policy (`/privacy`) and Terms of Service (`/terms`) HTML documents built as multi-page Vite entries (`privacy.html`, `terms.html`, `src/legal.css`, `src/legal-page.ts`) and routed through `src/worker.ts` and `wrangler.jsonc` (`run_worker_first`) so direct HTTP requests never fall back to the 1KB root SPA shell.
- Match Maelstrom's Manaburn Light and Dark themes across desktop and 390px phones with zero-flash theme initialization (`/theme-init.js`), a single drawn Manaburn theme control (`@misty-step/manaburn/icons.mjs`), and a collapsible mobile table of contents; identify Misty Step under Tennessee law with `hello@mistystep.io`, covering guest play, optional sign-in, saved decks and worlds, Stripe custom sets, and minimal telemetry.
- Add Maelstrom footer links to `/privacy`, `/terms`, and `hello@mistystep.io` on the home screen, Free Sets, How to play, and Settings (`src/main.tsx`, `src/press.css`, `src/Guide.tsx`, `src/Settings.tsx`).
- Report live deployed semver `version` and commit `sha` on `/api/health` (`src/worker.ts`, `package.json`), backed by Worker + D1 + built-assets integration tests (`tests/legal-and-health.test.ts`).

## v0.5.0 · 2026-12-20

- Promote **Crossing the Rubicon** (Late Roman Republic), **Under the Eternal Sky** (Mongol Horde), and **The Copper Canopy** (original vertical copper-redwood world) to playable Free Sets in `src/published.json`, `src/shelf.json`, and `src/catalog.ts`, illustrated with 18 painted 6×4 WebP card atlases and 3 widescreen covers across Tabletop Oil Impasto, Unexpected Witness Gouache, and Monumental Fresco styles (zero woodblock/vermilion spot print).
- Add full compiler, engine, duel UI, and Game Master authoring support for **Legendary Artifacts**, **Legendary Lands**, and **Legendary Enchantments** (`src/edition.ts`, `src/designFile.ts`, `src/bell/*`, `src/BellPieces.tsx`, `src/BellTable.tsx`, `src/SetLibrary.tsx`, `src/director.ts`), preserving iconic named historical and world characters, relics, and landmarks across all three signature sets.
- Audit `Shield` balance across 1,536 real-engine playtests and 584 paired counterfactual duels, fixing four Bell-engine Shield AI/renewal bugs (`src/bell/combat.ts`, `src/bell/script.ts`, `src/bell/effects.ts`, `src/strategy.ts`) and tuning `Silver-Tablet Envoy` from `2/2` to `1/2`.
- Redesign card thumbnails (`src/ui.tsx`, `src/folio.css`, `src/press.css`) to eliminate truncated inline rules text—displaying artwork, mana cost, card name, type line, power/toughness, a subtle colored rarity gem badge, and a crisp rules-text indicator pip—with complete rules text, keyword reminders, flavor text, and art credit on desktop hover popover (`CardPreview`) and mobile bottom sheet (`Detail`).
- Upgrade the Living Free Sets catalog (`src/PublicSets.tsx`, `src/main.tsx`) to showcase release dates, card counts, world pitches, and `Free` badges with zero empty player-count metrics, add an MIT `LICENSE` at repo root, refresh `@misty-step/manaburn` to latest `master`, and fix a concurrent one-time recovery code race in `src/auth.ts`.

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
