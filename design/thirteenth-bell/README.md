# Wild Magic · A different draft every night

_A design proposal with one draftable set, three playable decision studies and twelve cards from a second world._

**The test for a new set is the conversation on the way home.** A player should be able to describe the pick they regret, the line they found and the thing their friend's deck did that they hadn't realized was possible. If the story still makes sense after swapping in last night's card names, we changed too little.

## Start at pick one

Open the portable study, choose **Open a pack** and find these three cards. The opening is deliberately reproducible. After this draft, **New draft → Fresh packs** reshuffles the same study set. **Replay opening** restores the example. The proposed live generator would commission a new set for a new night.

| A defensible pick                                | What you're betting on                                                                                                 | What you pass                                                                |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **Cut the Thread** · Dusk instant                | Cheap removal will make almost any Dusk deck. If something dies before resolution, it kills a bigger creature.         | A two-school engine someone else may start drafting.                         |
| **The Ticking Tax** · Ember and Dusk enchantment | Every turn can become a chance to turn a sacrifice into damage. You need cheap payments and effects worth paying for.  | A flexible answer, and the option to stay undecided.                         |
| **Escrow Beetle** · Bloom 2/2                    | You're keeping three futures open. Trade it for mana, sell it for cards, or use its death to pay for a huge next turn. | Raw power now. It is a weak late draw if you never find a use for the Hours. |

One real line from opening 450 starts with The Ticking Tax, Coal-Tongue Pup, Tomb-Roof Gargoyle, Moth Undertaker, Hollow Auctioneer, Debt Collector, The Buyback and Stoke the Kiln. At pick nine **Doomsday Appraiser and Kiln Runner both come back**. Take the Appraiser if you want more damage from a single sale. Take the Runner if you need an early body and a way to break an Hour on demand. The two cards disagree about what your deck is missing. Seeing them again is evidence about the other seven seats, never a guarantee.

### Three places to put the complexity

| Direction                              | Good moment                                         | Risk                                         | Decision                                            |
| -------------------------------------- | --------------------------------------------------- | -------------------------------------------- | --------------------------------------------------- |
| One law everyone obeys                 | The table learns a twist in seconds                 | Every deck races to exploit the same trigger | Keep for an occasional special event                |
| Every card has a new exception         | A rare can invert expectations                      | Reading fifteen cards feels like homework    | Concentrate exceptions at higher rarity             |
| Familiar actions share a scarce object | Two decks fight over a common for different reasons | The object can feel compulsory               | **Start here.** Provide viable decks that ignore it |

The current design has one `keyword`, one `effect`, and one possible signature per card. [Card typing and extra rules](../../src/edition.ts) also look at the art slot. The [world mechanic](../../src/mechanic.ts) combines eight timings, six conditions and four rewards. That's a useful vocabulary for a shared effect. An artifact that slowly eats your graveyard, a creature that inherits strength and a trader who wants things to die need their own behavior. Keep the illustration, collector number and spelling of the name entirely outside the rules.

## 1 · What repeats

Keep the social ritual. Invite friends, contribute an idea, discover the world, draft simultaneously, build privately, play one-on-one and compare decks afterward. Use familiar resource costs, combat tricks, bluffing and responses in an original game. Make the timing legible enough that an experienced drafter can predict a result before committing.

**Draft.** Three 15-card packs per seat. Choose one card at a time. Everyone locks privately, then the server passes the packs left, right and left. A player can review earlier picks while waiting. A pack returns at pick nine with eight seats. Keep the same eight draft seats when two friends play, offering six virtual drafters by default. Otherwise two people see almost the same cards repeatedly. Let hosts choose a small table instead. Only participating players enter the bracket unless the host asks for bot opponents.

**Deck.** Start with 23 drafted spells and 17 supplied basic lands. In a full version, allow any mix totaling 40 and keep all unplayed picks as the sideboard. Multiple drafted copies are legal. Show early creatures, actual colored costs, interaction, and spells stranded by the current lands. Offer a playable suggestion and the tradeoff behind the last cut. Keep manual edits. Let the drafter draw sample hands. The study demonstrates the 23/17 split, swaps, automatic lands and random hands.

**Opening.** Test seven random cards and an explicit mulligan. Each redraw is a fresh seven, then bottom one card per redraw when keeping. Start at 20 life. The starting player skips their first draw, the other draws one. Compare the result to the current curated opening before changing saved games. Track mulligans, games with no meaningful turn-three play, and how often the player on the draw recovers. Never secretly change individual draws in response to the score.

