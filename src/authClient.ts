// Client wrapper for Better Auth passwordless sign-in (magic links & passkeys).
import { createAuthClient } from 'better-auth/client'
import { magicLinkClient } from 'better-auth/client/plugins'
import { passkeyClient } from '@better-auth/passkey/client'

const client = createAuthClient({
  plugins: [magicLinkClient(), passkeyClient()],
})

export const passkeysSupported =
  typeof window !== 'undefined' &&
  window.isSecureContext &&
  !!window.PublicKeyCredential &&
  location.hostname !== 'wildmagic.mistystep.io'

function check<T>(
  result: { data: T | null; error: { message?: string; status?: number; code?: string } | null },
  fallback: string,
) {
  if (result.error) {
    if (result.error.status === 429) {
      throw Object.assign(new Error('Too many attempts. Wait a minute, then try again.'), { status: 429 })
    }
    const msg = String(result.error.message ?? '')
    const code = String(result.error.code ?? '')
    if (code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' || /previously registered|already registered/i.test(msg)) {
      throw Object.assign(new Error('This device already has a passkey for this account.'), { status: 409 })
    }
    throw Object.assign(new Error(fallback), { status: result.error.status ?? 400 })
  }
  return result.data
}

/** Send a one-time sign-in link via Cloudflare Email Sending. */
export async function sendSignInLink(email: string, callbackURL = '/?signed-in=1') {
  check(
    await client.signIn.magicLink({
      email: email.trim(),
      callbackURL,
      errorCallbackURL: '/sign-in?sign-in-error=expired',
    }),
    'Could not send the sign-in link. Check the email address and try again.',
  )
}

/** Sign in with a passkey (works for both new Better Auth passkeys and migrated legacy passkeys). */
export async function signInWithPasskey() {
  check(
    await client.signIn.passkey(),
    'Passkey sign-in was cancelled or did not match a saved passkey. Try again or use an email link.',
  )
}

/** Create a saved account directly with a passkey — no email required. */
export async function createAccountWithPasskey(name = 'Maelstrom') {
  check(
    await client.passkey.addPasskey({ name, createSession: true }),
    'Could not create a passkey on this device. Try again or use an email link.',
  )
}

/** Add a passkey to an already signed-in account — no password required. */
export async function registerPasskey(name = 'Maelstrom') {
  check(
    await client.passkey.addPasskey({ name: name.trim() || 'Maelstrom' }),
    'Could not add a passkey on this device. Try again.',
  )
}
