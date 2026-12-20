# Remove Draft Night Coaching from Maelstrom

Subtract Draft Night coaching completely from Maelstrom so the product stays razor-focused on its two real responsibilities:
1. **The Game Master creates the set** (world, mechanics, cards, legendaries, art, balance).
2. **The rules engine runs and enforces gameplay** between players.

## Requirements
- **Remove all Draft Night coaching UI, panels, inline coach banners, and coaching API/LLM calls** (including removing `intent/gm-card-rule-coaching-accuracy.md` or marking it retired, and deleting coaching prompt/orchestration code that gives tactical pick advice during Draft Night).
- **Preserve core Draft Night & set experience:** Keep set generation, pack opening, picking, deckbuilding, wildcard table events/flavor if part of core draft atmosphere (never pick advice or coaching), rules engine gameplay, and optional Better Auth sign-in intact with zero broken links, zero console errors, and passing tests + blind verification.
