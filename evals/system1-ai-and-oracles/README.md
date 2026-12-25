# Maelstrom Oracle & AI Observatory

[Read the illustrated report and open the interactive evidence](studio.html).

## What triggered this

Two reading-list ideas depended on the same assumption. If the printed rules and the legal plays disagree, both players and fast bots can be surprised. A new set can invent a rule the last set never needed.

## What we tested

We checked 192 historical Edition II combinations, 115 generated cards, a shipped card from The Thirteenth Bell and two original lab designs. Four bots played 9,216 paired Edition II games.

## What we learned

The older combinations passed and four card faces left out rules. The two empty-field restrictions can prevent a promised draw. The new set tests verified that an Hour turns into mana, a returning token earns no cards and a Moth cannot keep summoning itself.

System 1 won 65.4% against two-ply but missed 439 one-move wins. Two-ply missed none. The new fast selector finished all 11,238 timed follow-up decisions in under 1 ms on this machine.

## Decision

Keep the tests and leave production unchanged. Clarify the card wording and test an immediate-win check before adopting the bot. Have each new set supply examples for its distinctive mechanics.

<details>
<summary>How to bring a new set</summary>

Add a reviewed TypeScript module in [sets/](sets/) with a default export of executable [examples](contract.ts). The runner discovers these modules by filename. The 192 combinations are a regression fixture for Edition II only. They place no limit on these modules, their mechanics or even the engine they call.

1. Write down what the card should say, then predict the observable outcomes independently. Include a near miss, such as a token returning instead of a physical card.
2. Use a fresh game in `observe()`. Read the actual print and return the same named facts from play. A fact can describe the history of a whole turn, an arbitrary sequence of zones, a new resource or a nested structure. Provide source fragments for line citations. Only trusted, reviewed local test modules execute. Card prose is data.
3. Run `npm run sets` to generate [sets.json](sets.json) independently, then `npm run page` to include the new examples. The runner compares every field, repeats the scenario and checks that altered or omitted observations fail. `npm test` also compares to the saved report.

[Coal-Tongue Pup](sets/bell.ts) uses Bell's own card implementation, including actual turn progression. [Last Ferryman](sets/ferry.ts) and [Wickwing](sets/lanterns.ts) are temporary designs compiled by the real Bell script engine in isolated worlds. Their triggers use Bell's supported vocabulary. For a different mechanic an author can call a different implementation from a new test module. The runner cannot infer a rule from prose or supply engine behavior that has yet to be implemented.

</details>

<details>
<summary>Which cards differed and how they were checked</summary>

## What players cannot tell from the card

