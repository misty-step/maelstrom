// A temporary 8×8 colour sample per slot, from the actual image after delivery.
// Compare the rim separately: two portraits can swap the animal and keep the set.
const edge = 10
const width = edge * 6
export function samples(rgb: Uint8Array) {
  if (rgb.length !== width * edge * 4 * 3) return []
  return Array.from({ length: 24 }, (_, i) => {
    let bytes = ''
    for (let y = 1; y < edge - 1; y++) {
      const start = ((Math.floor(i / 6) * edge + y) * width + (i % 6) * edge + 1) * 3
      bytes += String.fromCharCode(...rgb.subarray(start, start + (edge - 2) * 3))
    }
    return btoa(bytes)
  })
}
function similar(a: string, b: string) {
  let total = 0,
    rim = 0
  for (let i = 0; i < 64; i++) {
    const y = i >> 3,
      x = i % 8
    for (let channel = 0; channel < 3; channel++) {
      const j = i * 3 + channel
      const d = Math.abs(a.charCodeAt(j) - b.charCodeAt(j))
      total += d
      if (!x || !y || x === 7 || y === 7) rim += d
    }
  }
  // Deliberately conservative. Sharing a palette alone is fine.
  return total < 192 * 10 || (rim < 84 * 8 && total < 192 * 29)
}
export function proofTiles(prior: string[], current: string[], count: number) {
  const history = prior.map((s) => atob(s))
  return current.slice(0, count).map((encoded) => {
    const next = atob(encoded)
    if (history.some((p) => similar(next, p))) return false
    history.push(next)
    prior.push(encoded)
    return true
  })
}
