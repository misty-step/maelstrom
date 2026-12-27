# Card text, mana, controls and footer

1. **Kill center-aligned rules & body prose:** Left-align card rules, ability lines, and inspection panel text everywhere so players can scan cards effortlessly at a glance.
2. **Visually distinguish mechanics and abilities:** Render distinct abilities and triggers on clean separate lines with bolded mechanic/ability headers and intentional accent color hierarchy driven by structured card data (no fragile regex hacks).
3. **Zero clipping on worst-case verbose cards:** Verify long multi-ability legendary cards (like *Spartacus, Breaker of Chains* and multi-line artifacts/enchantments) render cleanly without overflow or awkward truncation on both `1280px` desktop and `390px` mobile (with full tap-to-inspect parity on touch screens).
4. **Visual mana symbols everywhere:** Replace verbose spelled-out mana cost lines (`"4 mana · 2 red + 2 of any kind"`) in the hover/inspection view with crisp inline visual mana symbol icons (numeric generic pip + colored school symbols), preserving clean screen-reader `aria-label` text for accessibility.
5. **Full rules text first — never flavor masquerading as rules:** Display the card's **complete, structured rules text** right in the hover/inspection panel for every card across every set (including all modern *Crossing the Rubicon*, *Under the Eternal Sky*, and *The Copper Canopy* cards).
6. Underneath the full rules text, show a clean **Mechanics / Keywords** section explaining **only implied core game rules** needed to play the card (e.g. `Haste`, `Menace`, `Flying`, `Reach`, `Lifelink`, `Deathtouch`, `Trample`, `Shield`, `Vigilance`, created token stats/behavior like `Velite token`, `Reaction` / `Ritual` / `Land` timing).
7. **Never** dump set-theme lore/flavor paragraphs (such as *"Beneath Pompeii's portico, no death goes unspent..."*) under a mechanic heading as if it were rules text. Keep optional short italic flavor text visually separated at the bottom, and **remove** the verbose art-style credit line (`"Art: Unexpected Witness Gouache on toned board · ..."`) from the hover/inspection panel.
8. Refresh `@misty-step/manaburn` from `master` (updating `package-lock.json` cleanly).
9. Upgrade Maelstrom's `<select>` menus across Set Library, Table, Settings, Battle, Appearance, and studio views to use Manaburn's custom select combobox (`mb-select` / `select.mjs`) with full React controlled-state sync, full keyboard navigation (`ArrowUp`/`ArrowDown`/`Enter`/`Escape`/typeahead), proper layering/no modal clipping, and clean touch/mobile behavior in Light & Dark themes.
10. Replace the minimal footer with an intentional, left-aligned, editorial Maelstrom footer fitting Misty Step's craft bar: crisp Maelstrom mark + short tabletop colophon, well-organized navigation (Sets, Play, Guide, Studio/Account, Privacy, Terms, MIT License / Source), live version tag, and clean Light & Dark surface balance at desktop and `390px` mobile.

## Verification

- Automated tests verify:
  - Hover/inspection for *Spartacus, Breaker of Chains* and other modern set cards renders full rules text, inline visual mana pips (zero `"plus ... of any kind"` prose), real implied keyword/token explanations (`Haste`, `Menace`, `Velite` token), zero lore/flavor text mislabeled as mechanic rules, and zero `"Art: ..."` style credit lines.
  - Upgraded Manaburn select menus stay in sync with React state, respond to keyboard & pointer selection, and never clip inside drawers or modals.
- Independent blind verification visually inspects desktop (`1280px`) and mobile (`390px`) in Light & Dark themes — including worst-case verbose card inspection, hover/tap parity, open Manaburn select menus, and the redesigned footer — before settle and deploy.