**Mana.** One land play per turn in either main phase. Each ready basic can tap for one mana of its school. A numeral accepts any mana. A school symbol needs that school. Show the proposed payment and let the player preserve the color of a trick. Unspent mana expires as its phase or step ends. A land play is a special action and does not invite a response. Triggers from it can be answered.

**Turns.** Untap, upkeep, draw, first main, opening of combat, attackers, blockers, combat damage, second main, end step, cleanup. Current games already have real payment, responses and some postcombat actions. The proposal expands the available windows. Automatically pass empty windows with optional stops before combat, blocks and the end step. Keep the same visual rhythm whether a rival holds a trick or has no legal response.

**Interaction.** Select a mode, targets and payment. A canceled preview spends nothing. Committing spends costs immediately, including sacrifices. Put the spell or ability on the stack and add resulting triggers above it. Give the active player first ordering of their own simultaneous triggers, then the defender orders theirs above those. Let each side respond. Two successive passes resolve the latest item only. Recheck targets, resolve legal portions and do nothing if every required target is gone. A countered spell still counted as cast. A copy on the stack was never cast. A paid cost stays paid. A trigger can survive its source.

**Combat.** Declare the attacking group together. Tap attackers unless they have Vigilance. A creature must have been under your control since your turn began to attack or pay its own tap cost, unless it has Haste. After responses, assign blockers together. A ready creature blocks one attacker by default. Permit multiple blockers on an attacker. Show legal blocks, projected losses and damage distribution, and allow manual assignment. Assign lethal to each blocker before sending excess through with Trample. Once blocked, an attacker stays blocked if its blockers disappear. A creature entering after blocks can't join that block. Clear marked damage and temporary modifiers in cleanup together. Check lethal damage, zero toughness and life before the next decision. Simultaneous lethal is a draw. A failed draw from an empty deck loses the game.

**The table after the draft.** Offer one quick elimination bracket and a three-round option with opponents on similar records, avoiding repeats. A bye counts as a win and rotates. Play one game by default, with an optional best of three and sideboarding between games. Let eliminated players follow public results. Hide hands, pools and logs that reveal choices until the last relevant match ends. Then show a replayable pack path, the card that came back, both final decks and one turning point per match. Save the set and its art intact. Give it a deliberate **Play this set again** action beside **Invent another world**.

## 2 · What changes

Start each night by turning a sentence into a difficult choice.

> At midnight you can buy an hour of tomorrow. The market closes at the thirteenth bell.

**Bottle N** creates N Hour artifacts. At the start of your first main phase, sacrifice all your Hours together. Each yields one mana that pays generic costs only in that phase. This automatic payment precedes the first response window of the phase. You may still spend your Hours during upkeep. The payment is one event, regardless of how many Hours you break.

**Crack** is an activated ability costing one Hour. Use each printed Crack ability once a turn at instant speed unless the text narrows the window. Sacrificing an Hour for any reason breaks it. Destruction and returning one to hand do not. A spent Hour cannot also buy mana. Separate payments are separate events. Once-per-turn rewards still fire at most once.

**Bequeath N** puts N lasting +1/+1 counters on another target creature you control when the donor dies. Pick a surviving recipient when the trigger is created. If that creature leaves, the counters are lost. Two instances trigger separately. A creature that returns is a new object. Counters, damage and attachments stay behind.

**Second spell** rewards sequencing. Each player counts their own spells separately each turn. A turn starts with both counts at zero. A second spell on an opponent's turn is especially valuable. A **Moth** is a 1/1 flying creature token and a **Porter** is a 2/2 creature token. A token can die and cause triggers. It ceases to exist after leaving play.

The set's conflict lives on the cards. Both players are free to ignore time and fight over the air with paper Moths. Nobody has to remember an invisible worldwide bonus.

### How the ten decks interfere

