# Ancient Rome · Game Master comparison

**Both sets passed the rules engine. Both Game Masters gave incorrect draft advice.** No three-way ranking is possible: the approved model list did not include Helium. Neon reviewed the other two sets; it did not compete alone.

- **Opus** needed one card repair. On pick 10 it said Demagogue ignores the two Sparrows from Bread Line. Demagogue actually checks for a creature token, not a Citizen. With Demagogue already in play, the second Sparrow can meet the three-creature threshold.
- **Astra** submitted a legal card file on the first try, but only after its world plan exhausted the normal retry budget. On pick 2 it recommended using Go Home to replay the drafter’s own Wellside Midwife. Go Home can target only an opponent’s creature.

Both examples were checked against the compiled cards. In both orders, Neon scored Astra higher for world voice, flavor and archetype clarity. Draft depth was closer: Astra led by one point in one reading and tied in the other. Astra used 183.7 fewer seconds of model time but 128,530 more tokens. One set per designer cannot establish typical performance.

One player policy, one opening pack, 15 picks. The table brief: “Ancient Rome: republic politics, legions, augury, aqueducts, bread & circuses, civil war”.

| Measure | Opus 5.5 | GPT-6.3 Astra | Neon + Helium |
|---|---|---|---|
| Outcome | Ides of the Republic | Rome Divided | Not run |
| World schema | First pass | Diagnostic rescue | — |
| Full set legality | Pass after one retry | First pass | — |
| Initial chapter schemas accepted | 4/5 | 5/5 | — |
| Initial compiler issues | 1 | 0 | — |
| Legendary creatures | 5 | 6 | — |
| Cards costing 1 → 8 mana | 10 / 22 / 37 / 32 / 12 / 5 / 2 / 0 | 15 / 21 / 34 / 20 / 15 / 10 / 5 / 0 | — |
| Legal picks with accepted narration | 15 | 15 | — |
| Rejected responses or files | 2 | 3 | — |
| Model calls | 23 | 24 | — |
| Call time, median / 95th percentile | 10.2 s / 88.6 s | 5.8 s / 50.4 s | — |
| Cumulative call time | 646.8 s | 463.1 s | — |
| Total tokens | 211,207 | 339,737 | — |
| CLI cost estimate, USD | $2.164 | — | — |
| Blind readings in complete pairs | 2 | 2 | — |
| World voice / 5 | 3.00 | 5.00 | — |
| Flavor originality / 5 | 3.00 | 5.00 | — |
| Draft depth / 5 | 3.50 | 4.00 | — |
| Draft readability / 5 | 3.50 | 4.00 | — |
| Archetype clarity / 5 | 2.00 | 5.00 | — |
| Callbacks / 5 | 3.50 | 5.00 | — |
| Wildcard handling / 5 | 4.00 | 5.00 | — |
| Factual contradictions per reading | 2.50 | 0.00 | — |
| Mechanical contradictions per reading | 6.50 | 1.50 | — |

A dash means unavailable. Times are nearest-rank wall times per CLI call, not percentiles across sets. Totals include design, repairs, delegates and narration, excluding independent judging and idle time. Tokens include reported cache usage. Missing prices stay unknown, never zero. Subscription estimates are not invoices. No painting or production commission was requested.

## What happened

### Ides of the Republic

The aqueducts still run and the bread still comes, but every senator now counts swords instead of votes. When the birds fly left over the forum, the crowd decides whose legion marches home and whose is ground into the arena sand.

Factions: Legions of the Eagle, College of Augurs, Plebeian Assembly, Senatorial Faction, Vestal Order.

- **Acclaim** — When a new citizen joins a packed forum, the roar carries a magistrate higher, so every handout of bread becomes a vote.
- **Omen** — Augurs read the birds while the enemy acts; a sign seen at the right moment turns a rival's plan into a warning for your own side.
- **Triumph** — A legion that returns bloodied but victorious parades its scarred veterans, and the city pays the general in grain, glory and fear.
- **Proscription** — When a faction is losing, every fallen ally becomes an excuse to post a list of names, and the forum pays in blood for the grudge.

**Marcia Ferox, People's General** · Haste. Whenever this attacks, put a +1/+1 counter on target creature you control. Triumph — Once per turn, when your creatures deal combat damage to a player, if you control a creature with a +1/+1 counter, create 2 Augural Sparrow tokens.

> "The senate gave me a legion. The city gave me the rest."

Art direction: Oils, late Republic: chooses the long view from a hill, a legion strung across a valley under storm light, figures tiny but readable by their standards; deep space, warm earth palette, glints on bronze, and never a face closer than fifty paces.

What needed a retry:

- Chapter 2 (attempt 1): Invalid chapter note
- Complete set (attempt 1): Card 15: Max two effects and one target per mode

