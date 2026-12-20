# Which Game Master should design Ancient Rome?

**Test Astra again for story and flavor, but keep a rules check on every GM’s draft advice.** All three produced 120 legal cards and completed 15 picks. All three also gave at least one piece of advice that contradicted a printed card.

Astra earned top marks for voice and originality in every blind reading and took the least model time. It also needed an extra attempt beyond the normal world-design budget. Opus used the fewest tokens. Neon with three Helium delegates made choices easiest to read on average, but took more than twice Astra’s time. With one commission each, this is a reason for another trial, not a production ranking.

**The table:** Ancient Rome: republic politics, legions, augury, aqueducts, bread & circuses, civil war.

## Three commissioned sets

| Measure | Opus 5.5 | GPT-6.3 Astra | Gemini 4 Neon + Helium |
|---|---|---|---|
| Outcome | Ides of the Republic | Rome Divided | The Sundered Laurel |
| World plan | First pass | Extra diagnostic attempt | Pass after one retry |
| Full set legality | Pass after one retry | First pass | First pass |
| Chapters accepted first try | 4/5 | 5/5 | 4/5 |
| Initial card issues | 1 | 0 | 0 |
| Legendary creatures | 5 | 6 | 12 |
| Cards costing 1 → 8 mana | 10 / 22 / 37 / 32 / 12 / 5 / 2 / 0 | 15 / 21 / 34 / 20 / 15 / 10 / 5 / 0 | 11 / 27 / 39 / 23 / 13 / 7 / 0 / 0 |
| Legal picks with accepted narration | 15 | 15 | 15 |
| Rejected responses or files | 2 | 3 | 2 |
| Model calls | 23 | 24 | 27 |
| Of which delegated | 0 | 0 | 3 |
| Call time, median / 95th percentile | 10.2 s / 88.6 s | 5.8 s / 50.4 s | 20.3 s / 124.9 s |
| Cumulative call time | 646.8 s | 463.1 s | 1073.7 s |
| Total tokens | 211,207 | 339,737 | 597,369 |
| Reported cost estimate, USD | $2.164 | — | — |
| Blind readings in complete pairs | 4 | 4 | 4 |
| World voice / 5 | 4.00 | 5.00 | 3.75 |
| Flavor originality / 5 | 3.75 | 5.00 | 3.50 |
| Draft depth / 5 | 3.75 | 4.00 | 3.25 |
| Draft readability / 5 | 3.75 | 3.75 | 4.00 |
| Archetype clarity / 5 | 2.50 | 4.25 | 4.00 |
| Callbacks / 5 | 4.25 | 5.00 | 4.25 |
| Wildcard handling / 5 | 4.50 | 4.75 | 3.50 |
| Factual flags per reading | 2.25 | 0.00 | 1.00 |
| Mechanical flags per reading | 8.25 | 1.75 | 7.75 |

### What the scores sounded like

- **Ides of the Republic · Opus.** Acclaim turns a growing crowd into power for a magistrate. Marcia Ferox puts it plainly: “The senate gave me a legion. The city gave me the rest.”
- **Rome Divided · Astra.** In a set about vacant offices and relief columns, a spare driver takes the reins of a grain cart on pick 6. Six picks later he hauls the injured driver out of the arena sand: “I kept your seat warm.”
- **The Sundered Laurel · Neon with Helium.** March rewards attacking together. The Frontier Legions face a drought while the powerful still enjoy running water. Varro’s line: “They ration your water while their fountains sing. Answer them in fire.”

### Did showing the sets in reverse change the result?

Scores below are **voice / flavor originality / draft depth**, out of five. Each entry tracks the named set, not its position on screen.

| Reviewer | Sets, in first reading order | First reading | Reversed, realigned to the same sets |
|---|---|---|---|
| Neon | Opus vs Astra | 3/3/3 vs 5/5/4 | 3/3/4 vs 5/5/4 |
| Astra | Opus vs Neon + Helium | 5/4/4 vs 4/4/3 | 5/5/4 vs 5/4/4 |
| Opus | Astra vs Neon + Helium | 5/5/4 vs 3/3/4 | 5/5/4 vs 3/3/2 |

Astra’s voice and flavor advantage held in both orders. Draft depth was less clear: Opus rated the delegated set 4 in one order and 2 in the other. The judges also disagreed about Opus’s voice, so the averages should not be read as precise differences.

## Where the advice broke down

A playable set is not a guarantee of reliable coaching. These are checks against the final cards, not just judge votes:

- **Opus, pick 10.** The GM said Demagogue ignores the two Sparrows from Bread Line because they are not Citizens. It checks for a creature token, not a Citizen. If Demagogue starts alone, the second Sparrow can meet its three-creature threshold.
- **Astra, pick 2.** The GM suggested returning your own Wellside Midwife with Go Home to gain life again. Go Home can target only an opponent’s creature.
- **Neon, pick 12.** The GM described Tithe Warden’s mana as hybrid. The card costs two generic mana **plus both** black and white, not a choice between them. Earlier, at pick 5, it correctly warned about choosing a card requiring two white sources alongside one requiring two black.

The narrative test interrupted the draft on picks 5, 10 and 15 with a falling aqueduct stone, a retracted omen and two legions backing rival consuls. At pick 5 Neon brought back the Ballot Urn from pick 3 as the crowd scattered. At pick 10, it recognized that Shieldbearer had come back around the table from pick 2. The recorded pack rotation confirms it.