| Pair          | Plan and shared common                                                                        | The counterplay to draft                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Ember + Tide  | Save **Pocket the Rain** for a second cast that sends Wick Acrobat over a blocker             | Make the spells happen on different turns                                                                   |
| Ember + Bloom | Trade **Escrow Beetle** before sunrise to pay for Redglass Leviathan                          | Bounce the creature after its funding expires                                                               |
| Ember + Dusk  | Pay **The Buyback** with an Hour while The Ticking Tax is watching                            | Remove the collector before they pay or force the sale on the wrong turn                                    |
| Ember + Dawn  | **Receipt Folder** provides two attackers toward a group attack                               | Remove the third body before declaration. A Moth created already attacking can't satisfy an earlier trigger |
| Tide + Bloom  | Hold **Bottle Diver**'s Hour through the end step, then use it for a large spell              | Force them to use their last Hour for a rescue                                                              |
| Tide + Dusk   | **Canal Listener** stocks a graveyard. Names for Sale retrieves a card for The Sunken Archive | Race their setup or move the card before retrieval                                                          |
| Tide + Dawn   | Cast **Bellhop** in response to removal. Recast Gilded Glider for another Moth                | Force a choice between rescuing a body and blocking                                                         |
| Bloom + Dusk  | **Bridgevine Stag** dies to pay Hollow Auctioneer. Its counters can grow a different attacker | Exile the donor or remove the intended heir                                                                 |
| Bloom + Dawn  | **Bellboy of Brass** grows a cheap body. Move the counters after blocks with The Long Graft   | Interrupt the transfer or block the small flier                                                             |
| Dusk + Dawn   | **Graveyard Shift** leaves a Moth. Later, even losing the Moth can drain life                 | Return tokens to hand to erase them without a death                                                         |

### The reusable rules vocabulary

A card should ask one understandable question at common. Uncommons link two actions. A rare can change the value of ten earlier picks. A mythic should invite a story and still have an answer. Keep short cards in the file so people have time to notice the complicated interactions.

| Family         | Reusable pieces                                                                                    | Test them together                                                                                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Evasion        | Flying, Reach, Menace, extra blocking capacity                                                     | A creature with Flying and Menace needs two legal blockers. Granting Flying after blocks leaves the block intact                                                             |
| Tempo          | Haste, Vigilance, Ambush, tap, untap, skip the next untap                                          | An Ambush defender can block before declarations. Vigilance leaves an attacker available to pay a tap cost                                                                   |
| Damage         | Shield, Venom, Lifesteal, Trample, Double strike, fight                                            | With Venom and Trample assign one lethal point to a blocker before the excess. Shield can prevent that point, leaving the blocker alive. Lifesteal counts actual damage only |
| Death          | Sacrifice, dies, banish, return, last known counters, Bequeath                                     | An exiled donor gives nothing. An inherited bonus can outlive the creature that granted it                                                                                   |
| Time and cards | Draw, discard, mill, view and reorder, play until a deadline, return from the graveyard            | An exiled card used as payment is gone before responses. A temporary permission does not grant an additional land play                                                       |
| Construction   | Choose a mode, pay an extra cost, reduce a generic cost, make a token, copy a spell, move counters | A copy keeps the mode and amounts. It can change targets only when explicitly permitted                                                                                      |
| Permission     | Main phase only, once per turn, first matching event, while present, until end of next turn        | Track the limit per ability and source instance. An absent artifact cannot grant a bonus retroactively                                                                       |

Give the inspector the exact cost, trigger, affected player, legal targets, timing, duration, remaining uses and two concrete examples. Put the short clause on the card. During a duel show what is pending, who can act and what will change if everyone passes. Let a player inspect what happened afterward. The bot, preview, replay and server should all use the same rules.

## 3 · What to generate before the cards

1. **Extract the table's ideas.** Ask for images and a conflict. Capture a subject, an action and a consequence per contribution. If someone asks for a library on migrating mountains, a librarian can ride, a mountain can carry and a book can be lost. Give each player a recurring motif and a mechanic they can point at. Confirm the one-sentence pitch while design runs.
2. **Try three alternatives.** For a market selling time, compare bidding life for unique lots, changing the timing of spells, and stockpiling tomorrow's mana. Bidding creates repeated interruptions. Moving timing windows makes every interaction harder to predict. The Hour leaves a visible price and works on both turns. Reject candidates that pay out automatically for playing normally.
3. **Design opposing decks first.** For each pair identify its route to victory, cheap setup, payoff, safety valve, backup plan and a common it must fight another pair for. Write one game it loses as well as one it wins. Make five mono-school identities and ten intersections. Let two pairs win while ignoring the signature mechanic. Never require opening a particular rare.
4. **Write the commons.** Start with a small playable draft, including cheap creatures, a way through a stalled board, interaction, filtering, fixing and answers to major permanents. Then write the uncommon that signals each pair. Let a rare violate an expectation the commons taught. Edit for readability at actual card size. Remove a clause when a choice survives without it.
5. **Try to break the set.** Find combinations of cost reduction, recursion, copying, resource production and repeatable sacrifice. Reject a repeatable cycle with no diminishing resource. Simulate ordinary drafting, forcing each pair, cutting an opponent, pivoting late and picking for raw power. Compare those to mixed human tables. Fix the weakest commons before adding a stronger rare.
6. **Commission the paintings after the designs settle.** Pass the title, subject, action, mood, recurring object and one visual consequence of the rules into each brief. Save a scene contract for every card. Review the crop in the frame and at inspection size, then publish one immutable edition.
7. **Compare with the group's history.** Ignore cosmetic differences when comparing behavior. Compare the central decision, deck plans, action sequences, costs and payoff relationships. Regenerate a repeated engine even if its name and art changed. Preserve a handful of familiar simple actions as teaching tools. Keep an explicit, versioned record of what was accepted and why.

