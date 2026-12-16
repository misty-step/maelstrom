import { original } from './originality'

export function validateIdea(value: unknown): string | null {
  if (typeof value !== 'string' || !value.replace(/[\s\p{Cf}\p{Cc}\p{Mn}]/gu, ''))
    return 'Write an idea or choose a suggestion to begin.'
  if (value.length > 160) return 'Ideas can be up to 160 characters.'
  if (!original(value))
    return 'Describe an original world without naming an artist or an existing series.'
  return null
}
