# Maelstrom personal API

Read-only access to one Maelstrom player's saved worlds, card pools, drafts,
Sealed decks, and match history, for the personal AI assistant they choose to
share a key with. Nothing here can make picks, play moves, spend funds, or
change an account.

- Base URL: `https://maelstrom.mistystep.io/api/v1`
- Every response is JSON. Every request is a `GET`.
- `GET /api/v1` (no key needed) returns a machine-readable JSON index of all
  endpoints and scopes.

## Get a key

In Maelstrom, sign in with your email link or passkey, open **Settings**, then
**Personal API keys**. Give the key a name and choose what it may read:

| Scope     | Lets the key read                                                   |
| --------- | ------------------------------------------------------------------- |
| `profile` | `/me`: player name, linked email, and summary counts                |
| `worlds`  | `/worlds` and `/worlds/{id}`: saved editions and complete card list |
| `drafts`  | `/drafts` and `/drafts/{code}`: your card pools, decks, and benches |
| `matches` | `/matches` and `/matches/{code}`: brackets, duels, and results      |

The full key (`maelstrom_…`) is shown once when created. Revoke any key from
**Settings → Personal API keys** at any time; revoked keys stop working
immediately.

## Authenticate

Send the key as a bearer token on every request:

```sh
curl https://maelstrom.mistystep.io/api/v1/me \
  -H "Authorization: Bearer maelstrom_YOUR_KEY"
```

Each key may make up to 120 requests per minute.

## Endpoints

### `GET /api/v1/me`

Who the player is and a summary of their archive and play record. Requires
`profile`.

```json
{
  "id": "8c5f…",
  "name": "Wayfinder",
  "email": "player@example.com",
  "member_since": "2026-12-19T12:00:00.000Z",
  "counts": {
    "saved_worlds": 4,
    "tables_total": 7,
    "tables_completed": 5,
    "tables_in_progress": 2,
    "draft_tables": 5,
    "sealed_tables": 2,
    "match_wins": 9,
    "match_losses": 4,
    "tournaments_won": 2
  }
}
```

`email` is `null` if the account uses a passkey without a linked email address.

### `GET /api/v1/worlds`

Worlds in the player's saved archive, newest first. Requires `worlds`.

| Query    | Meaning                                              |
| -------- | ---------------------------------------------------- |
| `limit`  | Worlds per page, 1 to 100. Default 20.               |
| `cursor` | `next_cursor` from the previous page. Omit to start. |

```json
{
  "worlds": [
    {
      "id": "bell",
      "title": "The Thirteenth Bell",
      "description": "At midnight you can buy an hour of tomorrow…",
      "rule_name": "Borrowed Time",
      "rule_text": "…",
      "edition_rules": "bell",
      "card_count": 120,
      "saved_at": "2026-12-19T12:05:00.000Z",
      "url": "https://maelstrom.mistystep.io/api/v1/worlds/bell"
    }
  ],
  "total": 4,
  "next_cursor": null
}
```

### `GET /api/v1/worlds/{id}`

One saved world in full: metadata, world rule, tokens, draft archetypes (when
present), and the complete card list. Requires `worlds`.

```json
{
  "id": "bell",
  "title": "The Thirteenth Bell",
  "description": "…",
  "edition_rules": "bell",
  "rule_name": "Borrowed Time",
  "rule_text": "…",
  "mana_rule": "Every colored mana symbol is strictly required (joined with +); Maelstrom has no hybrid mana.",
  "ideas": [],
  "draft_plans": [],
  "mechanics": null,
  "tokens": [],
  "card_count": 120,
  "cards": [
    {
      "id": "bell-1",
      "name": "Clockwork Usher",
      "color": "White",
      "school": "Dawn",
      "cost": "2 mana · 1 white + 1 of any kind",
      "mana_code": "1W",
      "mana_requirement": "2 mana: 1 generic + 1 White (Dawn)",
      "mana_value": 2,
      "mana_symbols": ["White"],
      "rarity": "common",
      "type": "Creature",
      "subtype": "Creature · Artificer",
      "kind": "creature",
      "power": 2,
      "toughness": 2,
      "keyword": "Vigilance",
      "rules_text": "Vigilance",
      "flavor": "…",
      "mechanic": null
    }
  ],
  "extras": []
}
```

### `GET /api/v1/drafts`

Tables where the player holds a seat (Draft and Sealed), newest first. Requires
`drafts`.

| Query    | Meaning                                              |
| -------- | ---------------------------------------------------- |
| `limit`  | Tables per page, 1 to 100. Default 20.               |
| `cursor` | `next_cursor` from the previous page. Omit to start. |