### A second night without a reskin

> A city of librarians migrates on the backs of mountains. Sky whales eat the alphabet.

In **Where Mountains Go in Winter**, an attacking creature with Carry can take a passenger. Tap a second, nonattacking creature. It rides, giving up its ability to defend. A carrier _crosses_ when it deals combat damage to a player with a passenger aboard. Passenger abilities can reward boarding even when the carrier doesn't get through. If either leaves, detach both. A detached passenger stays tapped unless something untaps it.

Atlas Calf is a 2/2 up against a 3/3. Paper Kite can ride it to grant Flying. An opponent with two open mana could return the Calf with Strand the Ferry, leaving the Kite tapped. Perhaps send the Kite alone and keep the Calf home. Perhaps use Drop the Ballast after blockers to recover a defender at the price of the crossing bonus. The same resource system and combat windows now present an entirely different decision. See **Next night** in the study for twelve illustrated cards from this pitch.

## 4 · Make a generated rule trustworthy

Give the designer a typed library of actions. A designer can invent a pattern within that library. Only a reviewed engine change adds a new operation. Never execute generated code or interpret a paragraph during a live duel.

| Field     | Kiln Runner                               | The Ticking Tax                                          |
| --------- | ----------------------------------------- | -------------------------------------------------------- |
| Source    | 2/2 creature on the field                 | Enchantment on the field                                 |
| Event     | Player activates Crack                    | Controller sacrifices one or more permanents             |
| Price     | Sacrifice an Hour you control             | None                                                     |
| Limit     | Once per turn per instance                | First qualifying batch each turn per instance            |
| Choice    | Activate or hold                          | Choose a creature or player as the target when triggered |
| Effect    | Self gets +2/+0 and Trample               | Deal 1 damage to the chosen target                       |
| Duration  | Through cleanup                           | One event                                                |
| Edge case | Removal in response leaves the Hour spent | Two Hours breaking together create one trigger           |

Compile each ability from event, zone, controller, condition, costs, choices, target filters, operations, duration and limits. Keep the event model small. **Cast**, **resolve**, **enter**, **attack**, **become blocked**, **deal damage**, **die**, **sacrifice**, **leave**, **play land**, **draw** and **phase begins** need distinct meanings. A sacrificed creature can emit several events sharing a single action ID. Use object IDs for things on the field, instance IDs for copies, a batch ID for simultaneous changes and snapshots for objects that have left.

Build the critical trace first. The Runner attacks. The rival blocks. Crack sacrifices an Hour. A tax trigger targets the rival. The rival responds with removal. Resolve removal, then the tax, then the now-ineffective trick. The Hour is gone. The rival still loses life. No trample damage is dealt by the dead creature. Reload after every boundary and require the same next legal actions, outcome and redacted logs. Repeat while another pair finishes a duel in the same room.

Preserve existing tables on their old rules. Each new room pins a rules version, card manifest and art manifest. Store the public design seed separately from the private pack order. Keep the current seat checks and independent duel writes. Save pending choices, payments, priorities, expiry boundaries, per-turn counts and partial combats. Reconnecting must recover the same decision without exposing a hidden hand.

## 5 · Illustration and waiting time

Give each **distinct card design** in each new set a fresh image. Distinct lands and tokens count too. Two copies of a card at one table share the painting so a player can recognize it when it comes back. An intentional redraft restores the archived paintings. The normal new-set path should never silently substitute art from an earlier set.

For this study the brief for Escrow Beetle was an emerald beetle carrying two glass Hours on its wing cases. Two objects matter because two Hours are released on death. The sale ticket is a folded white Moth. Ember glassblowers make the bottles, Bloom grows them, Tide retrieves them and Dusk collects them. In the second world the palette opens into sunlit limestone, windswept paper and blue sky. These are details a viewer can use to identify a card and recall what it does.

