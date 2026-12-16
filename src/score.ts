// The title and rule survive redrafts. Two worlds built on the same
// evaluation seed can still have different tuning, rhythm and orchestration.
export function scoreFor(title: string, rule: string) {
  let h = 2166136261
  for (const c of title + ' · ' + rule) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  const scales = [
    [0, 2, 3, 7, 9],
    [0, 2, 4, 7, 11],
    [0, 1, 5, 7, 8],
    [0, 3, 5, 7, 10],
  ]
  const mode = scales[(h >>> 7) % 4]
  const melody = Array.from({ length: 6 }, (_, i) => mode[(h >>> (i * 4)) % 5])
  return {
    root: 110 * 2 ** ((h % 10) / 12),
    melody,
    tempo: 56 + ((h >>> 15) % 19),
    overtone: [1.5, 2, 3.005, 4.01][(h >>> 23) % 4],
    light: (h >>> 1) % 360,
    echo: mode[2],
  }
}
