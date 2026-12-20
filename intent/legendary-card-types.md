# Maelstrom Set Generator: Legendary Artifacts, Lands & Enchantments

## Why
Phaedrus reviewed live `Maelstrom` (`U75`) and noted that legendary cards in generated sets are currently limited primarily to creatures — missing iconic **Legendary Artifacts**, **Legendary Lands**, and **Legendary Enchantments** that make Magic-inspired limited sets feel deep, memorable, and build-around worthy.

## User Story
As a player exploring or drafting generated sets on `https://maelstrom.mistystep.io`:
1. Generated sets include distinct, balanced **Legendary Artifacts**, **Legendary Lands**, and **Legendary Enchantments** alongside Legendary Creatures, with authentic type lines (`Legendary Artifact`, `Legendary Land`, `Legendary Enchantment`), cohesive art-first frames, and mechanically interesting build-around abilities.
2. Existing playable Free Sets (*Crossing the Rubicon*, *Under the Eternal Sky*, *The Copper Canopy*), Shield balance, Light/Dark OS-default theme, `/privacy`, `/terms`, and `/api/health` remain intact and playable.

## Business Rules
- Refresh `@misty-step/manaburn` and `@misty-step/parlor` from latest `master` if applicable.
- Keep card rendering crisp across Light & Dark themes and `1280px` / `390px` viewports (no clipped type lines on `Legendary Enchantment` or `Legendary Artifact`).
- Add unit tests verifying set generation produces valid legendary artifacts, lands, and enchantments with legal mana/stat/type invariants (e.g., Legendary Lands have zero mana cost and tap/ability rules; Artifacts/Enchantments have zero power/toughness unless explicitly animated/crewed).

## Acceptance Criteria
- Automated tests verify legendary artifacts, lands, and enchantments generate cleanly with valid card invariants.
- Independent blind verification visually verifies rendered legendary artifact, land, and enchantment cards in Light & Dark at `1280px` and `390px` before settle and deploy.
