// A deliberately separate sampler. These cards must never enter a market pack.
export function readPreview(source) {
  return source
    .trim()
    .split(/\r?\n/)
    .map((line, i) => {
      const [name, cost, type, stats, text, rank, scene, flavor] = line.split('|')
      const colors = [...new Set(cost.replace(/[0-9]/g, ''))].join('')
      return {
        id: 129 + i,
        name,
        cost,
        type,
        stats,
        text,
        rarity: rank[0].toUpperCase() + rank.slice(1),
        scene,
        flavor,
        colors,
        lanes: [],
        creature: stats !== '-',
        mv: Array.from(cost, (c) => Number(c) || 1).reduce((a, b) => a + b, 0),
      }
    })
}
