// Passwordless sign-in on self-hosted MIT Better Auth over Maelstrom's D1
// database (wildmagic): one-time email links via Cloudflare Email Sending,
// passkeys (Touch ID / Face ID / device keys), and scoped personal API keys.
import { betterAuth } from 'better-auth'
import { makeSignature } from 'better-auth/crypto'
import { magicLink } from 'better-auth/plugins'
import { passkey } from '@better-auth/passkey'
import { apiKey } from '@better-auth/api-key'

export interface AuthEnv {
  DB: D1Database
  /** Signs Better Auth session cookies. */
  BETTER_AUTH_SECRET?: string
  /** Cloudflare Email Sending binding and sender address for sign-in links. */
  EMAIL?: SendEmail
  EMAIL_FROM?: string
  /** Public origin when requests arrive behind a proxy with a different hostname. */
  ORIGIN?: string
}

/** Read-only scopes a personal API key may grant to a player's assistant. */
export const apiScopes = {
  profile: 'Player profile and summary stats',
  worlds: 'Saved worlds and full card lists',
  drafts: 'Drafts, Sealed card pools and decklists',
  matches: 'Tournament brackets and match history',
} as const
export type ApiScope = keyof typeof apiScopes
export const apiScopeList = Object.keys(apiScopes) as ApiScope[]

export type MailMessage = {
  to: string
  subject: string
  text: string
  html: string
}
export type Mailer = (msg: MailMessage) => Promise<unknown>

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function sendEmail(env: AuthEnv, msg: MailMessage): Promise<unknown> {
  if (!env.EMAIL || !env.EMAIL_FROM) {
    throw new Error('Email delivery is not configured on this server.')
  }
  return env.EMAIL.send({
    from: { email: env.EMAIL_FROM, name: 'Maelstrom' },
    to: msg.to,
    subject: msg.subject,
    text: msg.text,
    html: msg.html,
  })
}

export function magicLinkMail(to: string, link: string): MailMessage {
  const safe = escapeHtml(link)
  return {
    to,
    subject: 'Your Maelstrom sign-in link',
    text: `Open this link to sign in to Maelstrom. It works once, for the next ten minutes.\n\n${link}\n\nIf you did not ask for this link, you can safely ignore this email.`,
    html: `<p>Open this link to sign in to Maelstrom. It works once, for the next ten minutes.</p><p><a href="${safe}">Sign in to Maelstrom</a></p><p>If you did not ask for this link, you can safely ignore this email.</p>`,
  }
}

export function linkEmailMail(to: string, link: string): MailMessage {
  const safe = escapeHtml(link)
  return {
    to,
    subject: 'Confirm your email for Maelstrom',
    text: `Open this link to attach ${to} to your existing Maelstrom account. It works once, for the next ten minutes.\n\n${link}\n\nIf you did not ask for this link, you can safely ignore this email.`,
    html: `<p>Open this link to attach <b>${escapeHtml(to)}</b> to your existing Maelstrom account. It works once, for the next ten minutes.</p><p><a href="${safe}">Confirm email for Maelstrom</a></p><p>If you did not ask for this link, you can safely ignore this email.</p>`,
  }
}

/** Stand-in addresses for accounts created with a passkey alone or migrated from
 * legacy username/password accounts before they attach a real email. */
export const PASSKEY_DOMAIN = '@passkey.invalid'
export const LEGACY_DOMAIN = '@legacy.invalid'
const FRESH_PREFIX = 'new:'

export function realEmail(email: string | null | undefined): string | null {
  if (!email) return null
  const lower = email.toLowerCase()
  return lower.endsWith(PASSKEY_DOMAIN) || lower.endsWith(LEGACY_DOMAIN) ? null : email
}

/** Whether Better Auth sign-in and email links are active on this deployment. */
export function signInStatus(env: AuthEnv) {
  return {
    on: !!env.BETTER_AUTH_SECRET,
    email: !!(env.BETTER_AUTH_SECRET && env.EMAIL && env.EMAIL_FROM),
  }
}

export function createBetterAuth(
  env: AuthEnv,
  origin: string,
  arrives = origin,
  mail: Mailer = (msg) => sendEmail(env, msg),
) {
  const trusted = new Set([origin, arrives])
  const host = new URL(origin).hostname
  if (host === 'maelstrom.mistystep.io' || host === 'wildmagic.mistystep.io') {
    trusted.add('https://maelstrom.mistystep.io')
    trusted.add('https://wildmagic.mistystep.io')
  }
  return betterAuth({
    database: env.DB,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: origin,
    trustedOrigins: [...trusted],
    basePath: '/api/auth',
    session: { expiresIn: 60 * 60 * 24 * 90, updateAge: 60 * 60 * 24 },
    rateLimit: { enabled: true, storage: 'database' },
    advanced: { ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] } },
    telemetry: { enabled: false },
    plugins: [
      magicLink({
        expiresIn: 600,
        storeToken: 'hashed',
        rateLimit: { window: 60, max: 3 },
        sendMagicLink: ({ email, url }) => mail(magicLinkMail(email, url)).then(() => {}),
      }),
      passkey({
        rpID: host,
        rpName: 'Maelstrom',
        registration: {
          // A guest can create a saved account with a passkey alone. The user
          // row is created only after WebAuthn verification succeeds.
          requireSession: false,
          resolveUser: () => ({
            id: FRESH_PREFIX + crypto.randomUUID(),
            name: 'Maelstrom',
          }),
          afterVerification: async ({ ctx, user }) => {
            if (!user.id.startsWith(FRESH_PREFIX)) return
            const made = await ctx.context.internalAdapter.createUser(
              {
                name: '',
                email: crypto.randomUUID() + PASSKEY_DOMAIN,
                emailVerified: false,
              },
              { method: 'passkey' },
            )
            return { userId: made.id }
          },
        },
      }),
      apiKey({
        defaultPrefix: 'maelstrom_',
        requireName: true,
        startingCharactersConfig: { shouldStore: true, charactersLength: 14 },
        rateLimit: { enabled: true, timeWindow: 60_000, maxRequests: 120 },
      }),
    ],
  })
}

