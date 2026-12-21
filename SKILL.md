---
name: maelstrom
description: Maintain Maelstrom's illustrated Draft and Sealed game, card reader, passwordless accounts and release checks.
---

# Maelstrom

Players open an illustrated world, choose a deck and duel alone or with friends. They need to compare a card's cost, effect and stats before committing a pick. Free sets and guest play require no purchase. Never start a paid or studio-funded commission for QA.

## Read the card

- Use `CardContext` with the actual world, edition and response rules. `src/ui.tsx` carries it through the single `src/preview.tsx` portal. Keep the button stationary. Hover and keyboard focus read the same card; tap opens inspection. Respect reduced motion.
- Use `cardRuleSegments` in `src/rules.ts` for script, archived Bell and classic cards. Preserve all triggers, modes, targets, keyword reminders, token details and live discounts. Keep the type line and creature stats. Left-align the rules; never clamp inspection. No abilities is a valid result. Flavor comes last, italic below a divider, never instead of rules.
- `src/manaCost.ts` maps schools to W/U/B/R/G. Preserve repeated and mixed symbols in order. Only the generic number is discountable. `src/Mana.tsx` draws SVG pips including {T} (exhaust), {C} (colorless) and {P} (prism). Use notation in string labels, `manaText` in displayed mechanics and `ManaCost` for prices. Don't expand prices into prose or rewrite saved cards, lore or player input.
- Keep Manaburn System as default and preserve explicit Light/Dark choices. Check the first-paint script in `public/theme-init.js` against the pinned Manaburn source after updates.

## Accounts and measurement

Better Auth runs in the Worker on D1. Passkeys and single-use email links save guest progress. Keep existing account recovery working. The browser reads the player from `/api/me`; keep session tokens in HttpOnly cookies, never JSON, screenshots or logs. Keep scoped personal keys separate from player sessions. Only use local test mail and virtual authenticators for automation. No production secrets in Vite, fixtures or reports.

Use `src/signals.ts` allowlisted events, anonymous IDs and fixed public paths. Never export player names, email, table codes, ideas, tickets, links or credentials. Automated browsers must include `MistyStep-QA/1.0` in their User-Agent.

## Check and release

1. Follow README for local D1. Run `npm run typecheck`, `npm run build`, `MAELSTROM_BALANCE=full npm test` (includes card rendering, passkeys, email and Tear continuity), then `npm run playtest` against the local Worker. Use `node --import tsx evals/audit.mts` for offline set checks; see `evals/README.md` for paired replays.
2. In headed Chrome at 1440 and 390 px, open /sets/crossing-the-rubicon. Inspect Actium Fire-Captain, Rubicon Siege-Tower, Spartacus and a reaction. Check focus, hover, tap, a solo draft and OS theme changes without reloading. Scan rendered markup including labels for prose costs. Verify sign-in, reload, sign-out and rejected link reuse locally.
3. Require a fresh blind pass on the exact candidate before release. Check live ancestry. After authorized deployment match https://maelstrom.mistystep.io/api/health to the reviewed SHA and version, check both sign-in flags and anonymous /api/me, then repeat live card and theme checks.
