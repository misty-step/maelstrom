# Six worlds at the draft table

16 December 2026 · Automated rehearsal · Baseline `18fbfc4`

**Release Saltglass Reach, Sunken Cadence and The Mirror-Steeped Drift.** They offer three different reasons to change a pick. Break through a defense, decide whether to save a creature, or hold two spells for a surprise blocker. Together they avoid repeating the same trigger and reward. All three completed a full eight-seat rehearsal and a fresh draft could start from each archive.

## What the games showed

Each row covers 256 independent bot drafts and 4,096 games on seed 684037. All 24,576 games completed, and all 720 draftable cards were cast at least once. The pair range is the lowest and highest observed win rate among two-color decks. Decks were drafted, so rates reflect the bots’ choices and unequal sample sizes. Neither close-to-even seat results nor card coverage establish that every matchup is fair.

| Set | First seat wins | Pair range | Median turns | Games with a common offering an alternative | AI reviews / 12 |
|---|---:|---:|---:|---:|---:|
| [Saltglass Reach](https://maelstrom.mistystep.io/sets/saltglass-reach) | 53.3% | 42.4–55.8% | 16 | 3,432 | 12, 11 |
| [Sunken Cadence](https://maelstrom.mistystep.io/sets/sunken-cadence) | 51.6% | 44.4–54.3% | 16 | 1,439 | 12, 10 |
| [The Mirror-Steeped Drift](https://maelstrom.mistystep.io/sets/the-mirror-steeped-drift) | 49.0% | 40.9–57.0% | 16 | 2,288 | 10, 11 |
| Dawnline Terminus | 52.7% | 37.7–59.6% | 16 | 2,416 | 12, 12 |
| The Glazed Monsoon | 50.8% | 41.7–56.3% | 16 | 1,532 | 9, 11 |
| The Folded Tithe | 51.0% | 42.1–59.4% | 17 | 1,641 | 9, 9 |

Two independent AI readers saw anonymous card files in opposite orders using the [review rubric](protocol.md). These are uncalibrated judgments about the writing and play decisions. A separate review covered the 30 initial draft sheets at contact-sheet scale. No humans played or voted.

- **Saltglass Reach** rewards pushing damage through. Thunder-Sap Surge can bottle before damage, helping Orchard Rammer earn another flask. Watch for early leads that compound. Whale silhouettes recur across paintings.
- **Sunken Cadence** rewards a creature’s death with stored air. Mezzanine Air-Keeper can turn that loss into life immediately. The set has the narrowest observed spread, though the promised sacrifice strategy lacks ways to trigger it on demand.
- **The Mirror-Steeped Drift** creates a flying reflection for the second spell each turn. Holding Refracted Margin for Hush the Chorus can produce a surprise blocker. Watch for an accumulation of flying tokens.
- **Dawnline Terminus** was both readers’ favorite. Cinder-Track Recruiter rewards a solo attack while Bell-Tower Muster rewards going wide. Hold for a closer look at the red-blue deck’s 37.7% result.
- **The Glazed Monsoon** and **The Folded Tithe** both share Sunken Cadence’s death-to-stored-mana rule. Rebuilding with Gildseam Candle-Bearer and denying a harvest with Unfold the Claim have promise. Neither displaced Cadence. The latter brief also carried an adversarial instruction as inert player fiction.

## Did multiplayer hold up?

Eight isolated guest sessions per table passed hosting, picked 360 times, registered decks and played three elimination rounds. All seats agreed on a champion and a 40-card deck after the final. No winning list was exposed before completion. All measurements are from an isolated Worker with local D1. These durations measure automation and shared test-machine load.

| Set | Duels | Actions | Spells cast | Longest full pick cycle |
|---|---:|---:|---:|---:|
| Saltglass Reach | 7 | 638 | 124 | 393 ms¹ |
| Sunken Cadence | 7 | 741 | 114 | 1,954 ms |
| The Mirror-Steeped Drift | 7 | 621 | 117 | 738 ms |

¹ Eight independent headless browser contexts opened Saltglass packs, submitted the first pick through the interface and reopened the winner’s list. The 393 ms maximum covers the following 44 automated API cycles. The other two tournaments used isolated HTTP sessions throughout. Separate desktop and touch runs played solo through the browser. A first browser driver cycled damage assignment instead of confirming it. After correcting the driver, the run completed. A desktop opening hand previously hid two cards. Seven now fit at 1440 × 940 and the mobile hand offers paging and swipe.

## What repeated?

Six fresh single-Game-Master sessions used the [six briefs](briefs.json), seed 2505695731, no shared pool history, Gemini 4 Neon at medium effort, and a separate 512-game check per file before the larger probe. Five sets banked mana. Three coupled it to a creature dying. The original pitches already proposed several different outcomes, which points to selection as the next place to experiment.

We changed the opening question to ask for a common pick and counterplay in each pitch. We also asked the designer to consider a seeded reward outside the last two remembered payoffs. It can decline. We froze both variants, alternated which ran first, reversed order for the second seed and allowed exactly one design call per case. All 24 calls produced valid plans.

| Seed | Normal pitch, most common reward | Revised pitch, most common reward |
|---|---:|---:|
| 2505695731 | Stored mana 6/6 | Stored mana 4/6 |
| 684037 | Stored mana 5/6 | Stored mana 4/6 |

Both seeds cleared the opening test of lower concentration with no invalid plans. Eight of twelve revised pitches still banked mana. These were opening turns, with no downstream art or play. The painted campaign tested a single version, so there are zero full paired results and no basis to promote the challenger under the [full-set protocol](protocol.md). Paid generation remains on the incumbent. Retire these exposed briefs as holdouts for future changes.

## Cost and reproducibility

The four capped, non-renewing key usage readings at revocation totaled **$16.9969**. The six full designs, renders and reviews accounted for $15.0088, the isolated opening comparison for $1.9881. These readings can lag. Separate call receipts recorded $8.8561 writing, $0.8517 visual review and $2.1173 pitch comparisons. The Nano Banana 3 CLI estimate for 42 sheets at $0.12 each was $5.04. Provider readings and per-call estimates are alternate accounting views. All temporary keys were revoked. There were no customer orders.

Two art preflights needed a corrected local path. The first local image adapter also skipped proof review. We corrected the adapter, reused the five draft sheets per set and ran the original Game Master’s proof step for each file, replacing its last sheet. The 42 renders include the six superseded sheets. The final manifests have 128 assigned tiles each, including five lands and three tokens. Assignment does not guarantee perceptual uniqueness.

Use [the evaluation guide](README.md) for instructions. `evals/pitch.mts` accepts an ideas JSON file, unused output path, seed and either `baseline` or `challenge`. Each invocation is billable and needs a provider-capped key. Set `PITCH_VARIANT=challenge` for a fresh full writing trial using the same experimental opening. Only evaluation code loads this option. The included [measurements](draft-night.json) contain aggregates and no credentials or player identities.