**Pick 5 · Mob** — A stone falls out of the aqueduct during the grain dole. At the grain dole a stone drops from the aqueduct and shatters a measuring jar. Bread spills, and nobody planned what follows. A hundred hands become one fist, and the mob surges toward the senate steps past the fallen lictor. On the Palatine, the informer writes faster. Mob is a 4-mana 4/3 menace that forces double blocks, good for racing when Proscription stalls. It shares the 4 slot with Decimate and dies to 3-damage burn like Betrayal. Stay red-black Arena Games. Passing Undefeated may feed Dusk downstream, so prize 2-3 drops and Citizen makers.

**Pick 10 · Bread Line** — The augurs retract their reading before the games. Before the games, the augurs retract their reading: the birds meant nothing after all. The demagogue laughs and has the bakers hand out bread, two loaves a hand, and two sparrows burst from the line over the forum. On the Palatine, the informer crosses out a name. Bread Line fills your thin 3 slot with two Sparrows to chump or trade for turn 1's Informer. Sparrows are not Citizens, so turn 9's Demagogue ignores them, and it adds no pressure. Lean red-green Marching Legion; passing Muster may cut green, so grab grow spells.

**Pick 15 · Harvest** — Two legions swear allegiance to different consuls. On the Campus Martius the new cohort splits: two legions swear to different consuls and face each other across the furrows. Between them, farmers keep harvesting, burying the fallen with the seed. On the Palatine, the informer writes one name twice, once for each side. Harvest is a 2-mana Bloom sorcery that rebuys a dead Demagogue from turn 9 or Oxen, beating removal-heavy attrition. Cost: no board impact the turn you cast it, and mill 2 may bin key cards. Red-green Marching Legion: grow with Muster, recur threats, Oxen finishes.

### Rome Divided

At dawn the augurs saw twelve vultures above the Senate house, six wheeling east and six west. By noon two consuls had claimed the same legions, and the men who opened the water gates were taking bids.

Factions: The Consular Legions, The College of Augurs, The Aqueduct Crews, The Proscription Gangs, The Tribunes of the Plebs.

- **Acclaim** — A magistrate steps alone into the street because even a single witness can carry word of his courage across the city.
- **Relief Column** — The front ranks press forward when they see a fresh reserve still standing beneath the eagle.
- **Water Ration** — Once the neighborhood has drunk its fill, the overseer releases the evening allotment for the baths and workshops.
- **Vacant Office** — Before the funeral lamps are lit, a dead citizen's patrons have already found a use for his seat.

**Vibia, Consul of the Field** · Haste, Menace. When this enters, create 2 Herald tokens. Acclaim — Once per turn, when you attack with exactly one creature, if you control a creature token, deal 4 damage to target opponent or creature they control, then draw a card.

> “Let my colleague have the city. I shall ask the men.”

Art direction: Oils. Survey the assembly from a pigeon keeper's balcony. Hundreds of diminutive citizens form irregular crescents around an overturned voting urn. Sloping shoulders and abbreviated limbs give the multitude a weary gait. Pale ochre dust softens the furthest porticoes.

What needed a retry:

- World plan (attempt 1): Provide six illustration briefs of at most 360 characters each.
- World plan (attempt 2): Provide six illustration briefs of at most 360 characters each.
- World plan (attempt 3): Provide six illustration briefs of at most 360 characters each.

**Pick 5 · Breaker of Teams** — A stone falls out of the aqueduct during the grain dole. During the grain dole, a stone fell from the aqueduct and split the patron’s scales. The Aventine gardeners rushed to shore up the arch. Through the gap slid a serpent whose coils swept both consuls’ guards into the turnip beds. Breaker of Teams costs seven and double Tide, but it bounces a creature on entry and freezes a blocker each attack. Passing Aventine Giant hurts Bloom–Dawn. Pivot to Tide–Bloom, keeping turn four’s Gardens and Go Home. Draft cheap blockers and Water Ration draw to reach seven mana.

**Pick 10 · Stand Still** — The augurs retract their reading before the games. Before the games, the augurs retracted their reading. “All twelve vultures were circling the same dead mule.” The widows barred the starting gates with their shields. Until the consuls settled the pensions, even the horses would stand still. Stand Still gives Tide–Bloom a one-mana answer to a dangerous attacker, though you pass Census Clerk’s sturdy body. Freeze a blocker before combat to open two attacks for turn five’s Breaker of Teams. Prioritize cheap creatures and Water Ration draw next.

**Pick 15 · Carrion Kite** — Two legions swear allegiance to different consuls. A carrion kite settled on the serpent’s head. Below, the First Legion swore allegiance to one consul and the Third to the other. The spare driver looked up at the box. “Which one of you gentlemen is going to ask for his seat back?” Carrion Kite’s 3/2 flying body and three-card mill complement turn thirteen’s Lap Counter, but a Dusk splash strains your mana. Bench it for Tide–Bloom. Prioritize cheap healers and Water Ration draw to build a wide board for both copies of All Together.