| Witness from seed 9003 | Printed evidence | What happened in the duel |
| --- | --- | --- |
| Wick Gale | [Full rules](../../src/rules.ts#L85) say to freeze an opposing creature. | After the first cast, [the target filter](../../src/duel.ts#L170) excludes that creature. The [battle hint](../../src/Battle.tsx#L138) alone spells out “unfrozen.” |
| Flare Deluge | [Blast](../../src/world.ts#L477) and [the follow-up draw](../../src/edition.ts#L117) contain no minimum enemy count. | After a red land, one enemy lets the caster draw one card. [An empty opposing field](../../src/duel.ts#L281) prevents the entire cast. |
| Fern Horizon | [Team growth](../../src/rules.ts#L82) and [the follow-up draw](../../src/edition.ts#L117) have no minimum ally count. | After a green land the control draws one. [No allies](../../src/duel.ts#L280) means no cast or draw. |
| Colossus of the Firewell | [The compact signature face](../../src/rules.ts#L61) omits [the entry bonus](../../src/edition.ts#L105). | [The bonus resolves](../../src/duel.ts#L732) with and without a signature. A 1/5 ally becomes 2/6 in both cases. The full rules are accurate. |

Treat the first three as omissions under a literal reading of the card. They could be intentional play restrictions. Add the restrictions to the card if the engine is authoritative. Keep the entry clause on signed legends. These are four shared print cases, counted once each. No failing trigger recipe was found.

## What the oracles establish

- [oracles.ts](oracles.ts) independently transcribes the timing, gate, life and draw contracts. It checks the entire generated sentence before comparing predicted deltas to calls through `beginDuel`, `duelView` and `fight`. No bot forecast supplies expected outcomes.
- The 192 combinations have 4,934 checks. Directed fixtures isolate equality and just-below thresholds, wrong timing, spent and reset states, new land and casualty counts, payment errors, illegal and missing targets, four signatures with Lifelink, and escalating fatigue on an empty deck. A second sequence covers both sides of an Undertow counter, the blue threshold, paid but countered casts and a later recast. The branch tests use controlled board states and simple fixture bodies. They are not exhaustive over all possible games.
- The 115 nonland slots of one generated world add 550 checks. Inspect prices and target classes, attempt payment one pip short, then execute at the exact colored requirement. Read numerical effects from inspection text and compare mana, damage, life, draws, freeze, growth, bodies and permanent behavior where applicable. These are representative casts, not every possible seed, keyword interaction or Bell edition.
- [audit.json](audit.json) holds expected and observed values. The audit reports known wording differences separately. Verification pins the four known observations so a changed restriction prompts review. Eight temporary in-memory mutations challenge the suite, including off-by-one life, strict inequality at a tie, wrong timing, latch removal, altered wording, cost, friendly fire and growth. A formerly legal action throwing is also a detected mutation.

</details>

<details>
<summary>Bot results and experimental method</summary>

## Which bot to keep testing

System 1 won 3,628 of its 4,608 games. It took 99.2% against Random, 71.5% against Greedy and 65.4% against corrected Two-ply. The closest practical tradeoff is finishing play. Two-ply missed zero immediate wins out of 1,669, while System 1 missed 439 out of 2,618. Keep the heuristic as the local speed baseline. Investigate detecting wins before ranking ordinary moves.

| Policy | Elo | Win rate | p95 ms | Missed immediate wins | Mean turns |
| --- | ---: | ---: | ---: | ---: | ---: |
| System 1 | 1752 | 78.7% | 0.022 | 16.8% | 15.09 |
| Greedy | 1620 | 60.1% | 0.014 | 41.3% | 14.79 |
| Two-ply | 1609 | 58.6% | 1.674 | 0% | 16.75 |
| Random | 1018 | 2.6% | 0.013 | 68.2% | 14.89 |

**Speed follow-up.** The tournament enumerator took at least 1 ms on 40 of 107,324 System 1 decisions, with a 19.76 ms maximum. In a separate [stress test](stress.json), six attackers facing six eligible blockers gave 13,327 choices. Constructing them and timing each score took 33.8 ms, including one individual score over 1 ms. The subsequent selection-only path in `chooseFast` precomputes pair scores, traverses the same partial matchings in the same order and constructs just the best block. It runs the inspector recommendation. The full enumerator remains available for explanations, referee checks and the published tournament.

The [separate comparison](fast.json) matched all 10,238 decisions across 192 self-play games, the inspector states and the crowded board. The new selector reached 0.019 ms p95 on those games and 0.233 ms p95 on 1,000 repeats of the crowded board. All these timed choices finished below 1 ms on this run. This is measured throughput on one machine, with no hard real-time guarantee. Use `npm run fast` to repeat and `node run.mjs stress` to inspect the full enumeration cost.

## Reading the tournament

Each of the six pairings gets all 192 recipes, four seeds each, with swapped controllers on the same initial states. There are 768 pairs per matchup, 4,608 pairs overall. Each side gets a two-school seeded constructed deck with 15 creatures, eight spells and 17 auto-allocated lands. This isolates battle decisions from draft skill. The 500-decision cap produced no draws. [games.csv](games.csv) indexes recipes from zero in timing, condition, reward order. Replicate numbers run from zero to three. Bot IDs in order are System 1, Random, Greedy and Two-ply. Each row includes winner, final turn, decision, opportunity and miss counts by seat, and a 32-bit rolling checksum of chosen action indices. [scores.json](scores.json) holds derived metrics and measured timing.

[policies.ts](policies.ts) enumerates legal casts by hand slot and target, one suggested payment each, every attack subset and every partial blocker matching, including declines and priority passes. It omits concession and alternate ways to tap the same price. Ties use the first enumerated move. The inspector runs that same evaluator in the browser. The four starting positions come from seeded duels. Adjusting weights only affects live rankings. The displayed probabilities normalize scores with softmax at temperature 3 for inspection. The policy chooses the maximum deterministically.

- Random samples uniformly from actions. Greedy favors immediate stats, direct damage, attacks and blocks. System 1 evaluates pressure, trades, resources and trigger opportunities without simulating a future state.
- Two-ply uses the real engine to simulate a root action and the next priority decision. Another decision for the same player maximizes the board score. An opposing reply minimizes it. The evaluation values life, board, hand size, lands and permanents. Unknown hands and draws remain unplayable in the forecast. This assumption misses hidden responses. The comparison applies to this specific search and evaluation function.
- The referee checks whether any single action on the true state wins immediately, including automatic passes. A different, nonwinning choice counts as a miss. Only positions offering a choice contribute. This can include opportunities the bot cannot identify with certainty, and excludes longer winning sequences.
- Wall time includes view construction, enumeration, scoring and choice, including forced moves. The referee, actual application and UI are outside the clock. Timing depends on hardware, garbage collection and scheduling. The 1 ms goal is assessed at p95. See the slow count and maximum for exceptions.
- Batch logistic Elo has mean 1500 and scale 400. Approximate 95% intervals use 1.96 standard errors of 192 recipe means, each covering all eight games for that matchup. These describe variation across the tested recipes. Neither intervals nor ratings measure human skill.

</details>

<details>
<summary>Reproduce locally</summary>

Open [studio.html](studio.html) directly. Everything needed for the page is embedded, including the actual Edition II TypeScript duel engine compiled to JavaScript. No server, model, key, paid inference, live set or production edit is involved. Engine revision `7b815730e2cdbe4e6a4f7de48122bc3d214e3e74`. See [the experiment plan](PLAN.md) for prior work and the search correction.

From this directory with Node 24, npm and Google Chrome installed, run the following. Dependencies are confined to this lab. Set `CHROME` for another local Chrome executable.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run page
npm run chrome
```

`npm run all` regenerates the oracles and tournament before testing and rebuilding. Allow several minutes for full-width search. Timing will vary. `npm test` type-checks, reruns the oracles, validates every paired row and aggregate, checks deterministic choices and branch isolation, replays both seats for one deal per timing per matchup (96 games), and challenges the oracles. `node run.mjs verify --full` replays every saved game after the positions have been built. The browser test checks the actual file under both palettes at 1440 and 390 CSS pixels with HTTP blocked. It records errors, network attempts, private-use or pictographic glyphs, and horizontal overflow. [chrome.json](chrome.json) records the verified states.

The initial tournament in [pilot](pilot/) is retained separately. The first implementation gave a projected next-move win the same terminal value as winning immediately, then allowed a board tie break to prefer waiting. The published run orders immediate wins first. No deck, seed or other bot changed.

</details>
