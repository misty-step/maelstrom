# Foil prints and set introductions

1. **60fps Tactile Tilt-Parallax Foils on Rare, Mythic & Legendary Cards:** Hovering/moving the pointer over a Rare, Mythic, or Legendary card (in inspection view and featured set showcase) smoothly tilts the card in subtle 3D perspective with a refined, specular iridescent foil sheen & subtle art-layer parallax that tracks pointer angle without ever reducing rules-text legibility. Common and Uncommon cards retain crisp matte tabletop print finish (subtle tactile hover lift only) so Rare/Mythic/Legendary pulls feel unmistakably special. Strictly respects `prefers-reduced-motion: reduce` (disables 3D tilt/sheen animation cleanly) and never breaks hover inspection hitboxes or mobile tap-to-inspect.
2. **Editorial Set Lead Typography:** Give curated Free Set introductions (*Crossing the Rubicon*, *Under the Eternal Sky*, *The Copper Canopy*) refined editorial drop-cap styling (`INITIĀLIS`-inspired restraint, Manaburn paper/ink harmony) in both Light & Dark themes.

## Verification

- Automated tests verify foil attributes/classes apply strictly to Rare/Mythic/Legendary cards, `prefers-reduced-motion: reduce` disables tilt/foil transforms, and zero regressions to v0.8.0 left-aligned card text, visual mana pips, MTG Oracle hover rules, or Manaburn selects.
- Independent blind verification visually inspects desktop (`1280px`) and mobile (`390px`) Light & Dark screenshots of foil tilt/sheen, editorial drop caps, and card legibility before settle and deploy.