export type BetterAuth = ReturnType<typeof createBetterAuth>

const authCache = new WeakMap<D1Database, Map<string, BetterAuth>>()

export function authFor(request: Request, env: AuthEnv): BetterAuth {
  const arrives = new URL(request.url).origin
  const origin = env.ORIGIN || arrives
  let byOrigin = authCache.get(env.DB)
  if (!byOrigin) authCache.set(env.DB, (byOrigin = new Map()))
  // Include secret length/prefix and email capability so tests with varied env never collide.
  const key = `${origin}|${arrives}|${env.BETTER_AUTH_SECRET ?? ''}|${env.EMAIL_FROM ?? ''}|${env.EMAIL ? 1 : 0}`
  let instance = byOrigin.get(key)
  if (!instance) {
    instance = createBetterAuth(env, origin, arrives)
    byOrigin.set(key, instance)
  }
  return instance
}

/** Mint a real Better Auth session row and signed Set-Cookie header for an
 * existing account (used for seamless legacy continuity and session upgrade). */
export async function issueBetterSession(better: BetterAuth, userId: string): Promise<string> {
  const ctx = await better.$context
  const session = await ctx.internalAdapter.createSession(userId)
  const { name, attributes } = ctx.authCookies.sessionToken
  const signature = await makeSignature(session.token, ctx.secret)
  const value = encodeURIComponent(`${session.token}.${signature}`)
  const parts = [`${name}=${value}`, `Path=${attributes.path ?? '/'}`]
  if (attributes.httpOnly) parts.push('HttpOnly')
  if (attributes.sameSite) {
    const s = String(attributes.sameSite)
    parts.push('SameSite=' + s[0].toUpperCase() + s.slice(1).toLowerCase())
  }
  parts.push('Max-Age=' + ctx.sessionConfig.expiresIn)
  if (attributes.secure) parts.push('Secure')
  return parts.join('; ')
}

export function clearBetterCookies(req: Request): string[] {
  const secure = new URL(req.url).protocol === 'https:'
  const suffix = '; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'
  return secure
    ? [
        '__Secure-better-auth.session_token=' + suffix + '; Secure',
        'better-auth.session_token=' + suffix + '; Secure',
      ]
    : ['better-auth.session_token=' + suffix]
}

// Browser clients use /api/me for player data and the seat-checked settings
// routes for key management. Keep Better Auth's internal admin/API-key methods
// server-side, and never mirror the HttpOnly session secret into browser JSON.
export const BETTER_AUTH_BROWSER_ROUTES = [
  'sign-in/magic-link',
  'magic-link/verify',
  'passkey/generate-register-options',
  'passkey/generate-authenticate-options',
  'passkey/verify-registration',
  'passkey/verify-authentication',
  'get-session',
  'sign-out',
] as const

const browserRoutes = new Set<string>(BETTER_AUTH_BROWSER_ROUTES)

export async function browserAuth(req: Request, env: AuthEnv) {
  const route = new URL(req.url).pathname.slice('/api/auth/'.length)
  if (!browserRoutes.has(route)) return new Response(null, { status: 404 })
  const response = await authFor(req, env).handler(req)
  // An email link is a page visit, so a rate limit must not end on raw JSON.
  // The link is not used up and works again after the wait.
  if (route === 'magic-link/verify' && response.status === 429)
    return new Response(null, {
      status: 302,
      headers: {
        location: '/sign-in?sign-in-error=busy',
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
      },
    })
  const headers = new Headers(response.headers)
  headers.set('Cache-Control', 'private, no-store')
  headers.set('Referrer-Policy', 'no-referrer')
  if (
    response.ok &&
    response.headers.get('content-type')?.includes('application/json') &&
    (route === 'get-session' || route.includes('verify'))
  ) {
    const data = await response.json<{ user?: { id: string }; session?: { expiresAt: string } } | null>()
    headers.delete('content-length')
    return Response.json(
      data && {
        user: data.user && { id: data.user.id },
        session: data.session && { expiresAt: data.session.expiresAt },
      },
      { headers },
    )
  }
  return new Response(response.body, { status: response.status, headers })
}
