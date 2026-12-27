# Complete card inspection and account parity

1. Left-align rules, triggers and body copy in every card and preview. Show real vector or image mana symbols in frames, inline costs and hover portals, including {2}{R}, {R}{R} and {T}. Never spell out the price in prose. Hover and focus show complete Oracle-style type, mana, mechanics, keywords, triggers and applicable power, toughness or loyalty. Italic flavor below a divider can never replace, truncate or obscure rules. Check generated and free sets end to end.
2. Better Auth sign-in, sessions and sign-out follow studio passwordless conventions without exposing secrets. Boards, cards and popovers follow prefers-color-scheme on first paint and live OS changes with strong contrast in both themes.
3. Keep [SKILL.md](../SKILL.md) concise and accurate on the product, card and Oracle rendering, mana symbols, auth and telemetry boundaries, evaluation harnesses and live verification.

## Verification

- Inspect real live-rendered cards and hover tooltips across multiple card types (multicolor/generic mana costs, activated abilities with inline mana/tap symbols, creatures with rules + flavor text, non-creatures) on desktop (`1280px+`) and mobile (`390px`) in **both Light and Dark themes**.
- Prove zero occurrences of prose mana strings (like `"of any kind"`) in rendered card/hover output via targeted checks against real card data.
- Require an independent blind reviewer with fresh context before merging/releasing.
- Confirm deployed live version matches the verified revision and check live card hover + auth health.
