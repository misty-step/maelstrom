# Card Readability, Oracle Hover, Real Mana Symbols, Better Auth Parity & SKILL.md

Fix every remaining card readability regression Phaedrus saw on live Maelstrom, ensure full Better Auth parity and OS Light/Dark theme reactivity, and add a canonical project-owned `SKILL.md`.

## Outcomes

1. **Strict Card Readability & Oracle-Style Hover**
   - **Strictly left-aligned text on cards:** remove any center-aligned card rules text, trigger text, or body copy inside card faces and card previews/hover panels so every card reads like a crisp, authentic MTG card.
   - **Real crisp mana symbol icons everywhere (including hover states):** render real vector/image mana pips and cost icons inside card frames, hover states, and inline rules-text costs (e.g., `{2}{R}`, `{R}{R}`, `{T}`). **NEVER** emit literal spelled-out prose like `"1 red + 2 of any kind"` or `"four mana, two red plus two of any kind"` anywhere in UI or hover tooltips.
   - **Full MTG Oracle-style rules text in hover:** hovering or focusing a card displays its **complete Oracle-style rules text** (type line, real mana icons, full mechanics/keywords/triggers, power/toughness or loyalty where applicable). Optional flavor text may appear **below** a subtle divider in italics — **NEVER** let flavor text replace, obscure, or truncate rules text.
   - Audit the card data/rendering pipeline end to end (including generated/free sets and hover portals) so zero cards fall back to prose mana descriptions or flavor-only hover bodies.

2. **Better Auth Parity & Theme Reactivity**
   - Verify Better Auth account sign-in/session persistence/sign-out works cleanly end to end with zero broken flows or leaked secrets, aligned with Misty Step's passwordless auth conventions.
   - Confirm universal theme rule: default to OS `prefers-color-scheme`, react live to system theme changes, and maintain sharp contrast in **both Light and Dark themes** across boards, cards, and hover popovers.

3. **Canonical Root `SKILL.md`**
   - Create a concise, accurate root `SKILL.md` documenting Maelstrom's product promise, card/Oracle rendering invariants, mana symbol system, auth/telemetry boundaries, eval harnesses, and live verification steps.

## Verification & Done Criteria
- Inspect real live-rendered cards and hover tooltips across multiple card types (multicolor/generic mana costs, activated abilities with inline mana/tap symbols, creatures with rules + flavor text, non-creatures) on desktop (`1280px+`) and mobile (`390px`) in **both Light and Dark themes**.
- Prove zero occurrences of prose mana strings (like `"of any kind"`) in rendered card/hover output via targeted checks against real card data.
- Require an independent blind reviewer with fresh context before merging/releasing.
- Confirm deployed live version matches the verified revision and check live card hover + auth health.
