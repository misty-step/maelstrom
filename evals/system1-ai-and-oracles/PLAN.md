# Before execution

The capture ledger in supercortex §3 pairs legal moves with executable card
oracles. The [December 20 benchmark](https://research.mistystep.io/experiments/maelstrom-system1-bot-eval)
tested paid macro decisions in Bell over 18 pairs. The earlier Blood port
checked replay parity. tests/mechanic.test.ts counts distinct wording and
samples interactions. Neither parity nor matching the bot's own forecast
establishes agreement with printed rules. Following spellbook/evals, fix
the comparisons before scoring. The [strategy game competition](https://legendsofcodeandmagic.com/COG22/)
suggests separating card selection from battle policy. Keep decks fixed.

1. Can an independent reading of all 192 Edition 2 sentences predict actual
   deltas, including threshold, suppressed and signature cases? Use directed
   witnesses over random play for rare triggers. Distinguish shared card
   omissions from broken recipes. Each discrepancy needs both a print source
   and a replayable engine witness before recommending a wording or rules change.
   Challenge the suite with isolated mutations. A missed mutation weakens the
   corresponding conclusion and calls for another assertion.
2. Can a public-state heuristic beat uniform and immediate-value play, and at
   what loss to two decisions of search? All six matchups, four deck seeds per
   recipe, both seat assignments. Keep a fast candidate only if it beats both
   simpler controls on paired score and p95 is under 1 ms including enumeration.
   Report tail exceptions and missed immediate wins separately. No fitting on
   the results. Abort on illegal action, retain capped draws.
3. Can someone trace a discrepancy and change a decision offline? Compared
   a heat map, a replay timeline and a typeset casebook. Choose the casebook
   because shared restrictions would flood a heat map. Block hand-in on a
   broken filter, stale ranking, missing evidence, network request, console
   error or overflow in either palette at either requested width.

## Correction after the first tournament

The first search scored a terminal win at 100,000, but allowed the immediate
board tie break to lift a projected win above that. It missed 2,556 of 3,963
immediate chances. Keep the pilot in pilot/. Does System 1 still beat a search
that ranks a certain immediate finish ahead of every deferred win? Fix terminal
ordering and apply the tie break only to nonterminal scores. Run the same
schedule with all other policies unchanged. Use this corrected comparison
for reporting even if the ranking reverses. For speed, skip the rest of a
root search only after reaching the maximum possible value.

## Latency follow-up

The pilot exceeded 1 ms on a small number of full decisions. Does the
per-action scorer itself exceed the budget when every blocker is eligible?
Time every single score separately after enumeration on a 6 by 6 board and
the four inspector states. Keep this separate from the main wall clock.
If full selection overruns while individual scores stay fast, optimize
formation enumeration before changing the heuristic.

The original scoring stress case took 33.8 ms including enumeration and
per-action clocks. Test an equivalent selector that precomputes the score of
each blocker pairing and only constructs the winning formation. Require exact
action agreement on all four examples, the full board and 192 seeded self-play
games before reporting its timed distribution. Keep the tournament clock
unchanged. This tells us whether object allocation can be avoided without
changing play, and whether to retain the separate fast selection path.

## Extending coverage beyond Edition II

Phaedrus wants each set to have its own rules alongside familiar abilities.
Can a set bring an executable example without fitting the older rule
vocabulary? Compare a shipped Bell card and two in-memory designs using
different triggers, negative cases and actual engine transitions. Prefer
independently authored examples over extending the old axes or deriving
expected behavior from compiled effects. Keep this runner only if a new
module needs no edit to the catalog, and if changed wording and wrong
outcomes are detected. Check the report again with the evidence folded
and expanded on both screens. Keep the tournament tied to Edition II.
