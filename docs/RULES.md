# Rules coverage

Wild Magic uses a real Magic turn structure and a structured card vocabulary. The engine is intentionally transparent about what it executes. This file is the current conformance map.

## Implemented

- **Turn structure:** untap, upkeep, draw, first main, beginning of combat, declare attackers, declare blockers, combat damage, end of combat, second main, end step and cleanup.
- **Priority and the stack:** both players receive priority; a spell or ability is announced, paid for, targeted and placed on the stack; the newest object resolves first; two consecutive passes resolve the top object or advance the step; a spell with no legal target fizzles; instants and flash permanents can be cast at instant speed; the active player receives priority after a resolution.
- **Mana:** basic and nonbasic lands, colored pips, generic costs, colorless costs, X costs, mana abilities, floating mana, payment from untapped sources and empty mana pools at step boundaries.
- **Card types:** creature, instant, sorcery, enchantment, artifact and land. Supertypes: basic, legendary. Subtypes: creature types, land types and artifact/enchantment labels.
- **Combat:** attackers, blockers, multiple blockers, first strike, double strike, trample, deathtouch, lifelink, flying, reach, vigilance, haste, menace, defender, protection from a color (targeting, blocking and damage), and combat damage triggers. A blocked creature stays blocked when its blocker leaves.
- **State-based actions:** zero toughness, lethal damage, indestructible, legendary rule, players at zero or less life and drawing from an empty library.
- **Abilities:** triggered abilities (enters, dies, leaves, attacks, blocks, becomes blocked, deals damage, is dealt damage, casts, draws, discards, sacrifices, gains life, loses life, beginning of upkeep/end step), activated abilities with mana, tap, sacrifice, discard, life and graveyard costs, mana abilities, static continuous effects, +1/+1 and -1/-1 counters, tokens, and once-per-turn triggers.
- **Keywords:** flying, reach, trample, first strike, double strike, deathtouch, lifelink, vigilance, haste, menace, prowess, flash, ward, hexproof, indestructible, defender and protection.
- **Returning mechanics:** cycling, kicker, flashback, scry, surveil, treasure-style mana artifacts and fight.
- **Set mechanics:** a new mechanic is a named, validated composition of trigger, condition, cost, target and effect from the same vocabulary. The card text is rendered from that structure, so the printed card and the execution cannot drift.
- **Zones:** library, hand, battlefield, graveyard, exile and stack. Tokens cease to exist when they leave the battlefield.
- **Limited:** three packs of fifteen, twenty-three picks and seventeen basic lands, forty-card decks and twenty life. Draft bots and duel bots obey the same engine.

## Not yet implemented

These are the next layers toward the full Comprehensive Rules. None is silently approximated; a card that needs them is not generated.

- **Planeswalkers** and loyalty abilities.
- **The layer system** as a complete characteristic-defining framework. The current engine applies type/color/ability/power-toughness changes in a fixed, documented order.
- **Replacement and prevention effects** as a general stack. The current engine has a simple damage-prevention counter and no general "instead" replacement layer.
- **A full mulligan flow.** Opening hands are seven cards and are kept automatically.
- **Player choices for scry, surveil, optional triggers and ward payment.** The engine currently chooses a deterministic default and pays ward automatically from available mana.
- **Sideboarding, companions, dungeons, day/night, monarch, initiative** and other long-tail mechanics.
- **Multiplayer priority.** Duels are two-player; the room runs a simultaneous elimination bracket.
- **Full protection** beyond the named color interactions above.
- **Damage assignment order UI for multiple blockers.** The engine assigns in declared blocker order; the UI currently declares a single blocker per attacker.

## Extending the engine

1. Add a typed ability or effect to `src/mtg/types.ts` only when the engine can execute it.
2. Add the execution in `src/mtg/engine.ts` and the exact text in `src/mtg/render.ts` in the same change.
3. Add a card factory or forge template in `src/mtg/cards.ts` / `src/mtg/forge.ts`.
4. Add a focused engine test and a text test.
5. Validate every generated card. A mechanic the engine cannot execute must be rejected at forge time.