```json
{
  "drafts": [
    {
      "code": "H7M4YK",
      "world_id": "bell",
      "world_title": "The Thirteenth Bell",
      "format": "sealed",
      "stage": "complete",
      "players": 2,
      "pool_size": 90,
      "deck_locked": true,
      "deck_size": 40,
      "updated_at": "2026-12-19T12:30:00.000Z",
      "url": "https://maelstrom.mistystep.io/api/v1/drafts/H7M4YK"
    }
  ],
  "total": 7,
  "next_cursor": null
}
```

### `GET /api/v1/drafts/{code}`

The player's own card pool, current open pack (during an active draft before
locking a pick), compiled set mechanics (`printed_rule`) and tokens, locked main
deck, basic land split, and bench cards for one Draft or Sealed table. Other
players' unopened packs and hidden pools are never exposed. Requires `drafts`.

```json
{
  "code": "H7M4YK",
  "world_id": "bell",
  "world_title": "The Thirteenth Bell",
  "world_url": "https://maelstrom.mistystep.io/api/v1/worlds/bell",
  "format": "draft",
  "stage": "battle",
  "updated_at": "2026-12-19T12:30:00.000Z",
  "seat": { "name": "Wayfinder", "handed_off": false, "eliminated": false },
  "players": [
    { "name": "Wayfinder", "bot": false, "eliminated": false, "is_you": true },
    { "name": "Vesper", "bot": true, "eliminated": false, "is_you": false }
  ],
  "draft_progress": null,
  "pool_size": 45,
  "pool": [],
  "deck_locked": true,
  "deck": [],
  "lands": { "White": 9, "Blue": 8 },
  "bench": []
}
```

### `GET /api/v1/matches`

Completed and in-progress tournaments where the player reached duels, newest
first. Supports `limit` and `cursor`. Requires `matches`.

```json
{
  "matches": [
    {
      "code": "H7M4YK",
      "world_id": "bell",
      "world_title": "The Thirteenth Bell",
      "format": "draft",
      "stage": "complete",
      "players": 2,
      "updated_at": "2026-12-19T12:35:00.000Z",
      "wins": 1,
      "losses": 0,
      "eliminated": false,
      "champion": "Wayfinder",
      "won_tournament": true,
      "opponents": ["Vesper"],
      "url": "https://maelstrom.mistystep.io/api/v1/matches/H7M4YK"
    }
  ],
  "total": 5,
  "next_cursor": null
}
```

### `GET /api/v1/matches/{code}`

Bracket pairings, the player's own duel summaries (turn count, final life
totals, winner), and the champion's decklist once the tournament finishes.
Requires `matches`.

## Errors

Errors are JSON with an explanation in `error` and a link back here in `docs`.

| Status | Meaning                                                          |
| ------ | ---------------------------------------------------------------- |
| `401`  | Missing, invalid, or revoked API key.                            |
| `403`  | Valid key that lacks the scope required for this endpoint.       |
| `404`  | Unknown endpoint, or no world/table with that id in your account |
| `405`  | Non-`GET` method (this API is strictly read-only).               |
| `429`  | More than 120 requests in a minute on this key.                  |

## Draft Night Game Master coaching & rules check

Maelstrom’s live Game Master coaches active Draft Night picks strictly from the
canonical printed rules of your drafted pool, open pack, set mechanics, and
tokens:

- `POST /api/rooms/{code}/coach` (table session cookie + `X-WM-Seat`): live
  grounded Game Master advice and synergy evaluation during Draft Night.
- `GET /api/coaching-check` (public, no key required): live card-rule grounding
  audit across all 45 Draft Night picks in the three compiled Ancient Rome sets
  (including **Demagogue**, **Go Home**, and **Tithe Warden**).
- `POST /api/coaching-check/live` (public, rate-limited): test the live Game
  Master on any compiled Ancient Rome spotlight pick (`caseId`: `"demagogue"`,
  `"go-home"`, or `"tithe-warden"`, plus optional `question`).
- Interactive browser view: `https://maelstrom.mistystep.io/coaching-check`.

## For an agent reading this

Start with `GET /api/v1/me` to see how many worlds, drafts, and tournaments the
player has. Fetch `GET /api/v1/drafts` to inspect their latest Sealed pool or
Draft decklist (cards in `deck`, `lands`, and `bench`), cross-reference full set
synergies via `world_url`, and review tournament outcomes in `GET /api/v1/matches`.