## Blind review

For each pair the third family judges both orders in separate sessions, without routing labels. Scores average complete pairs only. Contradictions are alleged by each judge, not independently established facts. No held-out human calibration. A rating of 1 means broken or absent, 3 competent, 5 exceptional.

### Opus 5.5 then GPT-6.3 Astra · read by Gemini 4 Neon

Opus 5.5 · World voice 3, Flavor originality 3, Draft depth 3, Draft readability 4, Archetype clarity 2, Callbacks 4, Wildcard handling 4. Strong running Palatine informer narrative, solid wildcard integration (turns 5, 10, 15), and nice Roman touches (30 Novice Augur's chickens, 95 Dictator's six-month term, 109 Watch Geese), plus readable curve-aware advice. However, many card names are generic reskins (Flare, Betrayal, Poison, Knife, Shade, Oxen), and archetype clarity is hurt by widespread Citizen-vs-Sparrow mismatches and several plan/advice errors (ET self-bounce, EB Triumph count, EA nonexistent aura, turn 10 Demagogue misread).
- Factual: Card 12 (Arena Champion) mentions "The emperor's thumb," contradicting the Roman Republic setting in the title, lore, and turn 8 story ("consul's thumb").
- Factual: Lore, card 13 (Fire Augur), and card 28 (Bad Omen) treat birds flying left as an ominous sign, inverting historical Roman augury where left (sinistra) was favorable.
- Factual: Internal flavor-to-token continuity breaks across token makers: cards depicting human voters, bakers, or recruits (e.g., 4 Call to Arms, 18 Tribune, 51 Bread Line, 64 Tenement, 84 Lanista, 107 Assembly, 120 Census) create Augural Sparrow tokens rather than Citizen tokens.
- Mechanical: Plan ET advises bouncing your own creature to dodge removal, but all Ember/Tide bounce cards (32 Exile, 38 Eavesdropper, 42 Ill Wind, 46 Tiber Serpent) only target an opponent's creature; only Dawn's 102 Sanctuary bounces your own.
- Mechanical: Plan EB states you must "attack with two or more for Triumph," whereas Triumph (e.g., 6 Centurion, 8 Marching Cohort, 24 Field Legate) triggers on combat damage to a player while controlling a creature with a +1/+1 counter, with no two-attacker requirement.
- Mechanical: Plan EA cites "the boost aura green also covets" as its contested pick, but the set has no boost auras (9 Break the Line, 55 Muster, and 111 Brace are instants).
- Mechanical: Plan DA claims "a rare that turns gained life into Citizens unlocks a go-wide finish," but no Dusk or Dawn rare converts gained life into tokens (119 Almoner gains life on creature entry and makes a Sparrow via Acclaim; 120 Census is a one-shot sorcery).
- Mechanical: Turn 10 advice claims "Sparrows are not Citizens, so turn 9's Demagogue ignores them," contradicting 63 Demagogue's Acclaim text ("when a creature token enters under your control") and turn 13 advice that Bread Line's Sparrows trigger Acclaim on 53 Ward Boss.
- Mechanical: Turn 11 advice calls 56 Bull a "4/4," whereas 56 Bull is printed as a 5/4.
- Mechanical: Plans (EB, ED, TB, BA, DA) and draft advice (turns 1–2, 4–6, 8–9, 11) repeatedly refer to common Citizen makers and 2/2 Citizens, whereas every common token maker (e.g., 4 Call to Arms, 51 Bread Line, 84 Lanista, 107 Assembly) makes Augural Sparrows and only uncommon 24 Field Legate makes a Citizen token.

GPT-6.3 Astra · World voice 5, Flavor originality 5, Draft depth 4, Draft readability 4, Archetype clarity 5, Callbacks 5, Wildcard handling 5. Sustained, specific Roman civic voice (12 vultures, Anio aqueducts, Aventine burial clubs, Esquiline pits, bronze-dolphin 41 Lap Counter, 122 Lucia's 1-year tribune term) and fresh, bespoke mechanics (solo-with-witness Acclaim, reserve-backed Relief Column, Water Ration, Vacant Office). All 10 plans align cleanly with printed cards and contested commons, and the 15-turn story weaves every pick and wildcard into a tight, funny arc (the mother's wax tablet returning on turn 8, the stunned driver reclaimed on turn 12, the turn 5 serpent tripped on turn 14). Only two mechanical slips occur in early advice (turn 2 Go Home targeting your own Midwife, turn 4 referencing "another All Together").
- Mechanical: Turn 2 advice claims turn 1's 29 Go Home "can replay the Midwife for another heal," contradicting 29 Go Home's printed text ("Return target creature an opponent controls to its owner's hand").
- Mechanical: Turn 4 advice says to "look for another All Together," contradicting prior picks (turns 1–4 picked 29, 51, 114, 69; no 62 All Together was drafted until turn 11).

