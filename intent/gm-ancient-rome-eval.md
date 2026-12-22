# Maelstrom 3-Way Game Master Eval (Ancient Rome Benchmark)

Build a clean, standalone, headless evaluation harness (`evals/gm-rome-bench/`) to empirically compare three frontier Game Master architectures designing and running an identical **Ancient Rome** Maelstrom world — with zero coupling to live player tables or production billing.

## 1. Three Game Master Arms (Identical Input Prompt & Rules Engine)
Give all three arms the exact same player table input (**Ancient Rome**: republic politics, legions, augury, aqueducts, bread & circuses, civil war) and Maelstrom's real card/rules validator:
- **Arm A:** `claude/opus-5-6`
- **Arm B:** `codex/gpt-6.3-astra`
- **Arm C:** `antigravity/gemini-4-neon` orchestrator with generic `google/gemini-helium` subagent spawning (no hand-coded NPC/lore routers — let Neon decompose and delegate naturally).

## 2. Controlled Evaluation & Playtest Harness
- Freeze the Rome prompt seed and run each arm through:
  1. **Full Set Design:** Named signature mechanic, 5 recognizable factions/schools, legends, flavor text, mana curve, and art briefs validated against Maelstrom's real rules schema.
  2. **15-Turn Fixed Player / Draft Simulation:** Evaluate draft readability, deck archetype clarity, rules legality, and narrative callbacks/wildcards using a fixed evaluator player.
- Measure and report side-by-side in `docs/gm-ancient-rome-eval.md` (plus interactive HTML comparison view if helpful):
  - Rules & schema validity (first-pass vs. retries),
  - Factual/mechanical contradictions,
  - World voice, flavor originality, and draft depth (graded by blind swapped-order cross-family judge),
  - Wall-clock latency (p50/p95) and total token/dollar cost per commissioned set.
