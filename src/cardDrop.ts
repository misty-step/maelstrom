// The table owns legality. A drop can narrow the server's menu, never
// manufacture a play or choose arbitrarily between two matching actions.
type Drop = { state: 'blocked' | 'play' | 'cancel' | 'choose'; target?: string; message: string }
export function cardDrop(
  blocked: string | undefined,
  targets: string[],
  lane: boolean,
  target?: string,
): Drop {
  if (blocked) return { state: 'blocked', message: blocked }
  if (targets.length && target) {
    return targets.includes(target)
      ? { state: 'play', target, message: 'Release on target' }
      : { state: 'blocked', message: 'Choose a highlighted target' }
  }
  if (lane)
    return targets.length
      ? { state: 'choose', message: 'Release to choose a target' }
      : { state: 'play', message: 'Release to play' }
  return {
    state: 'cancel',
    message: targets.length ? 'Aim at a highlighted target' : 'Drag onto the battlefield',
  }
}

// Dragging across the line only edits the formation. The ordinary Send or
// Lock button is still required before attacks or blocks become public.
export function formationDrop(
  formation: 'attack' | 'withdraw' | 'block',
  targets: string[],
  lane?: string,
  target?: string,
): Drop {
  if (formation === 'block') return cardDrop(undefined, targets, lane === 'rival', target)
  const attack = formation === 'attack'
  return lane === (attack ? 'rival' : 'home')
    ? { state: 'play', message: attack ? 'Release to attack' : 'Release to withdraw' }
    : { state: 'cancel', message: attack ? 'Drag across the line' : 'Drag to your side' }
}