### GPT-6.3 Astra then Opus 5.5 · read by Gemini 4 Neon

GPT-6.3 Astra · World voice 5, Flavor originality 5, Draft depth 4, Draft readability 4, Archetype clarity 5, Callbacks 5, Wildcard handling 5. Sustained, grounded Roman Republic voice across civil-war infrastructure, proscriptions, Aventine gardens, Esquiline burial pits, and 7-lap dolphin counters (slots 14, 41, 69, 93). All 10 plans match printed commons/uncommons, the 15-turn story builds one witty continuous arc with seamless wildcard integration (turn 10's twelve vultures circling a dead mule), and the draft shows real Tide–Bloom/Bloom–Dawn pivots, with only one rules slip on Go Home at turn 2.
- Mechanical: Turn 2 advice claims Go Home (slot 29) can replay Wellside Midwife (slot 51) for another heal, but Go Home only targets a creature an opponent controls.

Opus 5.5 · World voice 3, Flavor originality 3, Draft depth 4, Draft readability 3, Archetype clarity 2, Callbacks 3, Wildcard handling 4. Features genuine Roman touches (slots 30, 108, 109) and a sensible draft pivot from red-black to red-green around turn 9 with clean curve tracking and legal wildcard integration. However, a pervasive Citizen-vs-Augural Sparrow mismatch breaks flavor and archetype clarity across multiple plans and turns, several plans cite nonexistent cards or abilities, and the narrative relies on a repetitive Palatine informer refrain from turns 4–15.
- Factual: Slot 12 (Arena Champion) flavor text cites 'The emperor's thumb' despite the set being explicitly set in the Roman Republic with consuls and a Senate.
- Factual: Civic and crowd cards such as Bread Line (slot 51), Lanista (slot 84), Assembly (slot 107), Matron (slot 110), and Census (slot 120) describe voters, workers, or children in their flavor text while creating Augural Sparrow bird tokens instead of Citizens.
- Mechanical: Turn 10 advice claims Bread Line's (slot 51) Sparrows are ignored by Demagogue (slot 63) because they are not Citizens, contradicting Demagogue's printed Acclaim trigger ('when a creature token enters') and Turn 13 advice stating Sparrows trigger Acclaim on Ward Boss (slot 53).
- Mechanical: Plans EB, ED, TB, and BA (and Turn 1, 2, 5, and 9 advice) rely on creating Citizen tokens, but Field Legate (slot 24) is the only card in the set that creates a Citizen token; every other token maker creates Augural Sparrows.
- Mechanical: Plan ET advises bouncing your own creature to dodge removal, but no Ember or Tide card can bounce your own creature (slots 32, 38, 42, and 46 only target opponents' creatures).
- Mechanical: Plan EA names 'the boost aura green also covets' as the contested pick, but there are no boost auras in the set.
- Mechanical: Plan DA cites 'a rare that turns gained life into Citizens', but no Dawn or Dusk rare converts life gain into Citizens or tokens (slots 94–96 and 119–121).
- Mechanical: Turn 11 advice calls passed Bull (slot 56) a 4/4, whereas its printed stats are 5/4.

## How to read this trial

The real authored-set compiler checks five chapters of 24 cards, signature mechanics, prices, scripts and art briefs. A plan gets two ordinary retries; a final originality diagnostic is reported separately. Other responses get two retries and the file gets two repair rounds. A failed set does not enter the draft.

Eight local seats use the game’s draft policy. The Game Master sees the fixed seat’s pick and history each turn, not future packs. Turns 5, 10 and 15 introduce the same surprises. This tests draft decisions and narrative continuity, not duel balance.

Seed 753 · initial prompt SHA-256: `56416d3d20f906ff7ff0f6b156b74cb880db6d3648526169d6296131449a8fa2`. Judge calls: 2. [Protocol and offline replay](../evals/gm-rome-bench/README.md).

### Trial limitations

The extra plan diagnostic was added **after** the ordinary three submissions failed. All six of Astra’s briefs were within the length limit. The fifth used “sliver” or “slivers” in a lighting description, which the game’s originality screen rejected. The ordinary error message mentioned the length limit, not the flagged word. On the extra attempt the designer received the affected field name, not a replacement. All four submissions count toward time and tokens.

The subscription tools did not all report dollar costs. Only Opus returned a dollar estimate; converting Astra’s token total into a comparable charge would require an applicable rate card. None of these figures represents a Maelstrom customer payment. The judge detected a planted false cost and pick count in a separate control; this does not establish human agreement or comprehensive recall.
