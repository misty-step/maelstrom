import pkg from '../package.json'
import { apiScopeList } from './betterAuth'
import { SCHOOLS } from './world'

type JsonObject = Record<string, unknown>

const NO_AUTH: JsonObject[] = []
const SESSION_AUTH: JsonObject[] = [{ SessionCookie: [] }, { LegacySessionCookie: [] }]
const OPTIONAL_SESSION_AUTH: JsonObject[] = [{}, ...SESSION_AUTH]
const SEAT_AUTH: JsonObject[] = [
  { SessionCookie: [], SeatHeader: [] },
  { LegacySessionCookie: [], SeatHeader: [] },
]
const PERSONAL_API_AUTH: JsonObject[] = [{ PersonalApiBearer: [] }]
const OPERATOR_AUTH: JsonObject[] = [{ OperatorCookie: [] }, ...SESSION_AUTH]
const PASSKEY_AUTH: JsonObject[] = [{ PasskeyChallengeCookie: [] }]
const PASSKEY_REG_AUTH: JsonObject[] = [
  { PasskeyChallengeCookie: [] },
  { SessionCookie: [], PasskeyChallengeCookie: [] },
  { LegacySessionCookie: [], PasskeyChallengeCookie: [] },
]

const noStoreHeaders: JsonObject = {
  'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
}

const noStoreWithCookieHeaders: JsonObject = {
  'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
  'Set-Cookie': { $ref: '#/components/headers/SetCookie' },
}

const publicCacheHeaders: JsonObject = {
  'Cache-Control': { $ref: '#/components/headers/CacheControlPublic' },
}

const jsonContent = (schema: JsonObject) => ({
  'application/json': { schema },
})

const errResp = (description: string) => ({
  description,
  headers: noStoreHeaders,
  content: jsonContent({ $ref: '#/components/schemas/ErrorResponse' }),
})

const v1ErrResp = (description: string) => ({
  description,
  headers: noStoreHeaders,
  content: jsonContent({ $ref: '#/components/schemas/PersonalApiError' }),
})

const pathParam = (name: string, description: string, schema: JsonObject = { type: 'string' }) => ({
  name,
  in: 'path',
  required: true,
  description,
  schema,
})

const queryParam = (name: string, description: string, schema: JsonObject, required = false) => ({
  name,
  in: 'query',
  required,
  description,
  schema,
})

const paginationParams = [
  queryParam('limit', 'Items per page (1 to 100, default 20).', {
    type: 'integer',
    minimum: 1,
    maximum: 100,
    default: 20,
  }),
  queryParam('cursor', 'Opaque offset cursor from the previous page next_cursor.', {
    type: 'string',
  }),
]

const roomCodeSchema: JsonObject = {
  type: 'string',
  pattern: '^[A-Za-z2-9]{6}$',
  example: 'H7M4YK',
}

