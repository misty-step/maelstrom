import { shelf, type Listing } from './catalog'
import { curated } from './publicEditions'
import { BETTER_AUTH_BROWSER_ROUTES } from './betterAuth'

export function buildLlmsTxt(origin: string, available: readonly Listing[] = shelf): string {
  const base = origin.replace(/\/+$/, '')
  const defaultWorld = available[0] ?? shelf[0]
  const setLines = available
    .map((s) => {
      const engine = curated.get(s.id)?.bell || s.id === 'bell' ? 'bell' : 'classic'
      return `- ${s.title} (\`${s.id}\`, slug \`${s.slug}\`, ${s.size} cards, ${engine} engine): GET ${base}/api/worlds/${s.id}`
    })
    .join('\n')

  const authRoutes = BETTER_AUTH_BROWSER_ROUTES.map((r) => `- \`/api/auth/${r}\``).join('\n')

  return `# Maelstrom

> Illustrated Draft and Sealed card game by Misty Step. Draft bold decks, master clean mana, duel immediately — headless by default over JSON HTTP.

## Discovery

- Health & version: \`GET ${base}/api/health\`
- OpenAPI 3.1.0 spec: \`GET ${base}/openapi.json\`
- Free sets catalog: \`GET ${base}/api/worlds\`
- Read-only Personal API index: \`GET ${base}/api/v1\`
- Personal API guide: \`GET ${base}/agents.md\`

## Quickstart: Inspect Sets, Draft, Build, and Duel (No Sign-Up Needed)

Every POST/DELETE API request expects \`Content-Type: application/json\`. Persist cookies across requests (\`-c cookies.txt -b cookies.txt\`). For automated QA browsers/scripts, include \`MistyStep-QA/1.0\` in your \`User-Agent\`. Never trigger paid custom-set commissions (\`POST /api/funding\` or \`studio: true\`) during automated play.

### 1. Discover curated free sets and inspect cards

\`\`\`sh
# List all playable curated free sets (IDs, slugs, card counts, engines)
curl -sS ${base}/api/worlds

# Inspect one full set (lore, world rule, mechanics, tokens, all cards)
curl -sS ${base}/api/worlds/${defaultWorld.id}
\`\`\`

Curated sets on the shelf:
${setLines}

### 2. Start a zero-friction guest session

\`\`\`sh
curl -sS -c cookies.txt -X POST ${base}/api/guest \\
  -H 'Content-Type: application/json' \\
  -d '{}'
\`\`\`

Returns \`{ user, signIn, rooms, worlds }\` and sets an HttpOnly session cookie. Keep \`user.id\` handy for optional \`X-WM-Seat: <user.id>\` checks.

### 3. Open a solo Draft or Sealed table

\`\`\`sh
# Solo 45-pick Draft against bots on ${defaultWorld.title}
curl -sS -b cookies.txt -X POST ${base}/api/rooms \\
  -H 'Content-Type: application/json' \\
  -d '{"solo":true,"worldId":"${defaultWorld.id}","format":"draft"}'

# Or skip straight to 90-card Sealed deckbuilding:
curl -sS -b cookies.txt -X POST ${base}/api/rooms \\
  -H 'Content-Type: application/json' \\
  -d '{"solo":true,"worldId":"${defaultWorld.id}","format":"sealed"}'
\`\`\`

Response is a \`TableSnapshot\`: \`{ code, version, redraft, view }\`.
Every move sends \`{ version, seq, action }\` to \`POST ${base}/api/rooms/{code}\` using the latest \`version\` and \`view.seq\`.

### 4. Draft picks (\`view.stage === "draft"\`)

Read \`view.pack\` (15 cards down to 1 across 3 packs) and submit a 0-based index:

\`\`\`sh
curl -sS -b cookies.txt -X POST ${base}/api/rooms/CODE \\
  -H 'Content-Type: application/json' \\
  -d '{"version":1,"seq":0,"action":{"type":"pick","index":0}}'
\`\`\`

Repeat 45 times until \`view.stage === "build"\`.

### 5. Lock your 40-card deck (\`view.stage === "build"\`)

Pick 23 card indices from \`view.pool\` (or use \`view.recommended\` directly), plus an optional 17-element \`lands\` array of schools (\`Ember\`, \`Tide\`, \`Bloom\`, \`Dusk\`, \`Dawn\`):

\`\`\`sh
curl -sS -b cookies.txt -X POST ${base}/api/rooms/CODE \\
  -H 'Content-Type: application/json' \\
  -d '{"version":46,"seq":45,"action":{"type":"deck","indices":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22]}}'
\`\`\`

When all seats lock their decks, \`view.stage\` becomes \`"battle"\`.

### 6. Play a duel (\`view.stage === "battle"\`)

- **Bell engine sets** (all modern curated sets & \`bell\`): \`view.bell\` is populated and \`view.bell.legal\` enumerates every legal move with \`index\`, \`kind\`, and \`label\`. Submit any legal move:
  \`\`\`sh
  curl -sS -b cookies.txt -X POST ${base}/api/rooms/CODE \\
    -H 'Content-Type: application/json' \\
    -d '{"version":47,"seq":46,"action":{"type":"bell","index":0}}'
  \`\`\`
- **Classic engine sets** (\`moonfall\` / procedural classic worlds): \`view.battle\` is populated. Actions are:
  - \`{"type":"cast","index":0,"target":"...","lands":[0,1]}\` (index into \`view.battle.hand\`)
  - \`{"type":"attack","attackers":["unit-id"]}\`
  - \`{"type":"block","blocks":{"blocker-id":"attacker-id"}}\`
  - \`{"type":"pass"}\`
- **Concede or hand off to a bot**: \`{"type":"concede"}\` or \`{"type":"handoff"}\`.
- Continue until \`view.stage === "complete"\` and \`view.champion\` is set.

### 7. Multiplayer tables & polling

- Check invite code before signing in: \`GET ${base}/api/tables/{code}\` -> \`{"found":true}\`
- Create open lobby: \`POST ${base}/api/rooms\` with \`{"worldId":"${defaultWorld.id}","format":"draft"}\`
- Join lobby: \`POST ${base}/api/rooms/{code}/join\` with \`{"nickname":"Wayfinder"}\`
- Add/remove bots: \`{"type":"bot"}\` / \`{"type":"removeBot","id":"bot1"}\`
- Start table (host, >= 2 seats): \`{"type":"start"}\`
- Poll efficiently: \`GET ${base}/api/rooms/{code}?since={version}\` (returns \`{"unchanged":true}\` when nothing changed; optional \`X-WM-Cursor\` header enables compact deltas).
- Post-duel feedback: \`POST ${base}/api/rooms/{code}/feedback\` with \`{"round":1,"experience":"smooth","note":"..."}\`

## Accounts, Passwordless Auth & Settings

- Current player, rooms & saved archive: \`GET ${base}/api/me\`
- Sign out: \`POST ${base}/api/logout\` (clears legacy and Better Auth cookies)
- Legacy continuity: \`POST ${base}/api/login\`, \`POST ${base}/api/recover\`, \`POST ${base}/api/recovery-code\` (\`POST /api/signup\` is retired, 410 Gone)
- Seat-checked account routes (require session cookie + \`X-WM-Seat: <user.id>\`):
  - \`POST ${base}/api/account/name\` (\`{"name":"..."}\`)
  - \`POST ${base}/api/account/email\` (\`{"email":"..."}\`) and \`GET ${base}/api/account/email/verify?token=...\`
  - \`GET ${base}/api/passkeys\`, \`POST ${base}/api/passkeys/remove\`, \`DELETE ${base}/api/passkeys/{id}\`
  - \`GET ${base}/api/keys\`, \`POST ${base}/api/keys\`, \`DELETE ${base}/api/keys/{id}\` (or \`POST\`)
  - \`GET ${base}/api/support\`, \`POST ${base}/api/support\`
  - \`GET ${base}/api/ratings/{id}\`, \`POST ${base}/api/ratings/{id}\`
  - \`GET ${base}/api/funding\`, \`POST ${base}/api/funding\`
- Better Auth passwordless routes (when \`signIn.on === true\`):
${authRoutes}

## Read-Only Personal API (\`/api/v1/*\`)

For personal AI assistants reading one signed-in player's archive with a scoped Bearer key (\`Authorization: Bearer maelstrom_…\`, scopes: \`profile\`, \`worlds\`, \`drafts\`, \`matches\`, 120 req/min):

- \`GET ${base}/api/v1\` — Public JSON discovery index
- \`GET ${base}/api/v1/me\` — Player profile & record counts (\`profile\`)
- \`GET ${base}/api/v1/worlds\` & \`GET ${base}/api/v1/worlds/{id}\` — Saved worlds & serialized cards (\`worlds\`)
- \`GET ${base}/api/v1/drafts\` & \`GET ${base}/api/v1/drafts/{code}\` — Draft/Sealed pools, decks, lands & bench (\`drafts\`)
- \`GET ${base}/api/v1/matches\` & \`GET ${base}/api/v1/matches/{code}\` — Brackets, duel outcomes & champion deck (\`matches\`)

## Operator Ledger (\`/api/admin/*\`)

Requires operator cookie (\`POST ${base}/api/admin/unlock\` / \`POST ${base}/api/admin/lock\`) or a dashboard-authorized account session:
\`GET ${base}/api/admin\`, \`GET ${base}/api/admin/sets/{id}\`, \`GET ${base}/api/admin/signals\`, \`GET ${base}/api/admin/draft-night\`, \`GET/POST ${base}/api/admin/support\`.
`
}
