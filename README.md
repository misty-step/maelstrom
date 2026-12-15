# Wild Magic

A limited Magic: The Gathering game with original, generated cards. Draft a new world with friends or a bot, build a forty-card deck, and duel under real Magic rules.

[Product intent](intent/overview.md) · [Design](DESIGN.md) · [Rules coverage](docs/RULES.md) · [Play](https://wildmagic.mistystep.io)

## The game

Wild Magic is a booster-draft game. Every world is an original set:

- Five colors: White, Blue, Black, Red and Green.
- Authentic card anatomy, mana costs, card types, rarities and set symbols.
- Evergreen keywords such as flying, reach, trample, first strike, double strike, deathtouch, lifelink, vigilance, haste, menace, prowess, flash, ward and hexproof.
- Returning mechanics such as cycling, kicker, flashback, scry, surveil, treasure and fight.
- One or two new set mechanics invented by the forge and compiled by the engine.
- Ten two-color draft archetypes, gold signpost uncommons, colorless artifacts and nonbasic lands.
- Original names, rules text, flavor and illustrations. No Wizards card data, names or art.

The rules engine uses colored mana, lands, the stack, priority, responses, the full combat sequence, state-based actions, triggered and activated abilities, counters and continuous effects. It is kitchen-table-complete first. The card and ability model is structured so planeswalkers, layers and replacement effects can be added without a rewrite.

## Play

1. Choose **Play solo** for a bot opponent, or **Host with friends** and share the six-character code. Up to eight players. Each player can add one idea for the world.
2. The forge writes a new set around the table's ideas. Open **Library** to inspect every card, faction and mechanic.
3. Draft three packs of fifteen. Pick one card and pass the pack. Aim for about fifteen creatures and two colors. The deck builder suggests twenty-three cards and seventeen basic lands; adjust either before you lock.
4. Bring your opponent from twenty life to zero. Play lands for colored mana, cast spells at the right time, answer an opponent's spell with an instant, attack, block and use the stack. Your opponent uses the same rules.
5. Redraft a saved world or start a new one from your library. A redraft keeps the exact cards, art and mechanic.

## Local development

Use Node 26 and npm. From the project directory run:

```sh
npm ci
npx wrangler d1 migrations apply wildmagic --local
npm run build
npm start
```

Open http://127.0.0.1:8787. For UI development, run `npm run dev` in a second terminal with the Worker still running. Vite proxies API requests to port 8787.

```sh
npm run typecheck
npm test
```

The tests cover the duel engine, card text, the set forge, the draft room and a server-side render of the app. They use the generated sample set and do not call a model or an image service.

## Architecture

- `src/app` — React client: auth, home, lobby, draft, deck builder, duel and card library.
- `src/worker.ts` — Cloudflare Worker API, room persistence and asset serving.
- `src/auth.ts` — guest, account, session and recovery flows.
- `src/mtg/types.ts` — colors, costs, cards, abilities, effects, game state and public views.
- `src/mtg/mana.ts` — colored mana, mana abilities, payment and floating mana.
- `src/mtg/keywords.ts` — evergreen keyword names and reminder text.
- `src/mtg/render.ts` — the single renderer for card types, costs and rules text.
- `src/mtg/engine.ts` — turn structure, priority, stack, mana, combat, state-based actions, triggers, continuous effects and public views.
- `src/mtg/cards.ts` — card factories and validation.
- `src/mtg/forge.ts` — set, card and mechanic generation, color pie, archetypes and art assignment.
- `src/mtg/bot.ts` — draft, deck-building and duel heuristics.
- `src/mtg/room.ts` — draft room, pack passing, deck submission and elimination bracket.
- `src/mtg/sample.ts` — a handcrafted validation set used by the engine tests.
- `src/mtg/featured.ts` — the deterministic featured world.

The server owns card definitions, drafts, decks and duels. A saved set is immutable. The client only renders the server's view and submits actions.

## Generated sets

Each world has about 180 cards: commons, uncommons, rares, mythics, ten signpost uncommons, ten artifacts and ten nonbasic lands. The forge checks color identity, mana curves, creature and spell counts, mechanic distribution, names, card text and card validation. Every card gets a distinct original painting from the Wild Magic library.

A custom mechanic is a named, validated ability in the engine's card vocabulary. It can trigger on entering, attacking, blocking, dying, casting, drawing, landfall or an end step; it can have a condition; it can create tokens, draw, deal damage, gain life, pump, tap, discard, scry or fight. The forge selects a composition, names it from the set's motifs and applies it to several cards across its colors. The card text is rendered from the same structure the engine executes. The engine rejects a mechanic it cannot run.

## Deploy

The Worker serves the built assets and routes `/api/*` to the game. It owns validation, private views, bots and atomic updates. Tables poll for a new revision while visible. Custom hostname, D1 binding and AI binding live in `wrangler.jsonc`.

```sh
npx wrangler d1 migrations list wildmagic --remote
npx wrangler d1 migrations apply wildmagic --remote
npm run deploy
curl --fail --silent --show-error https://wildmagic.mistystep.io/api/health
```

Keep databases, cookies, credentials and raw player data out of Git. Export D1 before data changes and keep encrypted off-device copies.