export function buildOpenApiSpec(origin: string): JsonObject {
  const canonical = 'https://maelstrom.mistystep.io'
  const cleanOrigin = origin.replace(/\/+$/, '')
  const servers: JsonObject[] =
    cleanOrigin && cleanOrigin !== canonical
      ? [
          { url: cleanOrigin, description: 'Current Maelstrom server' },
          { url: canonical, description: 'Production Maelstrom server' },
        ]
      : [{ url: canonical, description: 'Production Maelstrom server' }]

  return {
    openapi: '3.1.0',
    info: {
      title: 'Maelstrom API',
      version: pkg.version,
      summary: 'Headless JSON API for Maelstrom — illustrated Draft and Sealed card game.',
      description:
        'Complete HTTP API for inspecting Maelstrom curated sets and cards, running guest or authenticated Draft and Sealed tables, playing Bell and Classic duels, managing passwordless accounts (magic links and passkeys), reading personal archives via scoped Bearer API keys (/api/v1/*), and administering the generation ledger.',
      contact: {
        name: 'Misty Step',
        url: canonical,
        email: 'hello@mistystep.io',
      },
      license: {
        name: 'MIT',
        url: 'https://github.com/misty-step/maelstrom/blob/master/LICENSE',
      },
    },
    servers,
    tags: [
      {
        name: 'Discovery',
        description:
          'Service health, OpenAPI 3.1 contract, agent guide (/llms.txt), and anonymous page telemetry.',
      },
      {
        name: 'Worlds',
        description:
          'Public curated free sets catalog, full world & card inspection, artwork, and set ratings.',
      },
      {
        name: 'Tables',
        description:
          'Create, join, poll, draft, deckbuild, and play Bell or Classic duels over JSON HTTP.',
      },
      {
        name: 'Account',
        description:
          'Guest sessions, player profile, email linking, passkey management, support, and legacy continuity.',
      },
      {
        name: 'Passwordless Auth',
        description:
          'Better Auth browser endpoints for one-tap magic-link email sign-in and WebAuthn passkeys.',
      },
      {
        name: 'Personal API',
        description:
          'Scoped read-only Bearer API keys (/api/keys*) and assistant archive endpoints (/api/v1/*).',
      },
      {
        name: 'Funding',
        description: 'Custom set studio credits and checkout availability.',
      },
      {
        name: 'Operator',
        description: 'Generation ledger, signals health, draft-night pacing, and studio support inbox.',
      },
    ],
    components: {
      securitySchemes: {
        SessionCookie: {
          type: 'apiKey',
          in: 'cookie',
          name: '__Secure-better-auth.session_token',
          description:
            'Better Auth HttpOnly session cookie for signed-in accounts (named better-auth.session_token on local HTTP).',
        },
        LegacySessionCookie: {
          type: 'apiKey',
          in: 'cookie',
          name: '__Host-maelstrom',
          description:
            'Guest and legacy continuity HttpOnly session cookie (named wm_local on local HTTP, __Host-wildmagic on wildmagic.mistystep.io).',
        },
        PasskeyChallengeCookie: {
          type: 'apiKey',
          in: 'cookie',
          name: 'better-auth-passkey',
          description:
            'Short-lived HttpOnly WebAuthn challenge cookie issued by passkey/generate-register-options or passkey/generate-authenticate-options.',
        },
        SeatHeader: {
          type: 'apiKey',
          in: 'header',
          name: 'X-WM-Seat',
          description:
            'Current player account UUID. Required on sensitive account/settings mutations and optional on room polling to guard against cross-tab seat switches.',
        },
        PersonalApiBearer: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'maelstrom_<token>',
          description:
            'Scoped read-only personal API key created via POST /api/keys or Settings -> Personal API keys.',
        },
        OperatorCookie: {
          type: 'apiKey',
          in: 'cookie',
          name: '__Host-WM-Operator',
          description:
            'Studio operator ledger HttpOnly cookie minted by POST /api/admin/unlock (named wm_operator_local on local HTTP).',
        },
      },
      headers: {
        CacheControlNoStore: {
          description: 'Prevents shared caching of session-scoped or live game payloads.',
          schema: { type: 'string', example: 'private, no-store' },
        },
        CacheControlPublic: {
          description: 'Cache policy for public discovery and catalog documents.',
          schema: { type: 'string', example: 'public, max-age=300' },
        },
        SetCookie: {
          description: 'HttpOnly session or challenge cookie set or cleared by the server.',
          schema: { type: 'string' },
        },
        CursorAck: {
          description:
            'Present with value "1" when the response body is a compact delta relative to the client X-WM-Cursor.',
          schema: { type: 'string', enum: ['1'] },
        },
        Location: {
          description: 'Redirect destination URL.',
          schema: { type: 'string', format: 'uri-reference' },
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          required: ['error'],
          properties: {
            error: { type: 'string' },
          },
        },
        PersonalApiError: {
          type: 'object',
          required: ['error', 'docs'],
          properties: {
            error: { type: 'string' },
            docs: { type: 'string', example: '/agents.md' },
          },
        },
        OkResponse: {
          type: 'object',
          required: ['ok'],
          properties: {
            ok: { type: 'boolean' },
          },
          additionalProperties: false,
        },
        SignInStatus: {
          type: 'object',
          required: ['on', 'email'],
          properties: {
            on: { type: 'boolean', description: 'True when Better Auth secret is configured.' },
            email: { type: 'boolean', description: 'True when email link delivery is configured.' },
          },
        },
        HealthResponse: {
          type: 'object',
          required: ['ok', 'service', 'version', 'sha', 'release', 'signIn', 'openapi', 'llms', 'links'],
          properties: {
            ok: { type: 'boolean', const: true },
            service: { type: 'string', const: 'maelstrom' },
            version: { type: 'string', example: pkg.version },
            sha: { type: 'string', example: '7b815730e2cdbe4e6a4f7de48122bc3d214e3e74' },
            release: { type: 'string', example: '7b815730e2cdbe4e6a4f7de48122bc3d214e3e74' },
            signIn: { $ref: '#/components/schemas/SignInStatus' },
            openapi: { type: 'string', const: '/openapi.json' },
            llms: { type: 'string', const: '/llms.txt' },
            links: {
              type: 'object',
              required: ['openapi', 'llms', 'agents', 'personalApi'],
              properties: {
                openapi: { type: 'string', const: '/openapi.json' },
                llms: { type: 'string', const: '/llms.txt' },
                agents: { type: 'string', const: '/agents.md' },
                personalApi: { type: 'string', const: '/api/v1' },
              },
            },
          },
        },
        School: {
          type: 'string',
          enum: [...SCHOOLS],
        },
        Format: {
          type: 'string',
          enum: ['draft', 'sealed'],
        },
        Stage: {
          type: 'string',
          enum: ['lobby', 'draft', 'build', 'battle', 'complete'],
        },
        ApiScope: {
          type: 'string',
          enum: [...apiScopeList],
        },
        CatalogWorld: {
          type: 'object',
          required: [
            'id',
            'slug',
            'title',
            'hook',
            'released',
            'size',
            'engine',
            'cover',
            'url',
            'pageUrl',
          ],
          properties: {
            id: { type: 'string' },
            slug: { type: 'string' },
            title: { type: 'string' },
            hook: { type: 'string' },
            released: { type: 'string' },
            size: { type: 'integer' },
            engine: { type: 'string', enum: ['bell', 'classic'] },
            cover: { type: 'string' },
            url: { type: 'string' },
            pageUrl: { type: 'string' },
          },
        },
        CatalogResponse: {
          type: 'object',
          required: ['worlds'],
          properties: {
            worlds: {
              type: 'array',
              items: { $ref: '#/components/schemas/CatalogWorld' },
            },
          },
        },
        Card: {
          type: 'object',
          required: ['id', 'name', 'school', 'kind', 'rarity', 'cost', 'power', 'health', 'text', 'art'],
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            school: { $ref: '#/components/schemas/School' },
            kind: { type: 'string', enum: ['creature', 'spell'] },
            rarity: { type: 'string', enum: ['common', 'uncommon', 'rare', 'mythic'] },
            cost: { type: 'integer' },
            power: { type: 'integer' },
            health: { type: 'integer' },
            text: { type: 'string' },
            art: { type: 'integer' },
            symbols: { type: 'array', items: { $ref: '#/components/schemas/School' } },
            subtype: { type: 'string' },
            keyword: { type: 'string' },
            effect: { type: 'string' },
            amount: { type: 'integer' },
            flavor: { type: 'string' },
            bell: { type: 'integer' },
            invocation: { type: 'string' },
            illustration: { type: 'string' },
            subject: { type: 'string' },
            signatureName: { type: 'string' },
            lanes: { type: 'array', items: { type: 'string' } },
            script: { type: 'object', additionalProperties: true },
            signature: { type: 'object', additionalProperties: true },
          },
          additionalProperties: true,
        },
        CardRef: {
          type: 'object',
          description:
            'Tagged card reference returned in compact table snapshots (X-WM-Cursor: 1). Resolve $card against the cached World.cards, World.extras, or basic lands.',
          required: ['$card'],
          properties: {
            $card: { type: 'string' },
          },
          additionalProperties: false,
        },
        World: {
          type: 'object',
          required: [
            'id',
            'name',
            'lore',
            'seed',
            'rule',
            'ruleName',
            'ruleText',
            'cards',
            'ideas',
            'parents',
          ],
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            lore: { type: 'string' },
            seed: { type: 'integer' },
            rule: { type: 'string', enum: ['tide', 'bloom', 'embers', 'echo', 'mist'] },
            ruleName: { type: 'string' },
            ruleText: { type: 'string' },
            bell: { type: 'boolean' },
            cards: { type: 'array', items: { $ref: '#/components/schemas/Card' } },
            extras: { type: 'array', items: { $ref: '#/components/schemas/Card' } },
            ideas: { type: 'array', items: { type: 'string' } },
            parents: { type: 'array', items: { type: 'string' } },
            bellLaw: { type: 'object', additionalProperties: true },
            mechanic: { type: 'object', additionalProperties: true },
            design: { type: 'object', additionalProperties: true },
          },
          additionalProperties: true,
        },
        WorldResponse: {
          type: 'object',
          required: ['world'],
          properties: {
            world: { $ref: '#/components/schemas/World' },
          },
        },
        RatingSummary: {
          type: 'object',
          required: ['votes', 'average', 'mine', 'eligible'],
          properties: {
            votes: { type: 'integer' },
            average: { type: ['number', 'null'] },
            mine: { type: ['integer', 'null'] },
            eligible: { type: 'boolean' },
          },
        },
        UserProfile: {
          type: 'object',
          required: ['id', 'name', 'guest', 'hasRecovery', 'email', 'hasPassword', 'passkeys'],
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            guest: { type: 'boolean' },
            hasRecovery: { type: 'boolean' },
            email: { type: ['string', 'null'] },
            hasPassword: { type: 'boolean' },
            passkeys: { type: 'integer' },
          },
        },
        RoomSummary: {
          type: 'object',
          required: ['code', 'phase', 'title', 'updated', 'players', 'format'],
          properties: {
            code: { type: 'string' },
            phase: { $ref: '#/components/schemas/Stage' },
            title: { type: 'string' },
            updated: { type: 'integer' },
            players: { type: 'integer' },
            format: { $ref: '#/components/schemas/Format' },
          },
        },
        LibraryWorldSummary: {
          type: 'object',
          required: ['id', 'title', 'description', 'ruleName', 'ruleText', 'created', 'seed'],
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            description: { type: 'string' },
            ruleName: { type: 'string' },
            ruleText: { type: 'string' },
            created: { type: 'integer' },
            seed: { type: ['integer', 'null'] },
          },
        },
        HomeResponse: {
          type: 'object',
          required: ['user', 'signIn', 'rooms', 'worlds'],
          properties: {
            user: {
              oneOf: [{ $ref: '#/components/schemas/UserProfile' }, { type: 'null' }],
            },
            signIn: { $ref: '#/components/schemas/SignInStatus' },
            dashboard: { type: 'boolean' },
            rooms: { type: 'array', items: { $ref: '#/components/schemas/RoomSummary' } },
            worlds: { type: 'array', items: { $ref: '#/components/schemas/LibraryWorldSummary' } },
          },
        },
        TablePeekResponse: {
          type: 'object',
          required: ['found'],
          properties: {
            found: { type: 'boolean' },
          },
        },
        CreateRoomRequest: {
          type: 'object',
          properties: {
            solo: {
              type: 'boolean',
              description: 'When true, fills seats with bots and starts immediately.',
            },
            format: { $ref: '#/components/schemas/Format' },
            worldId: { type: 'string', description: 'Curated free set ID or saved archive world ID.' },
            remixIds: {
              type: 'array',
              maxItems: 2,
              items: { type: 'string' },
              description: 'Local-only remix parent world IDs (mutually exclusive with worldId).',
            },
            studio: {
              type: 'boolean',
              description: 'Commission a new studio-generated set (requires sign-in and funding).',
            },
            idea: { type: 'string', description: 'Creative world prompt contributed to the table.' },
            nickname: {
              type: 'string',
              description: 'Optional 2-20 character seat nickname for guest sessions.',
            },
            funding: { type: 'string', enum: ['credit', 'operator'] },
            rehearsal: { type: 'boolean' },
          },
        },
        JoinRoomRequest: {
          type: 'object',
          properties: {
            nickname: {
              type: 'string',
              description: 'Optional 2-20 character seat nickname for guest sessions.',
            },
            idea: { type: 'string', description: 'Optional creative world prompt.' },
          },
        },
        GameAction: {
          oneOf: [
            {
              type: 'object',
              required: ['type', 'idea'],
              properties: { type: { const: 'idea' }, idea: { type: 'string' } },
            },
            {
              type: 'object',
              required: ['type'],
              properties: { type: { const: 'bot' } },
            },
            {
              type: 'object',
              required: ['type', 'id'],
              properties: { type: { const: 'removeBot' }, id: { type: 'string' } },
            },
            {
              type: 'object',
              required: ['type', 'id'],
              properties: { type: { const: 'transfer' }, id: { type: 'string' } },
            },
            {
              type: 'object',
              required: ['type', 'id'],
              properties: { type: { const: 'dismiss' }, id: { type: 'string' } },
            },
            {
              type: 'object',
              required: ['type'],
              properties: { type: { const: 'claim' } },
            },
            {
              type: 'object',
              required: ['type'],
              properties: { type: { const: 'leave' } },
            },
            {
              type: 'object',
              required: ['type'],
              properties: { type: { const: 'handoff' } },
            },
            {
              type: 'object',
              required: ['type'],
              properties: { type: { const: 'start' } },
            },
            {
              type: 'object',
              required: ['type', 'index'],
              properties: {
                type: { const: 'pick' },
                index: { type: 'integer', minimum: 0, description: '0-based index into view.pack.' },
              },
            },
            {
              type: 'object',
              required: ['type', 'indices'],
              properties: {
                type: { const: 'deck' },
                indices: {
                  type: 'array',
                  items: { type: 'integer', minimum: 0 },
                  description:
                    'Card indices into view.pool (typically 23 spells/creatures, e.g. view.recommended).',
                },
                lands: {
                  type: 'array',
                  minItems: 17,
                  maxItems: 17,
                  items: { $ref: '#/components/schemas/School' },
                  description:
                    'Optional explicit 17-land school allocation (defaults to auto-balanced lands).',
                },
              },
            },
            {
              type: 'object',
              required: ['type', 'index'],
              properties: {
                type: { const: 'bell' },
                index: {
                  type: 'integer',
                  minimum: 0,
                  description: 'Move index from view.bell.legal[].index.',
                },
                quiet: { type: 'boolean' },
              },
            },
            {
              type: 'object',
              required: ['type', 'index'],
              properties: {
                type: { const: 'cast' },
                index: {
                  type: 'integer',
                  minimum: 0,
                  description: '0-based index into view.battle.hand.',
                },
                target: { type: ['string', 'null'] },
                lands: { type: 'array', maxItems: 17, items: { type: 'integer', minimum: 0 } },
              },
            },
            {
              type: 'object',
              required: ['type', 'attackers'],
              properties: {
                type: { const: 'attack' },
                attackers: { type: 'array', items: { type: 'string' } },
              },
            },
            {
              type: 'object',
              required: ['type', 'blocks'],
              properties: {
                type: { const: 'block' },
                blocks: { type: 'object', additionalProperties: { type: 'string' } },
              },
            },
            {
              type: 'object',
              required: ['type'],
              properties: { type: { const: 'pass' } },
            },
            {
              type: 'object',
              required: ['type'],
              properties: { type: { const: 'concede' } },
            },
          ],
        },
        RoomActionRequest: {
          oneOf: [
            {
              type: 'object',
              required: ['version', 'action'],
              properties: {
                version: { type: 'integer', minimum: 1 },
                seq: { type: 'integer', minimum: 0 },
                action: { $ref: '#/components/schemas/GameAction' },
                funding: { type: 'string', enum: ['credit', 'operator'] },
              },
            },
            {
              type: 'object',
              required: ['forge'],
              properties: {
                forge: { type: 'boolean', const: true },
              },
            },
          ],
        },
        BellPlayOption: {
          type: 'object',
          required: ['kind', 'label', 'score', 'index'],
          properties: {
            kind: {
              type: 'string',
              enum: [
                'play',
                'cast',
                'activate',
                'attack',
                'block',
                'assign',
                'pass',
                'choice',
                'keep',
                'mulligan',
              ],
            },
            label: { type: 'string' },
            source: { type: 'string' },
            targets: { type: 'array', items: { type: 'string' } },
            score: { type: 'number' },
            index: { type: 'integer', minimum: 0 },
            payment: { type: 'object', additionalProperties: true },
            card: { $ref: '#/components/schemas/Card' },
          },
        },
        BellView: {
          type: 'object',
          required: [
            'winner',
            'priority',
            'active',
            'phase',
            'turn',
            'me',
            'foe',
            'hand',
            'legal',
            'moments',
            'incoming',
            'stack',
            'log',
            'prompt',
            'projection',
          ],
          properties: {
            winner: { type: ['string', 'null'] },
            priority: { type: 'string' },
            active: { type: 'string' },
            phase: { type: 'string' },
            turn: { type: 'integer' },
            me: { type: 'object', additionalProperties: true },
            foe: { type: 'object', additionalProperties: true },
            hand: { type: 'array', items: { type: 'object', additionalProperties: true } },
            legal: { type: 'array', items: { $ref: '#/components/schemas/BellPlayOption' } },
            moments: { type: 'array', items: { type: 'object', additionalProperties: true } },
            incoming: { type: 'object', additionalProperties: { type: 'number' } },
            stack: { type: 'array', items: { type: 'object', additionalProperties: true } },
            log: { type: 'array', items: { type: 'string' } },
            prompt: { type: 'string' },
            projection: { type: 'array', items: { type: 'string' } },
            canPassQuiet: { type: 'boolean' },
            frames: { type: 'array', items: { type: 'object', additionalProperties: true } },
          },
        },
        BattleView: {
          type: 'object',
          required: [
            'events',
            'you',
            'foe',
            'hand',
            'phase',
            'turn',
            'active',
            'priority',
            'attackers',
            'log',
            'winner',
          ],
          properties: {
            events: { type: 'array', items: { type: 'object', additionalProperties: true } },
            you: { type: 'object', additionalProperties: true },
            foe: { type: 'object', additionalProperties: true },
            hand: { type: 'array', items: { $ref: '#/components/schemas/Card' } },
            phase: { type: 'string', enum: ['main', 'block', 'clash', 'finished'] },
            turn: { type: 'integer' },
            active: { type: 'string' },
            priority: { type: 'string' },
            attackers: { type: 'array', items: { type: 'string' } },
            log: { type: 'array', items: { type: 'string' } },
            winner: { type: ['string', 'null'] },
            stack: { type: 'array', items: { type: 'object', additionalProperties: true } },
            blocks: { type: 'object', additionalProperties: { type: 'string' } },
          },
          additionalProperties: true,
        },
        TableView: {
          type: 'object',
          required: [
            'code',
            'host',
            'stage',
            'me',
            'seq',
            'players',
            'world',
            'pack',
            'pool',
            'recommended',
            'round',
            'pick',
            'bracket',
            'champion',
            'battle',
          ],
          properties: {
            code: { type: 'string' },
            host: { type: 'string' },
            stage: { $ref: '#/components/schemas/Stage' },
            format: { $ref: '#/components/schemas/Format' },
            me: { type: 'string' },
            seq: { type: 'integer' },
            players: {
              type: 'array',
              items: {
                type: 'object',
                required: ['id', 'name', 'idea', 'bot', 'ready', 'eliminated'],
                properties: {
                  id: { type: 'string' },
                  name: { type: 'string' },
                  idea: { type: 'string' },
                  bot: { type: 'boolean' },
                  ready: { type: 'boolean' },
                  eliminated: { type: 'boolean' },
                },
              },
            },
            world: { oneOf: [{ $ref: '#/components/schemas/World' }, { type: 'null' }] },
            pack: { type: 'array', items: { $ref: '#/components/schemas/Card' } },
            pool: { type: 'array', items: { $ref: '#/components/schemas/Card' } },
            recommended: { type: 'array', items: { type: 'integer' } },
            winningDeck: { type: 'array', items: { type: 'string' } },
            round: { type: 'integer' },
            pick: { type: 'integer' },
            bracket: {
              type: 'array',
              items: {
                type: 'object',
                required: ['round', 'a', 'b', 'winner'],
                properties: {
                  round: { type: 'integer' },
                  a: { type: 'string' },
                  b: { type: ['string', 'null'] },
                  winner: { type: ['string', 'null'] },
                },
              },
            },
            champion: { type: ['string', 'null'] },
            bell: { $ref: '#/components/schemas/BellView' },
            battle: { oneOf: [{ $ref: '#/components/schemas/BattleView' }, { type: 'null' }] },
            previousBell: { $ref: '#/components/schemas/BellView' },
            previousBattle: { $ref: '#/components/schemas/BattleView' },
            rehearsal: { type: 'boolean' },
            shareChampionDeck: { type: 'boolean' },
            edition: { type: 'integer' },
            responses: { type: 'boolean' },
          },
          additionalProperties: true,
        },
        CompactBellPlayOption: {
          type: 'object',
          description: 'Legal Bell duel move in a compact snapshot, with card serialized as CardRef.',
          required: ['kind', 'label', 'score', 'index'],
          properties: {
            kind: {
              type: 'string',
              enum: [
                'play',
                'cast',
                'activate',
                'attack',
                'block',
                'assign',
                'pass',
                'choice',
                'keep',
                'mulligan',
              ],
            },
            label: { type: 'string' },
            source: { type: 'string' },
            targets: { type: 'array', items: { type: 'string' } },
            score: { type: 'number' },
            index: { type: 'integer', minimum: 0 },
            payment: { type: 'object', additionalProperties: true },
            card: { $ref: '#/components/schemas/CardRef' },
          },
        },
        CompactBellView: {
          type: 'object',
          description:
            'Compact Bell duel view returned when X-WM-Cursor: 1. Cards are CardRef objects and moments may be an incremental delta after since.',
          required: [
            'winner',
            'priority',
            'active',
            'phase',
            'turn',
            'me',
            'foe',
            'hand',
            'legal',
            'moments',
            'incoming',
            'stack',
            'log',
            'prompt',
            'projection',
          ],
          properties: {
            winner: { type: ['string', 'null'] },
            priority: { type: 'string' },
            active: { type: 'string' },
            phase: { type: 'string' },
            turn: { type: 'integer' },
            me: { type: 'object', additionalProperties: true },
            foe: { type: 'object', additionalProperties: true },
            hand: { type: 'array', items: { type: 'object', additionalProperties: true } },
            legal: { type: 'array', items: { $ref: '#/components/schemas/CompactBellPlayOption' } },
            moments: { type: 'array', items: { type: 'object', additionalProperties: true } },
            since: {
              type: 'integer',
              minimum: 0,
              description: 'Last seen moment seq when moments contains only newer delta entries.',
            },
            incoming: { type: 'object', additionalProperties: { type: 'number' } },
            stack: { type: 'array', items: { type: 'object', additionalProperties: true } },
            log: { type: 'array', items: { type: 'string' } },
            prompt: { type: 'string' },
            projection: { type: 'array', items: { type: 'string' } },
            canPassQuiet: { type: 'boolean' },
            frames: { type: 'array', items: { $ref: '#/components/schemas/CompactBellView' } },
          },
        },
        CompactBattleView: {
          type: 'object',
          description:
            'Compact Classic duel view returned when X-WM-Cursor: 1. Cards are CardRef objects and events may be an incremental delta after after.',
          required: [
            'events',
            'you',
            'foe',
            'hand',
            'phase',
            'turn',
            'active',
            'priority',
            'attackers',
            'log',
            'winner',
          ],
          properties: {
            events: { type: 'array', items: { type: 'object', additionalProperties: true } },
            after: {
              type: 'integer',
              minimum: 0,
              description: 'Last seen event seq when events contains only newer delta entries.',
            },
            you: { type: 'object', additionalProperties: true },
            foe: { type: 'object', additionalProperties: true },
            hand: { type: 'array', items: { $ref: '#/components/schemas/CardRef' } },
            phase: { type: 'string', enum: ['main', 'block', 'clash', 'finished'] },
            turn: { type: 'integer' },
            active: { type: 'string' },
            priority: { type: 'string' },
            attackers: { type: 'array', items: { type: 'string' } },
            log: { type: 'array', items: { type: 'string' } },
            winner: { type: ['string', 'null'] },
            stack: { type: 'array', items: { type: 'object', additionalProperties: true } },
            blocks: { type: 'object', additionalProperties: { type: 'string' } },
          },
          additionalProperties: true,
        },
        CompactTableView: {
          type: 'object',
          description:
            'Compact delta table view returned when X-WM-Cursor matches the active table/world/seat (signaled by response header X-WM-Cursor: 1). Omits world, replaces cards with CardRef objects, sends incremental Bell/Battle event deltas, and collapses unchanged previousBell/previousBattle to true.',
          required: [
            'code',
            'host',
            'stage',
            'me',
            'seq',
            'players',
            'pack',
            'pool',
            'recommended',
            'round',
            'pick',
            'bracket',
            'champion',
            'battle',
          ],
          not: { type: 'object', properties: { world: {} }, required: ['world'] },
          properties: {
            code: { type: 'string' },
            host: { type: 'string' },
            stage: { $ref: '#/components/schemas/Stage' },
            format: { $ref: '#/components/schemas/Format' },
            me: { type: 'string' },
            seq: { type: 'integer' },
            players: {
              type: 'array',
              items: {
                type: 'object',
                required: ['id', 'name', 'idea', 'bot', 'ready', 'eliminated'],
                properties: {
                  id: { type: 'string' },
                  name: { type: 'string' },
                  idea: { type: 'string' },
                  bot: { type: 'boolean' },
                  ready: { type: 'boolean' },
                  eliminated: { type: 'boolean' },
                },
              },
            },
            pack: { type: 'array', items: { $ref: '#/components/schemas/CardRef' } },
            pool: { type: 'array', items: { $ref: '#/components/schemas/CardRef' } },
            recommended: { type: 'array', items: { type: 'integer' } },
            winningDeck: { type: 'array', items: { type: 'string' } },
            round: { type: 'integer' },
            pick: { type: 'integer' },
            bracket: {
              type: 'array',
              items: {
                type: 'object',
                required: ['round', 'a', 'b', 'winner'],
                properties: {
                  round: { type: 'integer' },
                  a: { type: 'string' },
                  b: { type: ['string', 'null'] },
                  winner: { type: ['string', 'null'] },
                },
              },
            },
            champion: { type: ['string', 'null'] },
            bell: { $ref: '#/components/schemas/CompactBellView' },
            battle: { oneOf: [{ $ref: '#/components/schemas/CompactBattleView' }, { type: 'null' }] },
            previousBell: {
              oneOf: [{ $ref: '#/components/schemas/CompactBellView' }, { type: 'boolean', const: true }],
            },
            previousBattle: {
              oneOf: [
                { $ref: '#/components/schemas/CompactBattleView' },
                { type: 'boolean', const: true },
              ],
            },
            rehearsal: { type: 'boolean' },
            shareChampionDeck: { type: 'boolean' },
            edition: { type: 'integer' },
            responses: { type: 'boolean' },
          },
          additionalProperties: true,
        },
        TableSnapshot: {
          type: 'object',
          description: 'Full player-scoped table snapshot including world and full Card objects.',
          required: ['code', 'version', 'redraft', 'view'],
          properties: {
            code: { type: 'string' },
            version: { type: 'integer', minimum: 1 },
            sourceTitle: { type: 'string' },
            redraft: { type: 'boolean' },
            studio: { type: 'boolean' },
            creditReleased: { type: 'boolean' },
            failure: { type: 'string' },
            making: { type: 'object', additionalProperties: true },
            online: { type: 'array', items: { type: 'string' } },
            view: { $ref: '#/components/schemas/TableView' },
          },
          additionalProperties: false,
        },
        CompactTableSnapshot: {
          type: 'object',
          description:
            'Compact player-scoped table delta snapshot returned with header X-WM-Cursor: 1 when the request supplies a matching X-WM-Cursor.',
          required: ['code', 'version', 'redraft', 'view'],
          properties: {
            code: { type: 'string' },
            version: { type: 'integer', minimum: 1 },
            sourceTitle: { type: 'string' },
            redraft: { type: 'boolean' },
            studio: { type: 'boolean' },
            creditReleased: { type: 'boolean' },
            failure: { type: 'string' },
            making: { type: 'object', additionalProperties: true },
            online: { type: 'array', items: { type: 'string' } },
            view: { $ref: '#/components/schemas/CompactTableView' },
          },
          additionalProperties: false,
        },
        RoomSnapshot: {
          description:
            'Either a full TableSnapshot (default) or a CompactTableSnapshot (when X-WM-Cursor matches and response header X-WM-Cursor: 1 is set).',
          anyOf: [
            { $ref: '#/components/schemas/TableSnapshot' },
            { $ref: '#/components/schemas/CompactTableSnapshot' },
          ],
        },
        TablePollUnchanged: {
          type: 'object',
          required: ['unchanged'],
          properties: {
            unchanged: { type: 'boolean', const: true },
            online: { type: 'array', items: { type: 'string' } },
          },
          additionalProperties: false,
        },
        TableLeftResponse: {
          type: 'object',
          required: ['left'],
          properties: {
            left: { type: 'boolean', const: true },
          },
          additionalProperties: false,
        },
        PasskeySummary: {
          type: 'object',
          required: ['id', 'name', 'created', 'deviceType', 'backedUp'],
          properties: {
            id: { type: 'string' },
            name: { type: ['string', 'null'] },
            created: { type: 'integer' },
            deviceType: { type: 'string' },
            backedUp: { type: 'boolean' },
          },
        },
        PasskeysResponse: {
          type: 'object',
          required: ['keys'],
          properties: {
            keys: { type: 'array', items: { $ref: '#/components/schemas/PasskeySummary' } },
          },
        },
        ApiKeySummary: {
          type: 'object',
          required: ['id', 'name', 'start', 'created', 'used', 'scopes'],
          properties: {
            id: { type: 'string' },
            name: { type: ['string', 'null'] },
            start: { type: ['string', 'null'] },
            created: { type: 'integer' },
            used: { type: ['integer', 'null'] },
            scopes: { type: 'array', items: { $ref: '#/components/schemas/ApiScope' } },
          },
        },
        ApiKeyCreated: {
          type: 'object',
          required: ['id', 'name', 'start', 'created', 'used', 'scopes', 'key'],
          properties: {
            id: { type: 'string' },
            name: { type: ['string', 'null'] },
            start: { type: ['string', 'null'] },
            created: { type: 'integer' },
            used: { type: ['integer', 'null'] },
            scopes: { type: 'array', items: { $ref: '#/components/schemas/ApiScope' } },
            key: {
              type: 'string',
              description: 'Full maelstrom_… bearer token, returned once on creation.',
            },
          },
        },
        ApiKeysListResponse: {
          type: 'object',
          required: ['keys', 'scopes'],
          properties: {
            keys: { type: 'array', items: { $ref: '#/components/schemas/ApiKeySummary' } },
            scopes: { type: 'object', additionalProperties: { type: 'string' } },
          },
        },
        SupportTicket: {
          type: 'object',
          required: ['id', 'topic', 'message', 'created', 'reply'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            topic: { type: 'string', enum: ['help', 'bug', 'feedback'] },
            message: { type: 'string' },
            created: { type: 'integer' },
            reply: { type: ['string', 'null'] },
          },
        },
        FundingResponse: {
          type: 'object',
          required: ['available', 'ready', 'pending'],
          properties: {
            available: { type: 'boolean' },
            operator: { type: 'boolean' },
            ready: { type: 'boolean' },
            pending: { type: 'boolean' },
            checkout: { type: 'string', format: 'uri' },
          },
        },
        BetterAuthSessionView: {
          type: 'object',
          properties: {
            user: {
              type: 'object',
              required: ['id'],
              properties: { id: { type: 'string' } },
            },
            session: {
              type: 'object',
              required: ['expiresAt'],
              properties: { expiresAt: { type: 'string', format: 'date-time' } },
            },
          },
        },
        V1Card: {
          type: 'object',
          required: [
            'id',
            'name',
            'color',
            'school',
            'cost',
            'mana_code',
            'mana_requirement',
            'mana_value',
            'mana_symbols',
            'rarity',
            'type',
            'subtype',
            'kind',
            'power',
            'toughness',
            'keyword',
            'rules_text',
            'flavor',
            'mechanic',
          ],
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            color: { type: 'string' },
            school: { $ref: '#/components/schemas/School' },
            cost: { type: 'string' },
            mana_code: { type: 'string' },
            mana_requirement: { type: 'string' },
            mana_value: { type: 'integer' },
            mana_symbols: { oneOf: [{ type: 'array', items: { type: 'string' } }, { type: 'null' }] },
            rarity: { type: 'string', enum: ['common', 'uncommon', 'rare', 'mythic'] },
            type: { type: 'string' },
            subtype: { type: ['string', 'null'] },
            kind: { type: 'string', enum: ['creature', 'spell'] },
            power: { type: ['integer', 'null'] },
            toughness: { type: ['integer', 'null'] },
            keyword: { type: ['string', 'null'] },
            rules_text: { type: 'string' },
            flavor: { type: ['string', 'null'] },
            mechanic: { type: ['string', 'null'] },
          },
        },
        V1CardOrId: {
          oneOf: [
            { $ref: '#/components/schemas/V1Card' },
            {
              type: 'object',
              required: ['id'],
              properties: { id: { type: 'string' } },
              additionalProperties: false,
            },
          ],
        },
        V1Token: {
          type: 'object',
          required: ['slot', 'name', 'kind', 'stats', 'rules'],
          properties: {
            slot: { type: 'integer' },
            name: { type: 'string' },
            kind: { type: 'string', enum: ['creature', 'artifact'] },
            stats: { type: ['string', 'null'] },
            rules: { type: 'string' },
          },
        },
        V1Mechanic: {
          type: 'object',
          required: ['name', 'when', 'condition', 'printed_rule', 'story'],
          properties: {
            name: { type: 'string' },
            when: { type: 'string' },
            condition: { type: 'string' },
            printed_rule: { type: 'string' },
            story: { type: 'string' },
          },
        },
        V1Discovery: {
          type: 'object',
          required: ['name', 'about', 'docs', 'authentication', 'scopes', 'endpoints'],
          properties: {
            name: { type: 'string' },
            about: { type: 'string' },
            docs: { type: 'string', format: 'uri' },
            authentication: { type: 'string' },
            scopes: { type: 'object', additionalProperties: { type: 'string' } },
            endpoints: { type: 'object', additionalProperties: { type: 'string' } },
          },
        },
        V1Me: {
          type: 'object',
          required: ['id', 'name', 'email', 'member_since', 'counts'],
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            email: { type: ['string', 'null'] },
            member_since: { type: 'string', format: 'date-time' },
            counts: {
              type: 'object',
              required: [
                'saved_worlds',
                'tables_total',
                'tables_completed',
                'tables_in_progress',
                'draft_tables',
                'sealed_tables',
                'match_wins',
                'match_losses',
                'tournaments_won',
              ],
              properties: {
                saved_worlds: { type: 'integer' },
                tables_total: { type: 'integer' },
                tables_completed: { type: 'integer' },
                tables_in_progress: { type: 'integer' },
                draft_tables: { type: 'integer' },
                sealed_tables: { type: 'integer' },
                match_wins: { type: 'integer' },
                match_losses: { type: 'integer' },
                tournaments_won: { type: 'integer' },
              },
            },
          },
        },
        V1WorldsList: {
          type: 'object',
          required: ['worlds', 'total', 'next_cursor'],
          properties: {
            worlds: {
              type: 'array',
              items: {
                type: 'object',
                required: [
                  'id',
                  'title',
                  'description',
                  'rule_name',
                  'rule_text',
                  'edition_rules',
                  'card_count',
                  'saved_at',
                  'url',
                ],
                properties: {
                  id: { type: 'string' },
                  title: { type: 'string' },
                  description: { type: 'string' },
                  rule_name: { type: 'string' },
                  rule_text: { type: 'string' },
                  edition_rules: { type: 'string', enum: ['bell', 'classic'] },
                  card_count: { type: 'integer' },
                  saved_at: { type: 'string', format: 'date-time' },
                  url: { type: 'string', format: 'uri' },
                },
              },
            },
            total: { type: 'integer' },
            next_cursor: { type: ['string', 'null'] },
          },
        },
        V1WorldDetail: {
          type: 'object',
          required: [
            'id',
            'title',
            'description',
            'edition_rules',
            'rule_name',
            'rule_text',
            'mana_rule',
            'ideas',
            'draft_plans',
            'mechanics',
            'tokens',
            'card_count',
            'cards',
            'extras',
          ],
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            description: { type: 'string' },
            edition_rules: { type: 'string', enum: ['bell', 'classic'] },
            rule_name: { type: 'string' },
            rule_text: { type: 'string' },
            mana_rule: { type: 'string' },
            ideas: { type: 'array', items: { type: 'string' } },
            draft_plans: { oneOf: [{ type: 'array', items: { type: 'string' } }, { type: 'null' }] },
            mechanics: {
              oneOf: [
                { type: 'array', items: { $ref: '#/components/schemas/V1Mechanic' } },
                { type: 'null' },
              ],
            },
            tokens: { type: 'array', items: { $ref: '#/components/schemas/V1Token' } },
            card_count: { type: 'integer' },
            cards: { type: 'array', items: { $ref: '#/components/schemas/V1Card' } },
            extras: { type: 'array', items: { $ref: '#/components/schemas/V1Card' } },
          },
        },
        V1DraftsList: {
          type: 'object',
          required: ['drafts', 'total', 'next_cursor'],
          properties: {
            drafts: {
              type: 'array',
              items: {
                type: 'object',
                required: [
                  'code',
                  'world_id',
                  'world_title',
                  'format',
                  'stage',
                  'players',
                  'pool_size',
                  'deck_locked',
                  'deck_size',
                  'updated_at',
                  'url',
                ],
                properties: {
                  code: { type: 'string' },
                  world_id: { type: ['string', 'null'] },
                  world_title: { type: 'string' },
                  format: { $ref: '#/components/schemas/Format' },
                  stage: { $ref: '#/components/schemas/Stage' },
                  players: { type: 'integer' },
                  pool_size: { type: 'integer' },
                  deck_locked: { type: 'boolean' },
                  deck_size: { type: ['integer', 'null'] },
                  updated_at: { type: 'string', format: 'date-time' },
                  url: { type: 'string', format: 'uri' },
                },
              },
            },
            total: { type: 'integer' },
            next_cursor: { type: ['string', 'null'] },
          },
        },
        V1DraftDetail: {
          type: 'object',
          required: [
            'code',
            'world_id',
            'world_title',
            'world_url',
            'format',
            'stage',
            'updated_at',
            'seat',
            'players',
            'draft_progress',
            'mana_rule',
            'mechanics',
            'tokens',
            'current_pack',
            'pool_size',
            'pool',
            'deck_locked',
            'deck',
            'lands',
            'bench',
          ],
          properties: {
            code: { type: 'string' },
            world_id: { type: ['string', 'null'] },
            world_title: { type: 'string' },
            world_url: { type: ['string', 'null'] },
            format: { $ref: '#/components/schemas/Format' },
            stage: { $ref: '#/components/schemas/Stage' },
            updated_at: { type: 'string', format: 'date-time' },
            seat: {
              type: 'object',
              required: ['name', 'handed_off', 'eliminated'],
              properties: {
                name: { type: 'string' },
                handed_off: { type: 'boolean' },
                eliminated: { type: 'boolean' },
              },
            },
            players: {
              type: 'array',
              items: {
                type: 'object',
                required: ['name', 'bot', 'eliminated', 'is_you'],
                properties: {
                  name: { type: 'string' },
                  bot: { type: 'boolean' },
                  eliminated: { type: 'boolean' },
                  is_you: { type: 'boolean' },
                },
              },
            },
            draft_progress: {
              oneOf: [
                {
                  type: 'object',
                  required: ['pack_number', 'pick_number', 'picked_this_turn'],
                  properties: {
                    pack_number: { type: 'integer' },
                    pick_number: { type: 'integer' },
                    picked_this_turn: { type: 'boolean' },
                  },
                },
                { type: 'null' },
              ],
            },
            mana_rule: { type: 'string' },
            mechanics: {
              oneOf: [
                { type: 'array', items: { $ref: '#/components/schemas/V1Mechanic' } },
                { type: 'null' },
              ],
            },
            tokens: { type: 'array', items: { $ref: '#/components/schemas/V1Token' } },
            current_pack: {
              oneOf: [
                { type: 'array', items: { $ref: '#/components/schemas/V1CardOrId' } },
                { type: 'null' },
              ],
            },
            pool_size: { type: 'integer' },
            pool: { type: 'array', items: { $ref: '#/components/schemas/V1CardOrId' } },
            deck_locked: { type: 'boolean' },
            deck: {
              oneOf: [
                { type: 'array', items: { $ref: '#/components/schemas/V1CardOrId' } },
                { type: 'null' },
              ],
            },
            lands: {
              oneOf: [{ type: 'object', additionalProperties: { type: 'integer' } }, { type: 'null' }],
            },
            bench: {
              oneOf: [
                { type: 'array', items: { $ref: '#/components/schemas/V1CardOrId' } },
                { type: 'null' },
              ],
            },
          },
        },
        V1MatchesList: {
          type: 'object',
          required: ['matches', 'total', 'next_cursor'],
          properties: {
            matches: {
              type: 'array',
              items: {
                type: 'object',
                required: [
                  'code',
                  'world_id',
                  'world_title',
                  'format',
                  'stage',
                  'players',
                  'updated_at',
                  'wins',
                  'losses',
                  'eliminated',
                  'champion',
                  'won_tournament',
                  'opponents',
                  'url',
                ],
                properties: {
                  code: { type: 'string' },
                  world_id: { type: ['string', 'null'] },
                  world_title: { type: 'string' },
                  format: { $ref: '#/components/schemas/Format' },
                  stage: { type: 'string', enum: ['battle', 'complete'] },
                  players: { type: 'integer' },
                  updated_at: { type: 'string', format: 'date-time' },
                  wins: { type: 'integer' },
                  losses: { type: 'integer' },
                  eliminated: { type: 'boolean' },
                  champion: { type: ['string', 'null'] },
                  won_tournament: { type: 'boolean' },
                  opponents: { type: 'array', items: { type: 'string' } },
                  url: { type: 'string', format: 'uri' },
                },
              },
            },
            total: { type: 'integer' },
            next_cursor: { type: ['string', 'null'] },
          },
        },
        V1MatchDetail: {
          type: 'object',
          required: [
            'code',
            'world_id',
            'world_title',
            'world_url',
            'draft_url',
            'format',
            'stage',
            'updated_at',
            'wins',
            'losses',
            'eliminated',
            'champion',
            'won_tournament',
            'opponents',
            'bracket',
            'duels',
            'champion_deck',
          ],
          properties: {
            code: { type: 'string' },
            world_id: { type: ['string', 'null'] },
            world_title: { type: 'string' },
            world_url: { type: ['string', 'null'] },
            draft_url: { type: 'string', format: 'uri' },
            format: { $ref: '#/components/schemas/Format' },
            stage: { $ref: '#/components/schemas/Stage' },
            updated_at: { type: 'string', format: 'date-time' },
            wins: { type: 'integer' },
            losses: { type: 'integer' },
            eliminated: { type: 'boolean' },
            champion: { type: ['string', 'null'] },
            won_tournament: { type: 'boolean' },
            opponents: { type: 'array', items: { type: 'string' } },
            bracket: {
              type: 'array',
              items: {
                type: 'object',
                required: ['round', 'player_a', 'player_b', 'bye', 'winner', 'involves_you'],
                properties: {
                  round: { type: 'integer' },
                  player_a: { type: 'string' },
                  player_b: { type: ['string', 'null'] },
                  bye: { type: 'boolean' },
                  winner: { type: ['string', 'null'] },
                  involves_you: { type: 'boolean' },
                },
              },
            },
            duels: {
              type: 'array',
              items: {
                type: 'object',
                required: [
                  'engine',
                  'turn',
                  'opponent',
                  'your_life',
                  'opponent_life',
                  'winner',
                  'you_won',
                ],
                properties: {
                  engine: { type: 'string', enum: ['bell', 'classic'] },
                  turn: { type: 'integer' },
                  opponent: { type: 'string' },
                  your_life: { type: 'integer' },
                  opponent_life: { type: 'integer' },
                  winner: { type: ['string', 'null'] },
                  you_won: { type: ['boolean', 'null'] },
                },
              },
            },
            champion_deck: {
              oneOf: [
                { type: 'array', items: { $ref: '#/components/schemas/V1CardOrId' } },
                { type: 'null' },
              ],
            },
          },
        },
        AdminLedgerIndex: {
          type: 'object',
          required: [
            'sales',
            'spend',
            'items',
            'more',
            'sessionMs',
            'unlinked',
            'unlinkedNano',
            'access',
          ],
          properties: {
            sales: { type: 'object', additionalProperties: true },
            spend: { type: 'object', additionalProperties: true },
            items: { type: 'array', items: { type: 'object', additionalProperties: true } },
            more: { type: 'boolean' },
            balances: { type: 'object', additionalProperties: true },
            access: { type: 'string', enum: ['key', 'account'] },
            sessionMs: { type: 'integer' },
            unlinked: { type: 'integer' },
            unlinkedNano: { type: 'integer' },
          },
        },
        AdminSetEntry: {
          type: 'object',
          required: ['world', 'steps', 'sheets'],
          properties: {
            world: { oneOf: [{ $ref: '#/components/schemas/World' }, { type: 'null' }] },
            steps: { type: 'array', items: { type: 'object', additionalProperties: true } },
            sheets: { type: 'array', items: { type: 'object', additionalProperties: true } },
          },
        },
        AdminSignalsOverview: {
          type: 'object',
          additionalProperties: true,
        },
        AdminNightReport: {
          type: 'object',
          required: ['tables', 'replies'],
          properties: {
            tables: { type: 'array', items: { type: 'object', additionalProperties: true } },
            replies: { type: 'array', items: { type: 'object', additionalProperties: true } },
          },
        },
      },
    },
    paths: {
      '/api/health': {
        get: {
          operationId: 'getHealth',
          summary: 'Service health and discovery metadata',
          description:
            'Checks D1 database connectivity and returns release metadata, sign-in capabilities, and agent discovery links.',
          tags: ['Discovery'],
          security: NO_AUTH,
          responses: {
            '200': {
              description: 'Service is healthy.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/HealthResponse' }),
            },
            '500': errResp('Worker or database unavailable.'),
            '405': errResp('Method not allowed.'),
          },
        },
      },
      '/openapi.json': {
        get: {
          operationId: 'getOpenApiSpec',
          summary: 'OpenAPI 3.1.0 specification',
          description: 'Returns this OpenAPI 3.1.0 specification in JSON format.',
          tags: ['Discovery'],
          security: NO_AUTH,
          responses: {
            '200': {
              description: 'OpenAPI 3.1.0 document.',
              headers: publicCacheHeaders,
              content: jsonContent({ type: 'object', additionalProperties: true }),
            },
            '405': errResp('Method not allowed.'),
          },
        },
      },
      '/llms.txt': {
        get: {
          operationId: 'getLlmsTxt',
          summary: 'Plain-text agent guide',
          description:
            'Returns a concise plain-text HTTP workflow guide so AI agents can inspect sets, draft, build decks, and play duels without scraping HTML.',
          tags: ['Discovery'],
          security: NO_AUTH,
          responses: {
            '200': {
              description: 'Plain-text agent guide.',
              headers: publicCacheHeaders,
              content: {
                'text/plain': {
                  schema: { type: 'string' },
                },
              },
            },
            '405': errResp('Method not allowed.'),
          },
        },
      },
      '/api/visit': {
        post: {
          operationId: 'recordVisit',
          summary: 'Record anonymous public page event',
          description:
            'Records an allowlisted anonymous pageview or browser error signal with no user-identifying data.',
          tags: ['Discovery'],
          security: NO_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['event'],
              properties: {
                event: {
                  type: 'string',
                  enum: [
                    'home_opened',
                    'sets_opened',
                    'guide_opened',
                    'settings_opened',
                    'browser_error',
                  ],
                },
                visit: { type: 'string', format: 'uuid' },
              },
            }),
          },
          responses: {
            '200': {
              description: 'Event accepted.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/OkResponse' }),
            },
            '400': errResp('Invalid event name or payload.'),
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/worlds': {
        get: {
          operationId: 'listCatalogWorlds',
          summary: 'List curated free playable sets',
          description:
            'Returns the public shelf of playable free sets with IDs, slugs, hooks, card counts, engine rules, and API URLs.',
          tags: ['Worlds'],
          security: NO_AUTH,
          responses: {
            '200': {
              description: 'Curated free sets catalog.',
              headers: publicCacheHeaders,
              content: jsonContent({ $ref: '#/components/schemas/CatalogResponse' }),
            },
            '405': errResp('Method not allowed.'),
          },
        },
      },
      '/api/worlds/{id}': {
        get: {
          operationId: 'getWorld',
          summary: 'Inspect a world and all of its cards',
          description:
            'Returns the full world definition, lore, world rule, mechanics, tokens, and every card. Public for curated catalog sets; requires a session cookie for private archived worlds.',
          tags: ['Worlds'],
          security: OPTIONAL_SESSION_AUTH,
          parameters: [
            pathParam(
              'id',
              'Catalog world ID (e.g. f1c49a7e-4b3b-4c49-9a13-0049c0a5a101, bell, moonfall) or saved world ID.',
            ),
          ],
          responses: {
            '200': {
              description: 'Complete world and card list.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/WorldResponse' }),
            },
            '401': errResp('Sign in to access private archived worlds.'),
            '404': errResp('World not found or not in your archive.'),
          },
        },
      },
      '/api/paintings/{id}': {
        get: {
          operationId: 'getPainting',
          summary: 'Fetch card painting artwork',
          description: 'Returns a WebP or PNG card painting asset by UUID.',
          tags: ['Worlds'],
          security: NO_AUTH,
          parameters: [
            pathParam('id', 'Painting UUID.', {
              type: 'string',
              pattern: '^[0-9a-f-]{36}$',
            }),
          ],
          responses: {
            '200': {
              description: 'Card artwork binary image.',
              content: {
                'image/webp': { schema: { type: 'string', format: 'binary' } },
                'image/png': { schema: { type: 'string', format: 'binary' } },
              },
            },
            '404': errResp('Painting not found.'),
          },
        },
      },
      '/api/ratings/{id}': {
        get: {
          operationId: 'getWorldRating',
          summary: 'Get star rating summary for a curated set',
          description:
            'Returns vote count, average rating, the current player rating (if signed in), and whether the current player is eligible to rate.',
          tags: ['Worlds'],
          security: OPTIONAL_SESSION_AUTH,
          parameters: [pathParam('id', 'Curated catalog world ID.')],
          responses: {
            '200': {
              description: 'Rating summary.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/RatingSummary' }),
            },
            '404': errResp('Set not found.'),
          },
        },
        post: {
          operationId: 'submitWorldRating',
          summary: 'Submit or update a 1-5 star set rating',
          description:
            'Records a 1-5 star rating for a curated set after finishing a real non-rehearsal game on a signed-in account.',
          tags: ['Worlds'],
          security: SEAT_AUTH,
          parameters: [pathParam('id', 'Curated catalog world ID.')],
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['stars'],
              properties: {
                stars: { type: 'integer', minimum: 1, maximum: 5 },
              },
            }),
          },
          responses: {
            '200': {
              description: 'Updated rating summary.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/RatingSummary' }),
            },
            '400': errResp('Stars must be an integer 1 to 5.'),
            '401': errResp('Sign in with matching X-WM-Seat header.'),
            '403': errResp('Finish a game on your account before rating this set.'),
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/tables/{code}': {
        get: {
          operationId: 'peekTable',
          summary: 'Check whether an invite code exists',
          description:
            'Returns whether a 6-character table invite code refers to an existing room without revealing room state.',
          tags: ['Tables'],
          security: NO_AUTH,
          parameters: [pathParam('code', 'Six-character invite code.', roomCodeSchema)],
          responses: {
            '200': {
              description: 'Existence check result.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/TablePeekResponse' }),
            },
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/rooms': {
        post: {
          operationId: 'createRoom',
          summary: 'Create a Draft or Sealed table',
          description:
            'Opens a new solo or multiplayer Draft/Sealed table using a curated free set, archived world, local remix, or custom studio commission.',
          tags: ['Tables'],
          security: SESSION_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({ $ref: '#/components/schemas/CreateRoomRequest' }),
          },
          responses: {
            '200': {
              description: 'Initial table snapshot for the host seat.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/TableSnapshot' }),
            },
            '400': errResp('Invalid request options or idea.'),
            '401': errResp('Sign in or create a guest session first.'),
            '402': errResp('Choose an edition or commission a custom set.'),
            '403': errResp('Sign in to host a custom set.'),
            '404': errResp('Selected source world not found.'),
            '409': errResp('Concurrent commission or capacity conflict.'),
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/rooms/{code}/join': {
        post: {
          operationId: 'joinRoom',
          summary: 'Join an existing table lobby',
          description:
            'Seats the authenticated player or guest in an open lobby (or re-reads their seat if already joined).',
          tags: ['Tables'],
          security: SESSION_AUTH,
          parameters: [pathParam('code', 'Six-character table invite code.', roomCodeSchema)],
          requestBody: {
            required: true,
            content: jsonContent({ $ref: '#/components/schemas/JoinRoomRequest' }),
          },
          responses: {
            '200': {
              description: 'Table snapshot for the joined seat.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/TableSnapshot' }),
            },
            '400': errResp('Invalid nickname or table already full/started.'),
            '401': errResp('Sign in or create a guest session first.'),
            '404': errResp('Table not found.'),
            '409': errResp('Table changed or commission already started.'),
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/rooms/{code}': {
        get: {
          operationId: 'getRoom',
          summary: 'Read or poll current seat table state',
          description:
            'Returns the player-scoped view of a table (pack, pool, deck, bracket, and active Bell or Classic duel). Pass ?since={version} for lightweight polling and optional X-WM-Cursor for compact delta responses.',
          tags: ['Tables'],
          security: SESSION_AUTH,
          parameters: [
            pathParam('code', 'Six-character table invite code.', roomCodeSchema),
            queryParam('since', 'Last seen room version; returns { unchanged: true } when unchanged.', {
              type: 'integer',
              minimum: 0,
            }),
            {
              name: 'X-WM-Cursor',
              in: 'header',
              required: false,
              description: 'Optional snapshot cursor enabling compact card-reference deltas.',
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': {
              description: 'Current table snapshot or unchanged poll indicator.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
                'X-WM-Cursor': { $ref: '#/components/headers/CursorAck' },
              },
              content: jsonContent({
                oneOf: [
                  { $ref: '#/components/schemas/RoomSnapshot' },
                  { $ref: '#/components/schemas/TablePollUnchanged' },
                ],
              }),
            },
            '401': errResp('Sign in or seat mismatch.'),
            '404': errResp('Table not found or you are not seated at it.'),
          },
        },
        post: {
          operationId: 'actInRoom',
          summary: 'Submit a lobby, draft, build, or duel move',
          description:
            'Applies a validated game action (idea, bot, start, pick, deck, bell, cast, attack, block, pass, concede, leave, etc.) using optimistic concurrency (version + seq), or advances an active custom set forge step ({ forge: true }).',
          tags: ['Tables'],
          security: SESSION_AUTH,
          parameters: [
            pathParam('code', 'Six-character table invite code.', roomCodeSchema),
            {
              name: 'X-WM-Cursor',
              in: 'header',
              required: false,
              description: 'Optional snapshot cursor enabling compact card-reference deltas.',
              schema: { type: 'string' },
            },
          ],
          requestBody: {
            required: true,
            content: jsonContent({ $ref: '#/components/schemas/RoomActionRequest' }),
          },
          responses: {
            '200': {
              description: 'Updated table snapshot, leave confirmation, or forge step status.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
                'X-WM-Cursor': { $ref: '#/components/headers/CursorAck' },
              },
              content: jsonContent({
                oneOf: [
                  { $ref: '#/components/schemas/RoomSnapshot' },
                  { $ref: '#/components/schemas/TableLeftResponse' },
                  { $ref: '#/components/schemas/OkResponse' },
                ],
              }),
            },
            '400': errResp('Illegal move or invalid action payload.'),
            '401': errResp('Sign in or seat mismatch.'),
            '404': errResp('Table not found or you are not seated at it.'),
            '409': errResp('Stale version — re-read GET /api/rooms/{code} and retry.'),
          },
        },
      },
      '/api/rooms/{code}/feedback': {
        post: {
          operationId: 'submitDuelFeedback',
          summary: 'Submit post-duel experience feedback',
          description:
            'Records optional smooth/slow/confusing feedback after finishing a real duel round.',
          tags: ['Tables'],
          security: SESSION_AUTH,
          parameters: [pathParam('code', 'Six-character table invite code.', roomCodeSchema)],
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['round', 'experience'],
              properties: {
                round: { type: 'integer', minimum: 1 },
                experience: { type: 'string', enum: ['smooth', 'slow', 'confusing'] },
                note: { type: 'string', maxLength: 500 },
              },
            }),
          },
          responses: {
            '200': {
              description: 'Feedback saved.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/OkResponse' }),
            },
            '400': errResp('Invalid round, experience rating, or note.'),
            '401': errResp('Sign in required.'),
            '403': errResp('Feedback is available only after finishing a real duel.'),
            '404': errResp('Table not found.'),
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/me': {
        get: {
          operationId: 'getMe',
          summary: 'Get current player session, rooms, and saved archive',
          description:
            'Returns the active player (or null if anonymous), sign-in capability flags, seated rooms, and saved worlds.',
          tags: ['Account'],
          security: OPTIONAL_SESSION_AUTH,
          responses: {
            '200': {
              description: 'Current player home state.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/HomeResponse' }),
            },
            '405': errResp('Method not allowed.'),
          },
        },
      },
      '/api/guest': {
        post: {
          operationId: 'startGuestSession',
          summary: 'Start or reuse a zero-friction guest session',
          description:
            'Creates an anonymous guest player account and sets an HttpOnly session cookie (or returns the active session if already signed in).',
          tags: ['Account'],
          security: NO_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({ type: 'object', additionalProperties: false }),
          },
          responses: {
            '200': {
              description: 'Active guest (or existing signed-in) home payload.',
              headers: noStoreWithCookieHeaders,
              content: jsonContent({ $ref: '#/components/schemas/HomeResponse' }),
            },
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/login': {
        post: {
          operationId: 'legacyPasswordLogin',
          summary: 'Legacy username and password sign-in',
          description:
            'Authenticates an existing legacy password account, claims any active guest seats/worlds, and upgrades to a Better Auth session when configured.',
          tags: ['Account'],
          security: NO_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['name', 'password'],
              properties: {
                name: { type: 'string' },
                password: { type: 'string' },
              },
            }),
          },
          responses: {
            '200': {
              description: 'Signed-in home payload.',
              headers: noStoreWithCookieHeaders,
              content: jsonContent({ $ref: '#/components/schemas/HomeResponse' }),
            },
            '400': errResp('Invalid credentials format.'),
            '401': errResp('Incorrect name or password.'),
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/signup': {
        post: {
          operationId: 'retiredPasswordSignup',
          summary: 'Retired password signup endpoint (410 Gone)',
          description:
            'Password signup has been replaced by passwordless email links (/api/auth/sign-in/magic-link) and passkeys.',
          tags: ['Account'],
          security: NO_AUTH,
          deprecated: true,
          requestBody: {
            required: true,
            content: jsonContent({ type: 'object', additionalProperties: true }),
          },
          responses: {
            '410': errResp('Password signup has been replaced by one-tap email links and passkeys.'),
          },
        },
      },
      '/api/recover': {
        post: {
          operationId: 'recoverLegacyAccount',
          summary: 'Recover a legacy account using a one-time recovery code',
          description:
            'Consumes a saved 30-character legacy recovery code, revokes old credentials/sessions, and signs the player into a fresh session.',
          tags: ['Account'],
          security: NO_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['name', 'code'],
              properties: {
                name: { type: 'string' },
                code: { type: 'string' },
                password: {
                  type: 'string',
                  description: 'Optional replacement password for legacy compatibility.',
                },
              },
            }),
          },
          responses: {
            '200': {
              description: 'Recovered account home payload.',
              headers: noStoreWithCookieHeaders,
              content: jsonContent({ $ref: '#/components/schemas/HomeResponse' }),
            },
            '400': errResp('Invalid name or password format.'),
            '401': errResp('Name and recovery code do not match.'),
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/logout': {
        post: {
          operationId: 'logout',
          summary: 'Sign out and clear session cookies',
          description:
            'Revokes the active legacy and Better Auth sessions and clears all session cookies.',
          tags: ['Account'],
          security: OPTIONAL_SESSION_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({ type: 'object', additionalProperties: false }),
          },
          responses: {
            '200': {
              description: 'Signed-out anonymous home payload.',
              headers: noStoreWithCookieHeaders,
              content: jsonContent({ $ref: '#/components/schemas/HomeResponse' }),
            },
            '403': errResp('Cross-origin request rejected.'),
            '415': errResp('Expected application/json content type.'),
          },
        },
      },
      '/api/recovery-code': {
        post: {
          operationId: 'issueRecoveryCode',
          summary: 'Generate a one-time recovery code for legacy password accounts',
          description:
            'Verifies the legacy account password and returns a fresh 30-character grouped recovery code. Returns 410 for passwordless accounts.',
          tags: ['Account'],
          security: SESSION_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['password'],
              properties: {
                password: { type: 'string' },
              },
            }),
          },
          responses: {
            '200': {
              description: 'Newly generated grouped recovery code.',
              headers: noStoreHeaders,
              content: jsonContent({
                type: 'object',
                required: ['code'],
                properties: { code: { type: 'string' } },
              }),
            },
            '401': errResp('Invalid password or session.'),
            '410': errResp('Passwordless accounts use email links and passkeys instead.'),
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/account/name': {
        post: {
          operationId: 'updateDisplayName',
          summary: 'Update player display name',
          description:
            'Updates the signed-in player display name (3-24 characters, letters, numbers, spaces, underscores, hyphens).',
          tags: ['Account'],
          security: SEAT_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['name'],
              properties: {
                name: { type: 'string', minLength: 3, maxLength: 24 },
              },
            }),
          },
          responses: {
            '200': {
              description: 'Updated player home payload.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/HomeResponse' }),
            },
            '400': errResp('Invalid display name.'),
            '401': errResp('Sign in with matching X-WM-Seat header.'),
            '403': errResp('Guest accounts must sign in first.'),
            '409': errResp('Display name already taken.'),
          },
        },
      },
      '/api/account/email': {
        post: {
          operationId: 'startLinkEmail',
          summary: 'Send verification link to attach an email address',
          description:
            'Sends a single-use 10-minute confirmation link to attach a real email address to an existing saved account.',
          tags: ['Account'],
          security: SEAT_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['email'],
              properties: {
                email: { type: 'string', format: 'email' },
              },
            }),
          },
          responses: {
            '200': {
              description: 'Verification email sent.',
              headers: noStoreHeaders,
              content: jsonContent({
                type: 'object',
                required: ['ok', 'email'],
                properties: {
                  ok: { type: 'boolean', const: true },
                  email: { type: 'string', format: 'email' },
                },
              }),
            },
            '400': errResp('Invalid email address.'),
            '401': errResp('Sign in with matching X-WM-Seat header.'),
            '403': errResp('Guest accounts must sign in first.'),
            '409': errResp('Email already linked to another account.'),
            '429': errResp('Rate limited.'),
            '503': errResp('Email sign-in is not configured on this server.'),
          },
        },
      },
      '/api/account/email/verify': {
        get: {
          operationId: 'verifyLinkEmail',
          summary: 'Verify and attach an email link token',
          description:
            'Atomically consumes a single-use link-email token, attaches the email to the account, issues a session cookie, and redirects to /settings.',
          tags: ['Account'],
          security: NO_AUTH,
          parameters: [
            queryParam(
              'token',
              '64-character hex verification token from the confirmation email.',
              {
                type: 'string',
                pattern: '^[a-f0-9]{64}$',
              },
              true,
            ),
          ],
          responses: {
            '302': {
              description: 'Redirects to /settings?email-linked=1 or /settings?sign-in-error=…',
              headers: {
                Location: { $ref: '#/components/headers/Location' },
                'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
                'Set-Cookie': { $ref: '#/components/headers/SetCookie' },
              },
            },
            '405': errResp('Method not allowed.'),
          },
        },
      },
      '/api/passkeys': {
        get: {
          operationId: 'listPasskeys',
          summary: 'List registered passkeys for the signed-in account',
          description:
            'Lists metadata for all WebAuthn passkeys registered on the signed-in player account.',
          tags: ['Account'],
          security: SEAT_AUTH,
          responses: {
            '200': {
              description: 'Registered passkeys list.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/PasskeysResponse' }),
            },
            '401': errResp('Sign in with matching X-WM-Seat header.'),
            '403': errResp('Guest accounts cannot manage passkeys.'),
          },
        },
      },
      '/api/passkeys/remove': {
        post: {
          operationId: 'removePasskeyByBody',
          summary: 'Remove a registered passkey by request body ID',
          description:
            'Revokes one passkey owned by the signed-in player unless it is their sole remaining sign-in method.',
          tags: ['Account'],
          security: SEAT_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['id'],
              properties: { id: { type: 'string' } },
            }),
          },
          responses: {
            '200': {
              description: 'Remaining registered passkeys.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/PasskeysResponse' }),
            },
            '400': errResp('Missing passkey ID.'),
            '401': errResp('Sign in with matching X-WM-Seat header.'),
            '403': errResp('Guest accounts cannot manage passkeys.'),
            '404': errResp('Passkey not found.'),
            '409': errResp('Cannot remove your only remaining sign-in method.'),
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/passkeys/{id}': {
        delete: {
          operationId: 'deletePasskey',
          summary: 'Remove a registered passkey by ID',
          description:
            'Revokes one passkey by ID or credentialID unless it is the player’s sole remaining sign-in method.',
          tags: ['Account'],
          security: SEAT_AUTH,
          parameters: [pathParam('id', 'Passkey ID or credentialID.')],
          responses: {
            '200': {
              description: 'Remaining registered passkeys.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/PasskeysResponse' }),
            },
            '401': errResp('Sign in with matching X-WM-Seat header.'),
            '403': errResp('Guest accounts cannot manage passkeys.'),
            '404': errResp('Passkey not found.'),
            '409': errResp('Cannot remove your only remaining sign-in method.'),
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/support': {
        get: {
          operationId: 'listSupportTickets',
          summary: 'List player support requests',
          description: 'Returns up to 50 recent support messages submitted by the signed-in player.',
          tags: ['Account'],
          security: SEAT_AUTH,
          responses: {
            '200': {
              description: 'Player support tickets.',
              headers: noStoreHeaders,
              content: jsonContent({
                type: 'array',
                items: { $ref: '#/components/schemas/SupportTicket' },
              }),
            },
            '401': errResp('Sign in with matching X-WM-Seat header.'),
            '403': errResp('Save your account before contacting the studio.'),
          },
        },
        post: {
          operationId: 'createSupportTicket',
          summary: 'Submit a studio support request',
          description: 'Idempotently creates a support request keyed by a client-generated UUID.',
          tags: ['Account'],
          security: SEAT_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['id', 'topic', 'message'],
              properties: {
                id: { type: 'string', format: 'uuid' },
                topic: { type: 'string', enum: ['help', 'bug', 'feedback'] },
                message: { type: 'string', minLength: 1, maxLength: 2000 },
              },
            }),
          },
          responses: {
            '200': {
              description: 'Created or matched support ticket.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/SupportTicket' }),
            },
            '400': errResp('Invalid topic, UUID, or message.'),
            '401': errResp('Sign in with matching X-WM-Seat header.'),
            '403': errResp('Save your account before contacting the studio.'),
            '409': errResp('Request UUID already used with different content.'),
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/funding': {
        get: {
          operationId: 'getFundingStatus',
          summary: 'Check custom set credit and checkout availability',
          description:
            'Checks whether the signed-in player has an unspent custom-set credit, an open checkout session, or available studio capacity.',
          tags: ['Funding'],
          security: SESSION_AUTH,
          responses: {
            '200': {
              description: 'Funding and capacity status.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/FundingResponse' }),
            },
            '401': errResp('Sign in required.'),
            '403': errResp('Guest accounts must sign in to create a custom set.'),
            '409': errResp('A custom set commission is already in progress.'),
            '429': errResp('Rate limited.'),
          },
        },
        post: {
          operationId: 'startFundingCheckout',
          summary: 'Start or resume custom set checkout',
          description:
            'Reserves studio capacity and creates or resumes a Stripe Checkout URL for commissioning a custom set.',
          tags: ['Funding'],
          security: SEAT_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['action', 'idea'],
              properties: {
                action: { type: 'string', const: 'checkout' },
                idea: { type: 'string' },
                table: roomCodeSchema,
              },
            }),
          },
          responses: {
            '200': {
              description: 'Funding status with Stripe checkout URL when payment is needed.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/FundingResponse' }),
            },
            '400': errResp('Invalid checkout request or world idea.'),
            '401': errResp('Sign in required.'),
            '403': errResp('Guest accounts must sign in first.'),
            '409': errResp('Custom orders paused, active commission in progress, or host mismatch.'),
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/keys': {
        get: {
          operationId: 'listApiKeys',
          summary: 'List personal API keys',
          description:
            'Lists active scoped personal API keys and available scope descriptions for the signed-in player.',
          tags: ['Personal API'],
          security: SEAT_AUTH,
          responses: {
            '200': {
              description: 'Personal API keys and scope catalog.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/ApiKeysListResponse' }),
            },
            '401': errResp('Sign in with matching X-WM-Seat header.'),
            '403': errResp('Sign in before managing personal API keys.'),
            '503': errResp('Personal API keys are not configured on this server.'),
          },
        },
        post: {
          operationId: 'createApiKey',
          summary: 'Create a scoped personal API key',
          description:
            'Creates a read-only personal API key (maelstrom_…) scoped to one or more of profile, worlds, drafts, matches. The full key is returned once.',
          tags: ['Personal API'],
          security: SEAT_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['name', 'scopes'],
              properties: {
                name: { type: 'string', minLength: 1, maxLength: 32 },
                scopes: {
                  type: 'array',
                  minItems: 1,
                  items: { $ref: '#/components/schemas/ApiScope' },
                },
              },
            }),
          },
          responses: {
            '200': {
              description: 'Newly created API key metadata and one-time secret.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/ApiKeyCreated' }),
            },
            '400': errResp('Invalid key name or empty scopes.'),
            '401': errResp('Sign in with matching X-WM-Seat header.'),
            '403': errResp('Sign in before creating personal API keys.'),
            '409': errResp('Maximum of 10 active API keys reached.'),
            '503': errResp('Personal API keys are not configured on this server.'),
          },
        },
      },
      '/api/keys/{id}': {
        delete: {
          operationId: 'deleteApiKey',
          summary: 'Revoke a personal API key',
          description: 'Immediately revokes one personal API key owned by the signed-in player.',
          tags: ['Personal API'],
          security: SEAT_AUTH,
          parameters: [pathParam('id', 'API key ID.', { type: 'string', pattern: '^[\\w-]{1,64}$' })],
          responses: {
            '200': {
              description: 'Key revoked.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/OkResponse' }),
            },
            '401': errResp('Sign in with matching X-WM-Seat header.'),
            '403': errResp('Guest accounts cannot revoke keys.'),
            '404': errResp('API key not found.'),
          },
        },
        post: {
          operationId: 'revokeApiKeyPost',
          summary: 'Revoke a personal API key (POST fallback)',
          description: 'POST alias for revoking a personal API key owned by the signed-in player.',
          tags: ['Personal API'],
          security: SEAT_AUTH,
          parameters: [pathParam('id', 'API key ID.', { type: 'string', pattern: '^[\\w-]{1,64}$' })],
          requestBody: {
            required: true,
            content: jsonContent({ type: 'object', additionalProperties: true }),
          },
          responses: {
            '200': {
              description: 'Key revoked.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/OkResponse' }),
            },
            '401': errResp('Sign in with matching X-WM-Seat header.'),
            '403': errResp('Guest accounts cannot revoke keys.'),
            '404': errResp('API key not found.'),
          },
        },
      },
      '/api/auth/sign-in/magic-link': {
        post: {
          operationId: 'sendMagicLink',
          summary: 'Send a one-tap sign-in email link',
          description:
            'Sends a single-use 10-minute Better Auth magic sign-in link to the supplied email address.',
          tags: ['Passwordless Auth'],
          security: NO_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['email'],
              properties: {
                email: { type: 'string', format: 'email' },
                name: { type: 'string' },
                callbackURL: { type: 'string' },
                newUserCallbackURL: { type: 'string' },
                errorCallbackURL: { type: 'string' },
              },
            }),
          },
          responses: {
            '200': {
              description: 'Magic link accepted for delivery.',
              headers: noStoreHeaders,
              content: jsonContent({
                type: 'object',
                required: ['status'],
                properties: { status: { type: 'boolean' } },
              }),
            },
            '400': errResp('Invalid email address.'),
            '429': errResp('Rate limited.'),
            '503': errResp('Sign-in is not configured on this server.'),
          },
        },
      },
      '/api/auth/magic-link/verify': {
        get: {
          operationId: 'verifyMagicLink',
          summary: 'Verify a magic-link token and create a session',
          description:
            'Consumes a single-use magic-link token, sets a Better Auth HttpOnly session cookie, and redirects to callbackURL (or /sign-in on error/rate-limit).',
          tags: ['Passwordless Auth'],
          security: NO_AUTH,
          parameters: [
            queryParam('token', 'Magic link verification token.', { type: 'string' }, true),
            queryParam('callbackURL', 'Post-verification redirect path.', { type: 'string' }),
          ],
          responses: {
            '200': {
              description: 'Minimal session JSON when verified without redirect.',
              headers: noStoreWithCookieHeaders,
              content: jsonContent({ $ref: '#/components/schemas/BetterAuthSessionView' }),
            },
            '302': {
              description:
                'Redirects to the callback URL with session cookie set, or back to /sign-in on error.',
              headers: {
                Location: { $ref: '#/components/headers/Location' },
                'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
                'Set-Cookie': { $ref: '#/components/headers/SetCookie' },
              },
            },
            '503': errResp('Sign-in is not configured on this server.'),
            '400': errResp('Invalid or expired verification token.'),
          },
        },
      },
      '/api/auth/passkey/generate-register-options': {
        get: {
          operationId: 'generatePasskeyRegisterOptions',
          summary: 'Generate WebAuthn passkey registration options',
          description:
            'Creates WebAuthn PublicKeyCredentialCreationOptions and sets a short-lived challenge cookie. Works for both existing signed-in users and guests creating a new passkey-only account.',
          tags: ['Passwordless Auth'],
          security: OPTIONAL_SESSION_AUTH,
          parameters: [
            queryParam('name', 'Optional human-friendly passkey label.', { type: 'string' }),
            queryParam('authenticatorAttachment', 'Optional authenticator attachment preference.', {
              type: 'string',
              enum: ['platform', 'cross-platform'],
            }),
          ],
          responses: {
            '200': {
              description: 'WebAuthn registration options JSON.',
              headers: noStoreWithCookieHeaders,
              content: jsonContent({
                type: 'object',
                required: ['challenge', 'rp', 'user'],
                properties: {
                  challenge: { type: 'string' },
                  rp: {
                    type: 'object',
                    required: ['name', 'id'],
                    properties: { name: { type: 'string' }, id: { type: 'string' } },
                  },
                  user: {
                    type: 'object',
                    required: ['id', 'name', 'displayName'],
                    properties: {
                      id: { type: 'string' },
                      name: { type: 'string' },
                      displayName: { type: 'string' },
                    },
                  },
                },
                additionalProperties: true,
              }),
            },
            '503': errResp('Sign-in is not configured on this server.'),
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/auth/passkey/verify-registration': {
        post: {
          operationId: 'verifyPasskeyRegistration',
          summary: 'Verify a WebAuthn passkey registration attestation',
          description:
            'Verifies the authenticator attestation against the challenge cookie, saves the passkey, and optionally creates a new Better Auth session.',
          tags: ['Passwordless Auth'],
          security: PASSKEY_REG_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['response'],
              properties: {
                response: { type: 'object', additionalProperties: true },
                name: { type: 'string' },
                createSession: { type: 'boolean' },
              },
            }),
          },
          responses: {
            '200': {
              description: 'Passkey registered (minimal user/session view without secrets).',
              headers: noStoreWithCookieHeaders,
              content: jsonContent({
                oneOf: [{ $ref: '#/components/schemas/BetterAuthSessionView' }, { type: 'null' }],
              }),
            },
            '400': errResp('Missing challenge cookie or invalid WebAuthn attestation.'),
            '503': errResp('Sign-in is not configured on this server.'),
          },
        },
      },
      '/api/auth/passkey/generate-authenticate-options': {
        get: {
          operationId: 'generatePasskeyAuthenticateOptions',
          summary: 'Generate WebAuthn passkey authentication options',
          description:
            'Creates WebAuthn PublicKeyCredentialRequestOptions and sets a short-lived challenge cookie.',
          tags: ['Passwordless Auth'],
          security: NO_AUTH,
          responses: {
            '200': {
              description: 'WebAuthn authentication options JSON.',
              headers: noStoreWithCookieHeaders,
              content: jsonContent({
                type: 'object',
                required: ['challenge', 'rpId'],
                properties: {
                  challenge: { type: 'string' },
                  rpId: { type: 'string' },
                },
                additionalProperties: true,
              }),
            },
            '503': errResp('Sign-in is not configured on this server.'),
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/auth/passkey/verify-authentication': {
        post: {
          operationId: 'verifyPasskeyAuthentication',
          summary: 'Verify a WebAuthn passkey assertion and sign in',
          description:
            'Verifies the signed WebAuthn assertion against the challenge cookie and mints an HttpOnly Better Auth session cookie.',
          tags: ['Passwordless Auth'],
          security: PASSKEY_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['response'],
              properties: {
                response: { type: 'object', additionalProperties: true },
              },
            }),
          },
          responses: {
            '200': {
              description: 'Authenticated minimal session payload.',
              headers: noStoreWithCookieHeaders,
              content: jsonContent({ $ref: '#/components/schemas/BetterAuthSessionView' }),
            },
            '400': errResp('Missing challenge cookie or invalid assertion payload.'),
            '401': errResp('Passkey not recognized or verification failed.'),
            '503': errResp('Sign-in is not configured on this server.'),
          },
        },
      },
      '/api/auth/get-session': {
        get: {
          operationId: 'getBetterAuthSession',
          summary: 'Inspect active Better Auth session',
          description:
            'Returns minimal Better Auth user ID and session expiry (never exposing session tokens), or null when signed out.',
          tags: ['Passwordless Auth'],
          security: OPTIONAL_SESSION_AUTH,
          responses: {
            '200': {
              description: 'Minimal Better Auth session or null.',
              headers: noStoreHeaders,
              content: jsonContent({
                oneOf: [{ $ref: '#/components/schemas/BetterAuthSessionView' }, { type: 'null' }],
              }),
            },
            '503': errResp('Sign-in is not configured on this server.'),
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/auth/sign-out': {
        post: {
          operationId: 'betterAuthSignOut',
          summary: 'Sign out of Better Auth session',
          description: 'Revokes the Better Auth session and clears Better Auth session cookies.',
          tags: ['Passwordless Auth'],
          security: OPTIONAL_SESSION_AUTH,
          requestBody: {
            required: false,
            content: jsonContent({ type: 'object', additionalProperties: true }),
          },
          responses: {
            '200': {
              description: 'Signed out.',
              headers: noStoreWithCookieHeaders,
              content: jsonContent({
                type: 'object',
                required: ['success'],
                properties: { success: { type: 'boolean' } },
              }),
            },
            '503': errResp('Sign-in is not configured on this server.'),
            '403': errResp('Origin rejected.'),
          },
        },
      },
      '/api/v1': {
        get: {
          operationId: 'getPersonalApiIndex',
          summary: 'Read-only Personal API v1 discovery index',
          description:
            'Returns a public machine-readable index of all read-only /api/v1/* endpoints and scopes.',
          tags: ['Personal API'],
          security: NO_AUTH,
          responses: {
            '200': {
              description: 'Personal API v1 discovery index.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/V1Discovery' }),
            },
            '503': v1ErrResp('Personal API is not configured on this server.'),
            '405': v1ErrResp('This API is read-only. Use GET.'),
          },
        },
      },
      '/api/v1/me': {
        get: {
          operationId: 'v1GetMe',
          summary: 'Personal API: player profile and counts',
          description: 'Returns player identity and archive/play counts. Requires scope: profile.',
          tags: ['Personal API'],
          security: PERSONAL_API_AUTH,
          responses: {
            '200': {
              description: 'Player profile and record counts.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/V1Me' }),
            },
            '401': v1ErrResp('Missing or invalid Bearer API key.'),
            '403': v1ErrResp('API key does not include the profile scope.'),
            '429': v1ErrResp('API key rate limit exceeded (120 req/min).'),
          },
        },
      },
      '/api/v1/worlds': {
        get: {
          operationId: 'v1ListWorlds',
          summary: 'Personal API: list saved worlds',
          description:
            'Returns paginated worlds in the player archive, newest first. Requires scope: worlds.',
          tags: ['Personal API'],
          security: PERSONAL_API_AUTH,
          parameters: paginationParams,
          responses: {
            '200': {
              description: 'Paginated saved worlds.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/V1WorldsList' }),
            },
            '401': v1ErrResp('Missing or invalid Bearer API key.'),
            '403': v1ErrResp('API key does not include the worlds scope.'),
            '429': v1ErrResp('Rate limited.'),
          },
        },
      },
      '/api/v1/worlds/{id}': {
        get: {
          operationId: 'v1GetWorld',
          summary: 'Personal API: inspect one world in full',
          description:
            'Returns complete world metadata, mana rule, draft plans, mechanics, tokens, and serialized cards. Requires scope: worlds.',
          tags: ['Personal API'],
          security: PERSONAL_API_AUTH,
          parameters: [
            pathParam('id', 'World ID.', { type: 'string', pattern: '^[a-zA-Z0-9_-]{1,64}$' }),
          ],
          responses: {
            '200': {
              description: 'Full serialized world.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/V1WorldDetail' }),
            },
            '401': v1ErrResp('Missing or invalid Bearer API key.'),
            '403': v1ErrResp('API key does not include the worlds scope.'),
            '404': v1ErrResp('World not found in this account.'),
            '429': v1ErrResp('Rate limited.'),
          },
        },
      },
      '/api/v1/drafts': {
        get: {
          operationId: 'v1ListDrafts',
          summary: 'Personal API: list Draft and Sealed tables',
          description:
            'Returns paginated Draft and Sealed tables where the player holds a seat. Requires scope: drafts.',
          tags: ['Personal API'],
          security: PERSONAL_API_AUTH,
          parameters: paginationParams,
          responses: {
            '200': {
              description: 'Paginated draft and sealed tables.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/V1DraftsList' }),
            },
            '401': v1ErrResp('Missing or invalid Bearer API key.'),
            '403': v1ErrResp('API key does not include the drafts scope.'),
            '429': v1ErrResp('Rate limited.'),
          },
        },
      },
      '/api/v1/drafts/{code}': {
        get: {
          operationId: 'v1GetDraft',
          summary: 'Personal API: inspect one draft pool and decklist',
          description:
            'Returns the player’s own current pack, drafted pool, locked decklist, lands, and bench for a table. Requires scope: drafts.',
          tags: ['Personal API'],
          security: PERSONAL_API_AUTH,
          parameters: [pathParam('code', 'Six-character table invite code.', roomCodeSchema)],
          responses: {
            '200': {
              description: 'Detailed seat pool and decklist.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/V1DraftDetail' }),
            },
            '401': v1ErrResp('Missing or invalid Bearer API key.'),
            '403': v1ErrResp('API key does not include the drafts scope.'),
            '404': v1ErrResp('Table not found in this account.'),
            '429': v1ErrResp('Rate limited.'),
          },
        },
      },
      '/api/v1/matches': {
        get: {
          operationId: 'v1ListMatches',
          summary: 'Personal API: list tournament and duel history',
          description:
            'Returns paginated battle and completed tables with win/loss records. Requires scope: matches.',
          tags: ['Personal API'],
          security: PERSONAL_API_AUTH,
          parameters: paginationParams,
          responses: {
            '200': {
              description: 'Paginated match summaries.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/V1MatchesList' }),
            },
            '401': v1ErrResp('Missing or invalid Bearer API key.'),
            '403': v1ErrResp('API key does not include the matches scope.'),
            '429': v1ErrResp('Rate limited.'),
          },
        },
      },
      '/api/v1/matches/{code}': {
        get: {
          operationId: 'v1GetMatch',
          summary: 'Personal API: inspect bracket, duels, and champion deck',
          description:
            'Returns tournament bracket, player duel outcomes, and shared champion decklist (once complete). Requires scope: matches.',
          tags: ['Personal API'],
          security: PERSONAL_API_AUTH,
          parameters: [pathParam('code', 'Six-character table invite code.', roomCodeSchema)],
          responses: {
            '200': {
              description: 'Detailed tournament and duel record.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/V1MatchDetail' }),
            },
            '401': v1ErrResp('Missing or invalid Bearer API key.'),
            '403': v1ErrResp('API key does not include the matches scope.'),
            '404': v1ErrResp('Match history not found in this account.'),
            '429': v1ErrResp('Rate limited.'),
          },
        },
      },
      '/api/admin/unlock': {
        post: {
          operationId: 'adminUnlock',
          summary: 'Unlock the operator generation ledger',
          description: 'Exchanges a studio operator key for an 8-hour HttpOnly operator session cookie.',
          tags: ['Operator'],
          security: NO_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['key'],
              properties: { key: { type: 'string' } },
            }),
          },
          responses: {
            '200': {
              description: 'Operator ledger unlocked.',
              headers: noStoreWithCookieHeaders,
              content: jsonContent({ $ref: '#/components/schemas/OkResponse' }),
            },
            '401': errResp('Operator key not recognized.'),
            '403': errResp('HTTPS or same-origin required.'),
            '429': errResp('Rate limited.'),
          },
        },
      },
      '/api/admin/lock': {
        post: {
          operationId: 'adminLock',
          summary: 'Lock the operator generation ledger',
          description: 'Revokes the current operator session and clears the operator cookie.',
          tags: ['Operator'],
          security: OPERATOR_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({ type: 'object', additionalProperties: true }),
          },
          responses: {
            '200': {
              description: 'Operator ledger locked.',
              headers: noStoreWithCookieHeaders,
              content: jsonContent({ $ref: '#/components/schemas/OkResponse' }),
            },
            '403': errResp('HTTPS or same-origin required.'),
          },
        },
      },
      '/api/admin': {
        get: {
          operationId: 'adminGetLedger',
          summary: 'Read paginated generation ledger',
          description: 'Returns sales, provider spend, commission runs, and studio balances.',
          tags: ['Operator'],
          security: OPERATOR_AUTH,
          parameters: [
            queryParam('offset', 'Non-negative pagination offset (default 0).', {
              type: 'integer',
              minimum: 0,
              default: 0,
            }),
          ],
          responses: {
            '200': {
              description: 'Ledger index page.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/AdminLedgerIndex' }),
            },
            '400': errResp('Invalid offset.'),
            '401': errResp('Unlock the generation ledger first.'),
          },
        },
      },
      '/api/admin/sets/{id}': {
        get: {
          operationId: 'adminGetSetDetail',
          summary: 'Inspect one generation run trace',
          description:
            'Returns world snapshot, step traces, and print sheet records for a set or commission run.',
          tags: ['Operator'],
          security: OPERATOR_AUTH,
          parameters: [
            pathParam('id', 'World ID or commission run ID.', {
              type: 'string',
              pattern: '^[\\w-]{1,64}$',
            }),
          ],
          responses: {
            '200': {
              description: 'Generation run details.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/AdminSetEntry' }),
            },
            '401': errResp('Unlock the generation ledger first.'),
            '404': errResp('Set or run unavailable.'),
          },
        },
      },
      '/api/admin/signals': {
        get: {
          operationId: 'adminGetSignals',
          summary: 'Inspect telemetry and error-reporting overview',
          description:
            'Returns anonymous traffic counts, alerts, and delivery status for PostHog and Sentry.',
          tags: ['Operator'],
          security: OPERATOR_AUTH,
          responses: {
            '200': {
              description: 'Signals overview.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/AdminSignalsOverview' }),
            },
            '401': errResp('Unlock the generation ledger first.'),
          },
        },
      },
      '/api/admin/draft-night': {
        get: {
          operationId: 'adminGetDraftNightReport',
          summary: 'Inspect multiplayer pacing and duel feedback report',
          description:
            'Returns anonymized multi-seat draft/build/battle pacing timings and post-duel feedback.',
          tags: ['Operator'],
          security: OPERATOR_AUTH,
          responses: {
            '200': {
              description: 'Draft night pacing and feedback report.',
              headers: noStoreHeaders,
              content: jsonContent({ $ref: '#/components/schemas/AdminNightReport' }),
            },
            '401': errResp('Unlock the generation ledger first.'),
          },
        },
      },
      '/api/admin/support': {
        get: {
          operationId: 'adminListSupportInbox',
          summary: 'List open studio support requests',
          description: 'Returns up to 50 unanswered support tickets in chronological order.',
          tags: ['Operator'],
          security: OPERATOR_AUTH,
          responses: {
            '200': {
              description: 'Open support tickets.',
              headers: noStoreHeaders,
              content: jsonContent({
                type: 'array',
                items: { $ref: '#/components/schemas/SupportTicket' },
              }),
            },
            '401': errResp('Unlock the generation ledger first.'),
          },
        },
        post: {
          operationId: 'adminReplySupportTicket',
          summary: 'Reply to an open support request',
          description:
            'Records an operator reply on an unanswered support ticket and returns the remaining open queue.',
          tags: ['Operator'],
          security: OPERATOR_AUTH,
          requestBody: {
            required: true,
            content: jsonContent({
              type: 'object',
              required: ['id', 'reply'],
              properties: {
                id: { type: 'string', format: 'uuid' },
                reply: { type: 'string', minLength: 1, maxLength: 2000 },
              },
            }),
          },
          responses: {
            '200': {
              description: 'Remaining open support tickets.',
              headers: noStoreHeaders,
              content: jsonContent({
                type: 'array',
                items: { $ref: '#/components/schemas/SupportTicket' },
              }),
            },
            '400': errResp('Invalid ticket ID or reply text.'),
            '401': errResp('Unlock the generation ledger first.'),
            '403': errResp('Same-origin required.'),
            '409': errResp('Ticket is no longer open.'),
          },
        },
      },
    },
  }
}