Use Nano Banana 3. Batch related scenes with exact positions, crop once, then review every crop against the intended subject, object count, action, silhouette and school. Check exact and perceptual duplicates across prior sets. Inspect the tiny and full-size versions. Reject visible seams, text, mismatched subjects or two cards that are difficult to distinguish. Recommission misses individually or group them on a repair sheet. Retain the original brief and receipt. A new painting can never change the card's behavior.

**Observed cost.** Ten successful 4K sheets covered 128 market designs, with a separate cover and one 12-card preview sheet. The CLI recorded 12 successful outputs at an estimated $0.12 each, $1.44 total. A disconnected request returned no usable file and no success receipt. Allow another $0.12 for it until reconciled. The invoice total is unverified. The main set art alone was $1.20 at that rate. This excludes design inference, storage, hosting and future repairs. A fixed $2 cap governed this study. No ongoing paid calls were enabled.

A live world should have an owner, a capped reservation and a durable job per sheet. Store a hash of every brief, provider request status, cost reservation and asset checksum. Reconcile uncertain outcomes before repeating a paid request. Show the table the pitch, named factions, sample cards and painting count as they arrive. Offer to prepare tomorrow's draft ahead of time. Wait for the complete reviewed art set before dealing. If a provider fails, hold the world and resume its unfinished work. Offer the group an explicit choice to play an existing edition instead.

## 6 · What evidence would change the design

These are working hypotheses. The study uses 60 commons, 40 uncommons including ten two-school signals, 15 rares and five mythics. There are 74 creatures. Each school has three common creatures at one or two mana. Each pack contains 11 commons, three uncommons and a rare slot with a one-in-eight chance of a mythic. Each school has one to four common slots. No card repeats within a pack. A player will see the same design in other packs. That makes recognition and reading signals possible.

| Check           | Evidence from this study                                                                                                                         | What remains open                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Pack shape      | 10,000 seeded packs passed rarity, uniqueness and school checks. 1,218 mythic slots                                                              | Try looser school guarantees with human seats                                                |
| Deck formation  | 250 eight-seat simulations yielded 2,000 two-school 23-spell decks. 1,984 had at least four early creatures. 1,998 had at least 13 creatures     | Bots share assumptions with deckbuilding. Compare human cuts and mulligans                   |
| Pair incentives | With identical packs, sampling tied plans raised Dusk + Dawn from 159 to 209 decks. Ember + Dusk led at 273. Ember + Bloom appeared least at 146 | This measures pick rates only. Test whether early defensive cards or large threats need work |
| Decisions       | Three scripted positions cover spending, deaths, target loss and the last timing window before blocks                                            | Implement the same positions in the authoritative resolver, then compare logs                |
| Novelty         | Two different scarce resources, tomorrow's mana and available defenders, with separate painted examples                                          | Blindly compare two complete generated sets with all names and pictures hidden               |

### The first live experiment I would run

Build **one duel between two real decks** before expanding generation. Start with 30 unique common and uncommon designs from the market, enough copies for two preset decks, Hour and Moth tokens, and a choice of six sideboard cards. Test each from both seats. Use the actual paid-cost and triggered-ability resolver, including target loss, multi-blocks and end-of-turn cleanup. Then draft the entire market and compare a second, independently generated world. Move to routine generation only when humans can explain surprising outcomes and a second night rewards a different first pick.

Ask each playtester to show a card they wanted for a different reason than their neighbor, one choice they changed after seeing an opponent's open mana and a coherent strategy that came together without a rare. If players simply took the largest available body, identify the common that should have tempted them away. If they can't explain why the outcome happened, fix the rule or its presentation first.

## Reproduce the study

From the Wild Magic repository with its normal dependencies installed, run

```sh
node design/thirteenth-bell/build.mjs /tmp/The-Thirteenth-Bell.html
cd design/thirteenth-bell
node check.mjs
```

Open the HTML file in a browser. It contains the text, original art and fonts. The optional pick history is local to that browser when local storage is available. There is no telemetry, server, live match or model invocation. The simulation uses authored strategy tags and simple local opponents. [The draft model](draft.mjs) is executable. Card abilities are proposed rules text. The decision cases are authored examples. Simulating arbitrary combat still requires the proposed rules engine.

The five school text files each hold twelve commons, six single-school uncommons, three rares, one mythic, two pair uncommons and one basic. Each line contains a name, mana cost, type, stats, rules, pair tags, illustration brief and flavor. E, T, B, D and A stand for Ember, Tide, Bloom, Dusk and Dawn. All imagery is stored as WebP. Rebuilding the study uses those files directly. [The atlas packer](pack.mjs) is optional and requires the private source sheets.
