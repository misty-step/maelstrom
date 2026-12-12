# Wild Magic

[Play Wild Magic](https://wildmagic.mistystep.io) · [Product intent](intent/overview.md) · [Art direction](DESIGN.md)

A draft-only fantasy card game for one to eight people. Built as a standalone project with a React and TypeScript client, one Cloudflare Worker and a D1 database. There is no collection or paid economy.

## First game

1. Choose **Play solo** for a bot opponent, or **Play with friends** to host. Friends can follow the invite link or enter the six-character code. Use different browsers or devices for different people. Tabs share a session.
2. Add a theme, ask for a suggestion, or try **The Drowned Observatory**. Its five schools have a complete custom illustration set. At a fresh table everyone can add an idea and the host can fill seats with bots.
3. Take one card at a time from three packs of 15. Hover, focus or tap again to inspect a card. Lock a pick to pass the pack. Open **Picks** for a gallery, list or mana curve and move cards between the deck and bench. These plans stay in this browser until you lock a deck. The server keeps every pick.
4. Take 23 picks and 17 basic lands into a duel. A two-school deck with plenty of early creatures is a good start. Check the land suggestion and adjust it if you want to splash another school.
5. Bring your rival from 20 life to zero. The opening hand has four spells and three lands, favoring an early play when possible. The first player skips the first draw. The other draws twice on their first turn. Play a free land each turn. Each colored symbol needs one matching land and a number accepts any school. Use the suggested payment or choose specific lands when that would preserve a different color. Spent lands refresh on your turn.
6. Attacking taps a creature unless it has Vigilance. Tapped creatures cannot block until they untap. While defending, spend remaining mana on instants or pair a creature and an attacker in either order. Check the projected damage before confirming. Shield stops the next hit, so two shielded creatures can both survive a clash. **Log** records their shields breaking. Quick playback shows your casts immediately and groups combat. In a duel, press P or use the replay selector for Instant or Detailed playback. Tournaments use simultaneous elimination rounds with byes when needed.
7. Open **My worlds** to browse the illustrated set, redraft the same cards, or remix one or two worlds. Select a world’s title during a game to search all 115 cards or filter by school, type and rarity. A redraft deals fresh packs. The menu also lets you return to unfinished tables.

At new tables, announcing a spell commits mana and targets and gives the opponent a chance to respond with an instant. The latest spell resolves first. A cast yields priority to the opponent. After a spell resolves, the active player has first choice if there are more spells pending. Two passes resolve the next spell. A player with no legal instant automatically passes. Cast bonuses apply immediately, entry bonuses wait for resolution, and a spell whose target becomes illegal goes to the graveyard without changing targets. With **Undertow**, a common Tide freeze spell can instead counter a pending opposing spell whose cost is at most the number of Tide lands you control, including spent lands. Canceling a spell never refunds mana.

Both players can cast instants after blocks lock and before damage. A blocked attacker stays blocked when its blocker falls or freezes. Trample still gets through. New tables offer a second main phase if you attack and still have a legal play after combat. You can cast another spell or play your land for the turn. You keep the same mana and cannot attack twice. Older tables retain their original casting and combat timing.

Each artifact draws one card on entry and gives the first creature you cast each turn a permanent +1/+1. Cast the artifact first. A creature cast before it entered still counts as your first creature that turn. The hand and cast preview show the available bonus, including extra copies.

A redraft of any saved world uses the latest rules. An unfinished first-edition table keeps three ten-card packs, twenty-card decks, automatic mana and 18 life.

Use arrows and Enter to draft, I to inspect and P to plan. In a duel, use H for your hand, A for all ready attackers and L for the log. Sound begins after a gesture. Use the speaker button to mute it. The game respects reduced motion independently.

Use **Save progress** to turn a guest into an account before changing devices or clearing cookies. Signing in to an existing identity replaces a guest session. Choose a player name and a password of 8–128 characters. Open your account to generate and store a recovery code. A reset consumes it and signs out other devices. There is no email reset. Guest access depends on the 30-day session cookie.

## Local development

Use Node 26 and npm. From the project directory run

```sh
npm ci
npx wrangler d1 migrations apply wildmagic --local
npm run build
npm start
```

Open http://127.0.0.1:8787. For UI development, run `npm run dev` in a second terminal with the Worker still running. Vite proxies API requests to port 8787. Local tables use the seeded generator. The hosted AI call is disabled on local hosts. No image credentials belong in the application.

```sh
npm run typecheck
npm test
WILD_MAGIC_BALANCE=full npm test
npm run playtest
```

The tests include a real local Workers runtime with isolated migrated D1, parallel moves, account and session checks, private packs, full drafts and brackets, React component output, combat controls, card images and a statistical balance check. The long run covers 5,000 single-school duels each for first edition, second edition before responses, and second edition with responses. The playtest command uses two HTTP clients against the running service. It creates test accounts and rooms in whichever database you target. For a deliberate live test use `npm run playtest -- https://wildmagic.mistystep.io`. To play the full Observatory bracket with a guest and seven bots, use `node --import tsx tests/tournament.mts` with the same optional origin.

## World generation and costs

- Every new world has 115 generated cards across five schools. Each second-edition pack opens with a rare slot with a one-in-eight chance of a mythic, followed by three uncommons and eleven commons. Each school gets at least two commons. Private pack randomness is independent of the public art seed.
- The server enforces eight keywords, spell effects, persistent artifacts and enchantments, entry and death abilities, legendary bonuses and five world rules. Generated text cannot add executable rules. The generator binds card titles, costs, stats, effects and images to the same immutable set. First-seat balance is tested separately from the visual presentation.
- A production table with ideas may use [Workers AI structured output](https://developers.cloudflare.com/workers-ai/features/json-mode/) for a name, story and motifs. The site shares eight attempts per UTC day, of which guests can use three. New ideas are shared with the other players and can be included in the model request. Invalid, unrelated, unavailable or late responses (over two seconds) fall back to the local story generator. Existing sets never require inference.
- All paintings use Nano Banana 3. New worlds mix 460 original paintings with 69 playful ones for Tide, Ember and Bloom. Twenty landscapes illustrate the lands. New printings are recorded on creation so saved cards keep their art. The build creates 224px WebP thumbnails for cards and reserves full paintings for inspection. An operator can publish a bespoke set using the [illustration guide](art-direction/render-world.md). No player action calls a paid image model. The launch ledger estimates $2.64 for the initial 22 renders, $0.60 for the five featured school sheets and $0.36 for three more sheets. Hosting and [text inference](https://developers.cloudflare.com/workers-ai/platform/pricing/) use the connected Cloudflare account.
- The image manifest and artwork must ship together. See [the public edition](src/featured.ts) and [its card list](https://wildmagic.mistystep.io/api/worlds/moonfall).

## Operations

The Worker serves the built assets and routes `/api/*` to the game. It owns move validation, private views, bot decisions, and atomic updates. Tables poll for a new revision while visible. Each seat also has an action sequence so simultaneous picks from different devices can safely advance the same room. A returning user receives the server snapshot. Multiplayer waits for human picks, deck locks and turns, with no automatic timeout or bot takeover.

The custom hostname, D1 binding and AI binding live in [wrangler.jsonc](wrangler.jsonc). Authenticate Wrangler for the intended account. Use new bindings and a different hostname before creating a separate installation. Apply compatible database migrations before deploying.

```sh
npx wrangler d1 migrations list wildmagic --remote
npx wrangler d1 migrations apply wildmagic --remote
npm run deploy
curl --fail --silent --show-error https://wildmagic.mistystep.io/api/health
```

Health checks query the actual database. Inspect Worker logs for failed requests. Keep databases, cookies, credentials, raw player data and the Nano Banana cache out of Git.

### Backup and recovery

[Export D1](https://developers.cloudflare.com/d1/best-practices/import-export-data/) to protected storage before data changes. Restrict access to the dump because it contains account hashes, table history and private suggestions.

```sh
umask 077
mkdir -p "$HOME/.wildmagic-backups"
npx wrangler d1 export wildmagic --remote --output "$HOME/.wildmagic-backups/wildmagic-$(date -u +%Y%m%dT%H%M%SZ).sql"
```

Keep encrypted off-device copies. Verify a backup by importing it into a separate, empty local D1 database. Check the accounts, seats, worlds, library and rooms counts, run `PRAGMA foreign_key_check`, then play a disposable table there. Use [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) or a reviewed replacement database to recover production. A restore can revive old sessions and superseded account credentials. Invalidate sessions and reconcile account changes before reopening play.