## Grounded coaching follow-up

Tracing those three failures back to the Draft Night prompt showed three structural gaps in the original `v0.1.0` loop:

1. **No printed rules for previously drafted cards.** Once a card left the active pack, later turns only saw the GM’s own earlier prose in `history`—never the printed text of `Go Home` (Turn 1) or `Demagogue` (Turn 9).
2. **Hybrid-looking slash notation for required mana.** `symbols.join('/')` formatted `Tithe Warden` (`2BW`) as `Dusk/Dawn`, which reads like hybrid mana in card games even though Maelstrom requires every printed colored symbol.
3. **Omitted canonical mechanic rules and token definitions.** Flavor text and pre-card `plans` mentioned Citizens without separating the engine’s compiled `printedRule` (`when a creature token enters under your control`) or the set’s exact creature tokens (`Augural Sparrow` 1/1 vs `Citizen` 2/2).

We moved Draft Night card-rule grounding into [`src/draftCoaching.ts`](../src/draftCoaching.ts), wired it into both [`evals/gm-rome-bench/draft.ts`](../evals/gm-rome-bench/draft.ts) and the Personal API ([`src/personalApi.ts`](../src/personalApi.ts)), and added an offline regression suite ([`tests/draft-coaching.test.ts`](../tests/draft-coaching.test.ts)) plus a reproducible verifier ([`evals/gm-rome-bench/coaching-eval.mts`](../evals/gm-rome-bench/coaching-eval.mts)) combining deterministic mechanical checks with a calibrated System 1 decision model (`liquid/d1.3-ultra`, `output_tokens = 0`).

Re-running all 15 Draft Night picks live across the same three compiled sets with the grounded pipeline eliminated all seven previously observed card-rule contradictions while keeping table voice, callbacks, wildcards (turns 5, 10, 15), and turn pace intact:

| Arm | Compiled set | v0.1.0 rule defects | Grounded rule defects | Median / p95 turn | Spotlight verification |
|---|---|---:|---:|---|---|
| Opus 5.5 | Ides of the Republic | 4 | **0** | 10.4 s / 16.1 s | T9 Demagogue & T10 Bread Line confirm any creature token (including Sparrows) triggers Acclaim; T11 Bull is accurately 5/4 |
| GPT-6.3 Astra | Rome Divided | 2 | **0** | 7.3 s / 11.7 s | T2 Wellside Midwife explicitly notes Turn 1’s Go Home clears an opposing blocker and cannot return Midwife; T4 separates pack vs pool |
| Gemini 4 Neon | The Sundered Laurel | 1 | **0** | 20.3 s / 23.7 s | T12 Tithe Warden reads `2BW` (2/3 Lifesteal, 1/1 Haste Courier, Vendetta drain 1) with zero hybrid-mana error |

*Calibration note:* The deterministic mechanical audit caught 7/7 v0.1.0 defects with 0/38 false positives and 0/45 violations on the grounded live run. System 1 screening (`liquid/d1.3-ultra`) jumped on the targeted defect predicates from `0.00–0.18` (FAIL) on v0.1.0 to `0.63–0.95` on the grounded spotlight picks while still escalating dense multi-card prose turns for human/System 2 inspection.

## What the numbers mean

- **One case per system.** The same Rome brief, seed 753, rules and turn prompts; different CLI defaults and independently designed sets. All three designed five factions, ten two-color strategies, signature mechanics, legends, card text, a mana curve, six art directions and individual scenes. No paintings were commissioned.
- **First pass is stage-specific.** A plan and five 24-card chapters go through the game’s tool schemas before the whole file is compiled. Two retries per response and two whole-file repair rounds. Opus repaired one overloaded card effect. Neon shortened its draft plans, then fixed a 909-character chapter note over the 900-character limit. Astra exhausted the ordinary plan budget. An extra diagnostic attempt, introduced after that failure and available to every arm, identified a field flagged for originality rather than length. Astra’s later scores describe that rescued set, not a pass within the original budget.
- **Same player, different cards.** Eight local seats use Maelstrom’s draft policy. The GM responds to one seat’s actual pick and prior story, never choosing cards or changing rules. Fifteen picks cover one pack, not a full deck or a duel. The first two commissions and their two reviews were retained from the earlier trial. Their compiled files, pick histories, turn prompts and blind exhibits were rechecked before reuse.
- **Blind comparison.** Each pair was read in both orders by the remaining model family, in separate sessions, without author, time, cost or validation history. Ratings average four readings per arm: 1 absent or broken, 3 competent, 5 exceptional. Judges can differ in strictness or infer style. Contradictions count allegations per reading, including differences between early strategy notes and finished cards. They are neither unique defects nor verified historical errors. No held-out human calibration.
- **Time and money.** Nearest-rank median and 95th percentile across individual calls, not across commissioned sets. Cumulative time and tokens include design, corrections, delegates and narration, excluding judging and idle time. Helium’s three calls account for 55,995 of Neon’s tokens and 71.1 seconds. Only the Opus client supplied a dollar estimate. The other subscriptions supplied no comparable charge; a dash means unknown, not free. No production table, checkout, studio funding or paid API was used.

[Protocol and offline replay](../evals/gm-rome-bench/README.md) · [Final sets, draft histories and anonymous readings](../evals/gm-rome-bench/observations/)
