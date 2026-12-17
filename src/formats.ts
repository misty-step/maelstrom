export type Format = 'draft' | 'sealed'

export const SEALED_PACKS = 6
export const PACK_SIZE = 15

export function formatName(format?: Format) {
  return format === 'sealed' ? 'Sealed' : 'Draft'
}
