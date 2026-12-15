// Only a production inference key can inspect its own allowance. Management
// credentials and provider-specific metadata never enter the Worker response.
export type Allowance =
  | { status: 'ready'; cap: number; left: number; reset: 'daily' | 'weekly' | 'monthly' | null }
  | { status: 'offline' | 'unavailable' | 'uncapped' }

export interface StudioKeys {
  NEON_KEY?: string
  BELL_STUDIO_KEY?: string
}

export async function allowance(key?: string): Promise<Allowance> {
  if (!key) return { status: 'offline' }
  try {
    const response = await fetch('https://openrouter.ai/api/v1/key', {
      headers: { Authorization: 'Bearer ' + key },
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return { status: 'unavailable' }
    const { data } = await response.json<{ data: Record<string, unknown> }>()
    const { limit, limit_remaining: left, limit_reset: reset } = data
    if (limit === null) return { status: 'uncapped' }
    if (
      typeof limit !== 'number' ||
      !Number.isFinite(limit) ||
      limit < 0 ||
      typeof left !== 'number' ||
      !Number.isFinite(left) ||
      left > limit ||
      !(reset === null || reset === 'daily' || reset === 'weekly' || reset === 'monthly') ||
      data.disabled === true
    )
      return { status: 'unavailable' }
    return { status: 'ready', cap: limit, left: Math.max(0, left), reset }
  } catch {
    return { status: 'unavailable' }
  }
}

export async function balances(keys: StudioKeys) {
  const [design, art] = await Promise.all([allowance(keys.NEON_KEY), allowance(keys.BELL_STUDIO_KEY)])
  return { design, art }
}
