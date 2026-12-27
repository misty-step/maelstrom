# Maelstrom

[Play Maelstrom](https://maelstrom.mistystep.io) · [Product intent](intent/overview.md) · [Art direction](intent/design/contract.md)

A fantasy card game with Draft and Sealed formats for one to eight people. Built as a standalone project with a React and TypeScript client, a public Cloudflare Worker, a private checkout Worker and D1.

## Project checks

[Intent](intent/) uses stable IDs such as `sealed/2` for the second numbered promise in `intent/sealed.md`. Keep those numbers when editing. The [design contract](intent/design/contract.md) can change independently. [Local orders](automations/) extend the selected studio packs. Each [visitor walk](automations/simulacra/) names its promises, schedule, visitor goal and separate observer checks.

Run `hands inspect . "$SUPERCORTEX"` against committed checkouts. Check the rule IDs and the unwalked list. A scheduled visit still needs actual evidence. For the Foundations release check, use the verified HTTPS preview and a fresh QA session. Test Play solo without creating a table, then filter an open collection.

```sh
export LIVE_FEEL_HEADERS='{"User-Agent":"MistyStep-QA/1.0"}'
node "$SUPERCORTEX/scripts/live-feel-probe.mjs" "$PREVIEW_URL/" --selector '.start-actions .primary'
node "$SUPERCORTEX/scripts/live-feel-probe.mjs" "$PREVIEW_URL/sets/crossing-the-rubicon" --selector '.set-schools button:nth-child(2)'
```

Compare cold and warm timelines, overlapping transfers, ETags and conditional responses. Keep the five-second click traces and inspect Chrome at 1440×900 and 390×844. Check a nonzero scroll position, immediate feedback, no document reload and no jump. Published sheet IDs are immutable. Give changed paintings new IDs and keep private paintings out of the public manifest.

## Appearance and illustrated editions

Choose System, Light or Dark from the appearance control. The cover uses Manaburn’s currents field and the woodblock and cyanotype scenes from its atlas. When updating the pinned [Manaburn](https://github.com/misty-step/manaburn) dependency, sync `src/theme-init.js` to `public/theme-init.js` for the first paint under the content security policy. The two bridge prints in `public/art/crossing*.webp` come from `dist/atlas/art/{woodblock,cyanotype}-scene.webp`.

The Game Master chooses a print process and signature ink for the wrapper, backs and table. For a new set it commissions six independent visual briefs. Each has its own medium, palette, composition and marks. The scene writer receives the setting without those briefs, wrapper styling or painted token examples. Each painter sees only its own direction and subjects. The first five sheets mix four or five cards of each color. The sixth illustrates lands, tokens and repaints. Earlier commissions keep their original prompts and layouts. No backfill or new image requests are needed. Text uses separate light and dark inks so the set palette cannot obscure gameplay costs or color symbols.

## One purchase, one set

The standard price is $15 per set for the signed-in host. An authorized operator can explicitly use studio funding at review. Friends join free. Replay solo or with friends as often as you like. Stripe Checkout offers to save a card for next time. Each purchase still needs confirmation. Stripe holds the payment details. Maelstrom associates the Stripe customer ID with a player only after a verified payment. No subscription or player-supplied provider keys. The private service in `wrangler.checkout.jsonc` creates only a fixed-price card checkout and retrieves its status. Deploy it without a public route and provision its `STRIPE_KEY` via Wrangler secrets before deploying the game. Use a restricted key with only Checkout Session read/write access when available. The public Worker only has a service binding. Production uses live payments. Local tests simulate payments and AI.

Order IDs are random and scoped to one saved user. A browser return only prompts the server to check with Stripe. The server checks order ID, mode, price, currency, product and payment status. The scheduled Worker also reconciles open sessions every two minutes. Hosted checkout displays Maelstrom and charges USD. Stripe can identify the merchant on receipts and payment terms. Reopening the review checks for a prior payment. New checkout sessions last an hour. Returning to checkout during that window resumes the same unpaid order. A unique index consumes a credit in the same transaction as starting the table. One active job per host. No automatic refunds. A failed commission restores the credit and preserves the table’s ideas. The host can review and start a new attempt.

Back up purchases, stripe_customers, studio_hosts and all game and ledger tables. Reconcile paid orders against Stripe and completed rooms after a restore, before reopening checkout. For the upgrade, apply 0008 and deploy the private checkout service before the public game. The legacy studio_hosts table retains login aliases. It cannot fund a new order or unlock the operator ledger.

The public domain is maelstrom.mistystep.io. The original Cloudflare service, database and migration identifiers remain in place for existing sessions, paintings and saves. The previous hostname forwards new visits and preserves existing signed-in browser sessions.

## First game

1. Choose **Play solo** for a bot opponent, or **Play with friends** to host. Friends can scan the QR code, follow an invite link or paste a six-character code. Guests can choose a table name. Each person needs a separate browser profile or device. Tabs share a session.
2. Choose any [free set](https://maelstrom.mistystep.io/sets), or choose **Create custom set** and sign in. Enter an idea or use one of 64 suggestions. The tab keeps your draft through reloads and checkout. Friends can add ideas before the host reviews the set. The table locks during generation. Allow about 10–15 minutes for a full design and painting run. Completed illustrations appear as they arrive. Pause the gallery, browse past paintings or return to the set notes at any time. An unattended table can take longer. Leave the tab open for a chime and optional browser notification. Reopen the same table to resume. **The Drowned Observatory** keeps the earlier duel format.
3. Choose **Draft** or **Sealed** when setting up the table. Everyone uses the host’s format. You can replay the same set in either format.
   - **Sealed** deals six private 15-card packs to every seat. Browse any pack, inspect a card or jump to **Build deck** with all 90 cards. Copies from separate packs can both go in the deck. **Review packs** keeps your edits. Rejoining restores the original pool.
   - **Draft** is the default. Open **Ten draft plans** to see how each pair works. The notes list the ideas, design and illustration source. Take one card at a time from three packs of 15. Hover or focus a card to see the full illustration, mana cost, world rule and ability explanations. Select it to keep the details open. Lock a pick to pass the pack. Open **Picks** for a gallery, list or mana curve and move cards between the deck and bench. These plans stay in this browser until you lock a deck. The server keeps every pick.
4. Take 23 cards and 17 basic lands into a duel. A two-color deck with plenty of early creatures is a good start. Check the land suggestion and adjust it if you want to splash another color.
5. Bring your rival from 20 life to zero. In Bell and Game Master duels, draw seven. Each redraw means one more card to put on the bottom after you keep. The first player skips the first draw. Play a free land each turn. Each colored symbol needs one matching land and a number accepts any color or colorless mana. Use the suggested payment or choose specific lands when that would preserve a different color. Spent lands refresh on your turn.
6. Attacking exhausts a creature unless it has Vigilance. Exhausted creatures cannot block until they ready. Choose attackers or blockers, then lock the group. Multiple creatures can block the same attacker. Check the projected damage before confirming. The action list shows the choices available to you. Select a card to narrow that list. Select it again to inspect it. Use the book icon for the duel record. Tournaments use simultaneous elimination rounds with byes when needed.
7. Open **My worlds** to browse the illustrated set, or play the same set for free. Select a world’s title during a game to search the set or filter by color, type and rarity. Each new table deals fresh packs. The menu also lets you return to unfinished tables.

### Free sets and draft night

Every edition on [the shelf](https://maelstrom.mistystep.io/sets) has its own link, gallery, rules, JSON download and printable sheets of up to nine cards. **Create a follow-up** starts an editable $15 custom set idea. It leaves the original available to replay. If a draft idea is already saved, choose **Use follow-up idea** to replace it or **Undo** to return.

Find past tournaments in **My worlds**. At new tables everyone seated can copy the champion’s deck after the final duel. Older tables keep their deck lists private. After finishing either format on a public set with a saved account, return to its page to give or change a rating. A guest or player who handed off their seat cannot vote. The optional feedback form after each duel sends a private note to the operator. The Game night report includes stage lengths for both formats and the longest gap between the first and last pick of a Draft pass. Sealed build time includes opening packs. Automated rehearsals carry their own label and cannot submit feedback or ratings.

Public links resolve by exact slug and ID in `src/catalog.ts`. New published editions are prebuilt manifests in `src/published.json` without prompts or source IDs, listings in `src/shelf.json` and Nano Banana sheets in `public/editions`. The server inserts a manifest into the archive on first play. A matching name, room code or share link cannot publish a private set. See the [six-set rehearsal](evals/draft-night.md) for the selection and limitations.

### Keeping a group together

The lobby shows the roster and each idea. The host can add or remove a bot, pass the crown to a friend and start the draft. A lobby player is marked away after 40 seconds without a heartbeat. Checkout holds the host seat until the next heartbeat or the one-hour checkout deadline. The host can free an away seat. If the host is away, another player can take over and release the old seat. Either player can rejoin before the first pack. After the draft starts, a connection loss never gives away a seat. Reopen the table in the same profile, or use **Resume game**. Save your guest account before changing devices.

If you need to leave permanently, open **Game menu** and choose **Leave lobby** before play or **Hand seat to a bot** during play. This requires another human at the table. The bot keeps locked choices and finishes on your behalf. This cannot be undone. **Save and return to menu** keeps your seat and the other players wait for you.

The lobby follows Parlor’s accessible QR invitation pattern using `qrcode.react` directly. Room authority, sign-in, heartbeats and durable tournament state live together in the Worker and D1.

### Bell and Game Master editions

The server owns opening hands, private choices, mana, targeting, stack order, combat and cleanup. Two passes resolve one item. Players automatically pass if there is no alternative. Triggers from paying costs sit above the paid spell. Lands and opening decisions bypass the stack. The two main phases allow one land play between them. Multiple blockers, first and double strike, evasion, combat tricks, damage assignment, delayed effects, tokens, sacrifice, counters, simultaneous deaths and exhaustion use the same resolver in both editions. A simultaneous knockout replays the pairing.

The mana meter counts ready sources and temporary mana from your stored tokens. In Bell, these tokens are Hours. Upright lands are ready. Turned lands have paid. Select the gem for a guide. A plus sign on a card shows missing mana. Select a spell or hover over a payment to trace the sources it uses. The mint border shows legal plays. Select a creature to attack or withdraw it. For a block, select the defender and then the attacker. Confirm with the button below the action list. Orange chevrons advance toward the opponent, blue shields link blocks, and flame badges show incoming damage before responses.

Drag up from the hand onto the battlefield or a highlighted target. An ambiguous play opens the remaining choices. A blocked drop explains why. On touchscreens, swipe horizontally to browse. Drag a creature across the line to attack or onto an attacker to block. Confirm the formation as usual. Pass quiet phases yields repeated priority windows only for that submission and stops on a changed board, a new option, a turn boundary or a decision.

Normal speed holds the attack, block, simultaneous damage and departures separately. Pause and Skip replay are available during the sequence. The speed control cycles through normal, quick, instant and detailed. Reduced motion selects instant playback. Sound has its own switch. The server retains up to 48 committed actions per duel so one update can show multiple exchanges. Public draws carry a seat only. To show bot turns in order, the action response includes up to 16 intermediate boards visible to the requesting player, capped at 128 KiB. These boards have no legal actions and never enter stored room state. Uncommitted choices stay private. A returning player sees the current state without replaying old actions.

The public set has 120 cards and eight extra designs. [The study sheets](design/thirteenth-bell/) supply the original text and art. The [launch adjustments](src/bell/balance.ts) change ten numbers on the manifest before publication. Each set uses stable recipe numbers independent of the name and artwork. D1 keeps the finished world and card assignments. A suspended choice stores data only. The server regenerates legal actions at the current seat revision before applying a choice.

### Classic duels

At classic tables, announcing a spell commits mana and targets and gives the opponent a chance to respond with a reaction. The latest spell resolves first. A cast yields priority to the opponent. After a spell resolves, the active player has first choice if there are more spells pending. Two passes resolve the next spell. A player with no legal reaction automatically passes. Cast bonuses apply immediately, entry bonuses wait for resolution, and a spell whose target becomes illegal goes to the discard pile without changing targets. With **Undertow**, a common blue freeze spell can instead counter a pending opposing spell whose cost is at most the number of blue lands you control, including spent lands. Canceling a spell never refunds mana.

Both players can cast reactions after blocks lock and before damage. A blocked attacker stays blocked when its blocker falls or freezes. Trample still gets through. New tables offer a second main phase if you attack and still have a legal play after combat. You can cast another spell or play your land for the turn. You keep the same mana and cannot attack twice. Older tables retain their original casting and combat timing.

Each artifact draws one card on entry and gives the first creature you cast each turn a permanent +1/+1. Cast the artifact first. A creature cast before it entered still counts as your first creature that turn. The hand and cast preview show the available bonus, including extra copies.

A redraft opens a new table with the current combat rules and the exact saved cards, art and world mechanic. An unfinished first-edition table keeps three ten-card packs, twenty-card decks, automatic mana and 18 life.

Use arrows and Enter to draft, I to inspect and P to plan. In a duel, use H for your hand, A for all ready attackers and L for the log. Sound begins after a gesture. Use the speaker button to mute it. The game respects reduced motion independently.

### Accounts and the player’s guide

[How to play](https://maelstrom.mistystep.io/how-to-play) covers each stage of a draft, with a searchable glossary and an interactive blocking example. Press / to search and Enter to jump. Links from the table keep play open in its own tab. [The Drowned Observatory](https://maelstrom.mistystep.io/how-to-play#observatory) uses the classic rules.

Open [Sign in](https://maelstrom.mistystep.io/sign-in) to save guest games with a one-time email link or a passkey. Links expire in ten minutes. Open the link in the browser you played in to bring your seats and worlds with you. Manage email and passkeys in Settings. Existing password accounts can still use their older sign-in or recovery code. New accounts are passwordless.

Better Auth uses D1, a Worker-only `BETTER_AUTH_SECRET`, and the Email Sending binding with `EMAIL_FROM` for links. Use the canonical HTTPS origin or loopback for passkeys. Use a disposable local secret in ignored `.dev.vars`; disable remote mail for local testing. The auth tests use a private in-memory inbox. See [SKILL.md](SKILL.md) for rendering, account boundaries and release checks.

## Local development

Use Node 26 and npm. From the project directory run

```sh
npm ci
npx wrangler d1 migrations apply wildmagic --local
npm run build
npm start
```

Open http://localhost:8787 for passkey support. For UI development, run `npm run dev` in a second terminal with the Worker still running. Vite proxies API requests to port 8787. Quick Classic runs locally. A studio commission without live providers stops at design. The local friends test with `--studio` verifies this failure at every seat. Store image credentials only in the hosted Worker’s secret store.

```sh
npm run typecheck
npm test
MAELSTROM_BALANCE=full npm test
npm run playtest
node --import tsx tests/friends.mts
node --import tsx tests/bell-friends.mts
node --import tsx tests/bell-friends.mts http://127.0.0.1:8787 --world 9b8d6878-1401-48de-8ea5-3a07d210018c
node --import tsx tests/bell-friends.mts http://127.0.0.1:8787 --studio
node --import tsx tests/bell-league.mts 80
node --import tsx tests/bell-engine-sim.mts 5400 25317
node --import tsx tests/bell-engine-sim.mts 5400 25317 study
```

The tests include a real local Workers runtime with isolated migrated D1, parallel moves, account and session checks, private packs, full drafts and brackets, React component output, combat controls, card images and a statistical balance check. The long run covers 5,000 single-school duels each for first edition, second edition before responses, and second edition with responses. The friends test uses eight isolated guest sessions with automated picks and legal plays, zero in-room bots and a shared champion assertion. It takes an optional origin. The playtest command uses two HTTP clients against the running service. It creates test accounts and rooms in whichever database you target. For a deliberate live test use `npm run playtest -- https://maelstrom.mistystep.io`. To play the full Observatory bracket with a guest and seven bots, use `node --import tsx tests/tournament.mts` with the same optional origin.

## World generation and costs

### Game Master

The reveal introduces shared mechanics through different cards. Choose **Next** to see another payoff, or filter the gallery by a mechanic. Each source checks its own timing and condition and triggers at most once per turn. For newly funded sets the designer writes a [condition](src/condition.ts) using public game quantities. For example, `powers + grave > foe.creatures` adds the number of different powers among your creatures to your discard pile size and compares that sum with your opponent’s creature count. The same expression supplies the printed rule and the check in play. The compiler checks recent triggers and keeps evergreen keywords in the set. Earlier jobs retain their original vocabulary. A set can have no stored mana or tokens at all. Earlier editions with a universal rule keep their original rewards and ready lights.

The [Game Master](src/studioAgent.ts) runs on the Worker. A dedicated, provider-capped `NEON_KEY` enables [Gemini 4 Neon](https://openrouter.ai/google/gemini-4-neon) through OpenRouter at medium reasoning effort. No desktop process is required. A verified purchase funds one successful design. Failed attempts are limited to eight design starts per purchase per UTC day. Studio-funded runs use the host’s existing daily limit.

1. Start with the players’ ideas. Judge cohesion across a pack. Let simple names and elegant cards stand on their own. Vary the illustrators’ voices and give quiet gestures as much room as spectacle. Compare different worlds by the decisions players would face. The director sees mechanical patterns from at most two recent studio sets from the seated players’ collections. Earlier stories, briefs and account details stay out of the new design prompt.
2. One Game Master uses [native tools](src/studioTools.ts) to choose the world, ten two-color strategies, art direction and one to four recurring card mechanics. Each call resumes a durable design. The writer sees the previous cards and its earlier decisions as it writes 24 cards of each color.
3. The [compiler](src/designFile.ts) and [duel engine](src/bell/script.ts) share the [trigger vocabulary](src/families.ts). A card supplies its own effect and [exact mana cost](src/manaCost.ts). An optional generic number followed by any required W, U, B, R or G symbols gives a total of 1–8 mana. For example, `3`, `2R`, `1RR` and `RRR` all cost three and require zero through three red sources respectively. Ordinary cards can require their own color or be entirely generic. Two-color signposts require both colors. Deck pair codes still use ETBDA in red, blue, green, black and white order. The Game Master can edit the exact price after playtesting. Each named mechanic needs two different payoffs at common. Only the tokens used by the resulting file enter the set. The model supplies data and cannot execute code.
4. Most editorial tests run 256 games across 16 independent draft pods. A final round after five editorial turns runs 512. Check that multiple card designs actually trigger each mechanic, including a common. Compare two pools choosing from the same pack, track sources and replay up to 32 matches with the leading abilities suppressed together. The editor sees the titles of an actual opening pack together to spot repetitive names. The designer can inspect cards, refine the file and its draft tips, compare the same seed, undo or request fresh pods. Publishing a revised file requires successful play and a further 128-game check on unseen pods. See the [design study](evals/research/README.md) for limits and evidence.
5. The writing loop stops after five editorial turns and a reserved final decision, fifteen checkpoint turns, 16 model requests, four unpriced responses or a terminal provider error. At $2.20 of recorded usage it stops initiating new calls. A running call can finish above that threshold. The separate provider key sets the overall limit. Visual inspection shares the call and spending limits. The Worker checks the key before starting a design and requires at least $1.80 remaining. Before taking a new payment the game reserves $3 of design capacity and $0.84 for art, accounting for other open orders, unspent purchases and active jobs.
6. If a provider fails, the designer declines, or proofing fails, stop publication. Save the checkpoint and receipts under the attempt ID, show the stage to everyone at the table and release any purchase to its owner. Inspect the attempt in the private ledger before retrying. A new attempt has its own budget checks and sheet claims. Existing editions and intentional redrafts keep their original rules and art.

New jobs save artVersion 3. Commission classical fantasy and science fiction trading-card paintings. Give each painter a different way to construct the scene. Keep textile and craft treatments out of the roster. The writer receives the actual illustrator and row assignments before it composes each chapter. Each artist determines the subject, moment, anatomy, negative space and viewpoint. The image call contains only that artist’s brief and the pictures. To test artistic range, compare the same subjects under multiple hands with color removed. Look for differences in scale, silhouette and storytelling. Older paid jobs retain their original prompt and placement contracts.

Neon inspects the five delivered sheets together at card size. The proof reader identifies repeated staging across sheets. A directed repaint gets a complete replacement brief. It can request a different treatment for scenes that blur together, alongside repairs for broken crops and mismatched subjects. Each illustrator chooses the viewpoint. The sixth sheet fits five lands, up to three tokens and 16 to 19 replacement illustrations. Missing illustrations can use spare slots. On delivery, the Worker samples an 8×8 square within each tile and compares both the whole composition and the outer ring against accepted tiles. A probable repeat needs a replacement. Missing samples, a failed review or incomplete final coverage stop publication. The unfinished job keeps samples for recovery. Finished editions store the final assignments.

Each fresh Game Master edition commissions six Nano Banana 3 sheets through the secret `BELL_STUDIO_KEY`. D1 reserves 84 cents for six sheets, based on observed costs of about 13 cents per sheet. It checks the key’s remaining allowance against in-progress reservations and reservations created within the last five minutes to limit simultaneous bookings and allow for reporting lag. Historical rows remain intact. The provider enforces the hard key limit. Each sheet is claimed before the provider call, never retried after uncertain delivery. Each successful 6 × 4 sheet is compressed by the Images binding and saved once in D1. The client crops each painting. The final manifest requires a distinct commissioned crop for every printed card. No redraft starts new generation.

Only seated clients may request the next step. A two-minute scheduled worker also advances abandoned jobs. The Worker claims one checkpoint with a 330-second lease for a funded job and 130 seconds otherwise. Each model call has a 280-second deadline and the browser allows 365 seconds for the streamed step. Matching completed responses can be restored from the private trace after a lost lease. Incomplete requests count toward the budget. Player suggestions and generated creative descriptions can be processed by the configured providers. Private game states and accounts stay in D1. Back up `failed_commissions`, `print_runs` and `print_sheets` along with the original `commissions` and `paintings`. The sheet view reads historical images in place.

### Classic editions

- Each classic world has 115 generated cards across five colors. Each second-edition pack opens with a rare slot with a one-in-eight chance of a mythic, followed by three uncommons and eleven commons. Each color gets at least two commons. Private pack randomness is independent of the public art seed.
- The server supports eight trigger timings, six conditions and four rewards. A world rule triggers at most once per player per turn. Five creatures per color have an additional effect when their controller triggers the rule. Every newly opened pack from a custom set contains at least one of the 25. Draft bots, deck recommendations and duels use the same mechanic. Legacy worlds retain their original rules.
- The classic designer and remix tools are retained for offline development and compatibility. Public play uses the published classic edition or a saved world.
- Each set selects 115 distinct paintings from 644 original Nano Banana 3 illustrations. The selector compares subjects and tags to the ideas, motifs and factions, gives signature cards first choice and avoids recently used art where possible. Twenty separate landscapes illustrate the lands. Stored assignments keep a card’s identity across packs, reloads and redrafts. The build creates 224px WebP thumbnails for cards and reserves full paintings for inspection.
- Classic tables use existing illustrations. The [illustration planner](art-direction/theme-library.md) can prepare a sheet for the five legends and nineteen weakest matches. The [full illustration guide](art-direction/render-world.md) covers bespoke sets. The launch ledger estimates $2.64 for the initial 22 renders, $0.60 for the five featured school sheets and $0.36 for three more sheets. These are historical illustration costs.
- The image manifest and artwork must ship together. See [the public edition](src/featured.ts) and [its card list](https://maelstrom.mistystep.io/api/worlds/moonfall).

## Private generation ledger

Open [/admin](https://maelstrom.mistystep.io/admin) from **Settings → Operator dashboard** with a saved account explicitly granted dashboard access. A trusted D1 administrator grants access by inserting the independently verified, permanent account ID into `dashboard_access(user_id)` and revokes it by deleting that row. Each protected request checks the current grant and the unexpired player session. Names and aliases grant nothing. Sign out of the player account to leave the dashboard. This covers the register, private traces, service signals and support replies.

A dedicated operator key can also open the dashboard. Unlocking with a key issues a separate eight-hour HttpOnly session. **Lock** revokes that session and clears key access in other tabs on this origin. An independent account grant remains in force.

**Studio funding.** Dashboard access alone cannot fund sets. Sign in to the game first. Use the operator key at `/admin?unlock` in the same browser, return to the game and select **Generate with studio funds** when reviewing a custom set. Unlock again after a player session change. Locking the ledger revokes the option. No Stripe order or credit is used. The server verifies both sessions on start, reserves capacity alongside outstanding purchases and records the attempt as studio funded. A job already authorized can finish after sign-out.

Apply migrations through 0013 before deploying the Worker. Check for zero active generation jobs before the cutover so all historical sheet claims are included. On the trusted operator machine run `node scripts/ledger-key.mjs --local` for local D1, or `node scripts/ledger-key.mjs --remote` for the deployed database. It creates a random key under the operator’s private configuration directory and installs only its SHA-256 digest in D1. Repeating the command retains that key. Keep the original file private. To revoke an operator, delete the matching digest from `studio_operators` using a trusted D1 administrator. Linked sessions expire with the credential. After any database restoration, invalidate both game and studio sessions.

**Production budgets.** The top row reads each dedicated key’s [allowance and reset policy](https://openrouter.ai/docs/api/api-reference/api-keys/get-current-key) from OpenRouter. Maelstrom uses daily resets on separate design ($30) and illustration ($15) keys. The shared provider wallet has independent billing settings. Keep both keys capped. If a limit cannot be verified, new work for that service stops. Account credit, pending calls and concurrent tables may affect actual availability. The Worker can read balances but cannot change them or buy credits. To adjust production, set the two key limits in OpenRouter and refresh the operator ledger. No redeploy, table deletion or counter reset is required. Cloudflare infrastructure is billed separately.

Use the register to find a title or rule. Older worlds retain their actual artwork assignments and any recorded sheet outcomes. Their original inference usage was never stored. The trace for a new run records the creative messages, proposed fields, validation outcomes, elapsed times and per-call usage. Creative inputs and exports can contain private player ideas. Keep this data in the protected database and treat a downloaded copy like a private backup. Never expose a trace in a player response.

- **Stripe receipts** counts verified payments once, including undelivered purchases. Receipts less spend subtracts all recorded generation costs. The delivered margin pairs completed purchases with their recorded design and art costs. Missing charges are flagged. These figures exclude refunds, Stripe fees, tax and hosting.
- **Costs** sums [OpenRouter’s reported Neon and art charges](https://openrouter.ai/docs/cookbook/administration/usage-accounting) and writing valued at [Workers AI list prices](https://developers.cloudflare.com/workers-ai/platform/pricing/). Receipts store integer billionths of a dollar. Legacy Workers AI writing uses the returned input and output counts and snapshots both rates. A Neon charge includes the provider’s reported reasoning usage. Shared allowances, storage, image transformations, CPU and other infrastructure are outside this figure. A sheet charge already covers the provider’s token usage.
- **Historical** means the run predates tracking. **Partial** means a receipt or expected step is missing. An unfinished call may have been billed. The register counts an edition once across all its tables. It lists costs of unattached attempts separately. The global art reservation remains independent of per-call cost.
- **Agent trace** shows the competing pitches, successive card chapters, simulated matches, edits, public editorial notes, art generation and proofing. Private model reasoning is excluded. A Classic draft has a shorter path. The trace persists separately in the append-only `generation_events` table. The origin table links the run to its finished world. Reopening a set never repeats a call.
- **Set** opens the ideas, design notes, lands, tokens and searchable gallery. **Compare** checks the saved rule, shared plans, card names, token names and exact illustration assignments across two editions. Different image files can still contain similar scenes.

The ledger is read-only. A studio-funded game still starts through the signed-in host’s normal table controls. Keep the migration additions and cost history with database backups.

## Operations

The production branch is `master`. The Worker serves the built assets and routes `/api/*` to the game. It owns move validation, private views, bot decisions, and atomic updates. Tables poll for a new revision while visible. Each seat also has an action sequence so simultaneous picks from different devices can safely advance the same room. During simultaneous duels, a move checks both seats and saves only their duel. Wins and round transitions commit the whole bracket atomically. A returning user receives the server snapshot. Multiplayer waits for human picks, deck locks and turns, with no automatic timeout or bot takeover.

The custom hostname, D1, image and service bindings live in [wrangler.jsonc](wrangler.jsonc). Authenticate Wrangler for the intended account. Use new bindings and a different hostname before creating a separate installation. Apply compatible database migrations before deploying.

```sh
npx wrangler d1 migrations list wildmagic --remote
npx wrangler d1 migrations apply wildmagic --remote
npm run deploy
curl --fail --silent --show-error https://maelstrom.mistystep.io/api/health
```

Health checks query the actual database. Inspect Worker logs for failed requests. Keep databases, cookies, credentials, raw player data and the Nano Banana cache out of Git.

### Backup and recovery

[Export D1](https://developers.cloudflare.com/d1/best-practices/import-export-data/) to protected storage before data changes. Restrict access to the dump because it contains account hashes, table history and private suggestions.

```sh
umask 077
mkdir -p "$HOME/.maelstrom-backups"
npx wrangler d1 export wildmagic --remote --output "$HOME/.maelstrom-backups/maelstrom-$(date -u +%Y%m%dT%H%M%SZ).sql"
```

Keep encrypted off-device copies. Verify a backup by importing it into a separate, empty local D1 database. Check the accounts, seats, worlds, library and rooms counts, run `PRAGMA foreign_key_check`, then play a disposable table there. Use [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) or a reviewed replacement database to recover production. A restore can revive old sessions and superseded account credentials. Invalidate sessions and reconcile account changes before reopening play.

## Offline illustrated proofs

Run `node --import tsx scripts/edition-proof.mts INPUT OUTPUT.html --intro "Premise"` from the checkout. Use a private input directory with the finished `world.json`, its opening `pack.json` and six WebP sheets named by their saved IDs. The optional `--studies Studies.md` takes numbered headings like `## 01 · Study title / 09 · Card title` followed by a blank line and the alternate brief. The export makes no network requests and requires a new output path.

The proof prints the generic amount followed by one letter per required color (R red, U blue, G green, B black, W white). Open a card for its full price. Use the illustration style selector on new commissions to see one technique across colors. A proof includes the art and the introduction you supply. Treat it as private until you choose to share it.

## Investigating blue offline

Run against a private scripted edition exported as `world.json`. These diagnostics use the game's draft, deck builder and duel engine. They make no provider calls. The log groups reversed seats and both rounds by draft pod. Compare decks with blue among their two largest land groups against those without it, excluding mirrors.

```sh
node --import tsx scripts/blue-audit.mts world.json 172026 64 0 0 >full.json
node --import tsx scripts/blue-controls.mts world.json full.json >controls.json
node --import tsx scripts/blue-hindsight.mts world.json full.json >hindsight.json
node --import tsx scripts/blue-audit.mts world.json 172026 32 3 3 >play.json
```

The audit takes a seed, pod count, hidden deals per choice and choice budget per seat. It exchanges matched commons between opponents. The zero-search run also isolates creature designs, noncreature spells and each individual matched pair. An exchange keeps all copies in their original deck slots and changes the design on each side. A separate test exchanges just power and toughness. Nonzero search budgets try alternate plays for one seat at a time and for both. Search knows the deck lists and resamples hidden hands and draws. The controls test mandatory return triggers and common-only decks without draft choices. The original common-only control expects eight creatures and four spells per color. Use `node --import tsx scripts/blue-controls.mts world.json full.json --printed-mix` to use all twelve printed commons per color with any creature mix. Both variants cut one random spell per deck. Hindsight measures the fraction of losses a single spell or trigger decision can reverse given the actual hidden information. That advantage is unavailable in live games. All these comparisons measure cards under specific bot policies. Human strength remains an open question.

## Studio trials

Run `npm run studio -- --help` in the checkout. Use Node 24 or newer and `npm ci`. A trial directory holds private creative material and the actual first pack. Keep it outside source control.

```sh
npm run studio -- new "$HOME/rabbit-trial" --studio-funds "Once a year the animals vote on a law of physics."
npm run studio -- review "$HOME/rabbit-trial" --against "$HOME/earlier-trial"
npm run studio -- trace "$HOME/rabbit-trial"
```

**Only new starts a billed production commission.** Use it once per approved trial on a trusted operator machine. It requires the existing private operator key from the generation ledger, signs up an isolated trial player, and sends the same studio funding selection as the game. It has no checkout path. Each attempt gets a fresh directory, a dedicated player under `~/.config/maelstrom/trial-<uuid>.json` and in-memory sessions. It locks the operator and signs out before offline analysis. Keep the private account file to recover the seat.

If a connection drops, run `npm run studio -- collect "$HOME/rabbit-trial"` on the same operator machine. This signs back in and advances the existing job or retrieves its finished output. It cannot start a replacement job. If the server rejected the commission or the seat is ambiguous, inspect the ledger. A failed commission exits with an error. Inspect a captured failure with `trace`. A rejected request that never reached the ledger has no agent trace.

If visual review returns an invalid response after all five draft sheets are saved, run `npm run studio -- study "$HOME/rabbit-trial"`. This requires the failed receipt, its trace, the draft card file and five paintings. The report labels the failure and omits the opening pack, lands and tokens. It never publishes, repairs or restarts a commission.

**Review, study and trace work offline.** New and collect also run the review on success. Each review prints a new directory containing a private `index.html`, full `evidence.json` and separate `Edition.html` without the trace. The latter includes the submitted premise, so check it before sharing. Keep all three files together locally. Review uses `world.json`, `detail.json`, `pack.json` and the six original WebP sheets. The optional comparison directory only needs the world, pack and paintings. Use `--out PATH` for a new report directory or `--games 64 --seeds 172026` for a short smoke test.

The Game Master sees the current and previous color totals for matches with a color on just one side. Draws are worth half a point. Start offline with the same four seeds, 1,024 games each. Check both individual and aggregate results before attributing a problem to a color. The [blue experiments](#investigating-blue-offline) can isolate card and bot changes. Read the actual rules on cards that dominate a mechanic or never get played. Compare the paintings at card size. Open the repaint comparison to check what the sixth illustrator actually changed against each original brief and revision request. Nearest palette matches expose common lighting, while the pictures let you judge composition and legibility. Review tool availability, executed choices, proposed edits, errors, token and cost records alongside the result. Change one variable and keep both attempts. A fresh set with a different premise is an exploratory comparison.

## Opening prints, support and service health

Open [the cover gallery](https://maelstrom.mistystep.io/?gallery=hero). Change the painting, layout and motion independently. Use the arrow keys while a thumbnail is focused. The URL retains these three choices. Appearance follows the viewer’s local preference. Reset restores The Turn of the Tide with Full bleed and Currents. An unsupported selection, including the retired Flock motion, shows a link error with an explicit reset. **Card studies** previews Vigil and Ignition in their game frames. The gallery is unlisted and public. Its files are display copies of 18 owner-supplied Midjourney paintings, three Nano Banana studies and the existing cover. Keep private set files out of public assets.

A signed-in player opens **Settings** from their name or at `/settings`. Support requests stay in D1 with that account. Support text is visible only to the account and the authorized operator inbox. An operator can post one final in-app reply. Nothing emails the player. The generation ledger stays read-only. A reply uses a separate, origin-checked route. Unanswered requests appear oldest first in batches of 50. Players can review the 50 most recent messages.

At `/admin`, **Last 24 hours** refreshes every minute. D1 records public page visits, registrations, game phases, purchases, commission failures, support counts and duel survey choices. A game has a random correlation ID across phases. Rehearsal games are excluded from phase tracking. Anonymous visits and browser errors are client reports and can be noisy. Stripe totals come directly from verified receipts. The activity feed has a 30-day retention window including pending deliveries. Receipts, tickets and game saves follow their own retention.

The two-minute scheduled job runs the delivery queue. Configure Worker secrets for each approved destination using Wrangler. Never put them in Vite environment variables.

| Destination | Settings | Payload |
| --- | --- | --- |
| PostHog | `POSTHOG_API_KEY` (or the older `POSTHOG_KEY`) project token and `POSTHOG_REGION` set to `us` or `eu`, defaulting to `us` | Up to 250 allowlisted events per pass via the [capture API](https://posthog.com/docs/api/capture). Random per-game, per-visit or per-event IDs, mode, event, time. A per-visit ID lives in `sessionStorage` for one browser tab so reloads count as one visitor. Every event carries `$host` `maelstrom.mistystep.io`, `project`, `repo` and `environment`. Each home, sets, guide, settings or table opening also sends a `$pageview` for its fixed public path, never a table code. Profiles and GeoIP disabled. |
| Sentry | `SENTRY_DSN` for a hosted project | Up to five [envelopes](https://develop.sentry.dev/sdk/data-model/envelopes/) per pass, tagged with the deployed release. Browser, Worker, commission, checkpoint and reconciliation failures are grouped by category. No raw exceptions, player data, form content or URLs. |
| Alerts | `STUDIO_ALERT_URL` for a private HTTPS endpoint accepting a JSON text field | Studio activity changes, open requests, failures and stalled commissions. No message body or invite link. |

Requests whose User-Agent contains `MistyStep-Simulacra` or `MistyStep-QA` are studio robots. Their visits, games and errors are still recorded but carry `traffic_source` `simulacra` or `qa` so dashboards can leave them out of human counts. Pending exports retain stable IDs across attempts. The panel reports the last delivery outcome for each destination. It cannot read external issues or dashboards. Without credentials the panel says **Not connected** and the job makes no call to that destination. A live external monitor must poll `/api/health` to detect a complete Worker or scheduler outage independently. The panel flags an overdue heartbeat after eight minutes. Webhooks are limited to one per hour and repeat an unchanged summary at most once per day. After 48 hours of measurement, compare consecutive 24-hour windows. A doubling to five or more, or a halving from five or more, flags tables, completed games, signups and paid orders.
