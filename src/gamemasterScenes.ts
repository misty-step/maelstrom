import { hash } from './gamemasterGame'
import type { Card } from './world'

// Each school gets a permutation of the staging plan. Keep camera positions
// separate from the action so the chapter writer cannot erase them.
const views = [
  'Through a narrow opening',
  'Overhead spiral',
  'Extreme close-up in profile',
  'Tiny figure in a vast space',
  'Layered cutaway',
  'Fragmented reflection',
  'Backlit double silhouette',
  'At floor level looking up',
  'Distant panorama with a diagonal path',
  'Over one shoulder',
  'Face split by hard shadow',
  'Foreground edges frame the action',
  'Side-on chase with speed streaks',
  'Soft background, crisp near detail',
  'Looking straight up from below',
  'Foreshortened gesture towards us',
  'Weightless with inverted perspective',
  'Centered radial symmetry',
  'Intimate pool of light',
  'High oblique view',
  'Detail of a single moving part',
  'Long intersecting shadows',
  'Steeply tilted horizon',
  'Rim light along the contour',
]
const stages = [
  'coaxing a tiny % silhouette from a leaping spark',
  'vaulting a fault line of %',
  'blowing % dust into the wind',
  'tearing apart a % barricade',
  'fishing a lost % charm out of hot coals',
  'turning a % monument upside down',
  'escaping a ring of % fire',
  'biting a % gate in half',
  'forked lightning striking a % altar',
  'a split % wheel still spinning',
  'a % banner exploding into song',
  'a % mask melting over a forge',
  'thieves fleeing with a % effigy',
  'swinging on frayed % cables',
  'beating out a rhythm on % drums',
  'juggling three pieces of the % crown',
  'launching a tiny % beacon',
  'twins springing from a % trapdoor',
  'devouring a % offering',
  'dancers stampeding through % confetti',
  'three visions of a % catastrophe',
  'being reborn from a burning % map',
  'pouring two shadows into a % crucible',
  'a % foundry casting a new horizon',
  '% cliffs over a chasm of embers',
  'skimming a % whirlpool',
  'listening through a % shell',
  'ferrying a % stowaway',
  'diving after a sinking % chest',
  'interrupting a % ceremony',
  'holding back the % flood',
  'snatching a % ribbon in midair',
  'freezing a % harbor solid',
  'ink streaming out of a % journal',
  'a % staircase folding in on itself',
  'a % seal shattering a spell',
  'a pair of converging % tides',
  'practicing a % illusion',
  'pulling a message from a % echo',
  'stealing the hands of a % clock',
  'evicting a % visitor in a wave of spray',
  'a % umbrella turning aside a gale',
  'a % mirror swallowing a reflection',
  'a % amphitheater repeating a ripple',
  'the % district lifting off the seabed',
  'indexing a % constellation',
  'unspooling a % enchantment',
  'a % archive seen through melting ice',
  'exchanging places with a % statue',
  '% docks on a violet sea',
  'planting a % kernel',
  'scaling an enormous % trellis',
  'bracing beneath a % avalanche',
  'grafting a % sprout',
  'herding wild % seedlings',
  'excavating a buried % foundation',
  'raising a % nursery',
  'charging across a % bridge',
  'a % thorn piercing a sail',
  'a secret % path unfurling',
  'rivals wrestling over a % prize',
  'a % compass sprouting roots',
  'delivering a % heirloom',
  'breathing life into a % nest',
  'smashing a % relic',
  'weaving a % snare',
  'a % eclipse sinking into the soil',
  'a % gift dividing into pieces',
  'auctioning a stolen % orchard',
  'a % refuge opening its doors',
  'three % plots growing legs',
  'bursting from the heart of a % forest',
  'a % spring between immense roots',
  'passing the last % seed to a child',
  '% canopy along a winding ravine',
  'collecting a % toll',
  'emerging from a discarded % costume',
  'circling a % survivor',
  'weighing a solitary % tear',
  'mourning a % ruin',
  'collecting a % debt',
  'stepping through a % shadow',
  'breaking the roof of a % tomb',
  'a % curse pouring out of a broken cup',
  'shears clipping a % shadow',
  'a % bargain erasing a face',
  'a % sentence being carried away by birds',
  'testifying before a % jury',
  'selling the memory of a % doorway',
  'burrowing into a % dream',
  'sneaking past a % gate',
  'a % reliquary attracting lost things',
  'a severed % thread winding back together',
  'a % bargain at a crossroads',
  'summoning a % understudy',
  'a hand stealing a % deed',
  'escaping through a % portrait',
  'a % procession in a cavern',
  'leading a % funeral backwards',
  'a % tower submerged in mist',
  'folding a % charm',
  'carrying a % message',
  'catching a falling % pilgrim',
  'repairing a % automaton',
  'clearing a % trail',
  'guiding a % hatchling',
  'rallying a % crew',
  'opening a % vault',
  'fingers making a % vow',
  'two immense % gates slamming shut',
  'a % rescue in a blizzard',
  'a % treaty written in light',
  'casting a % shadow over a rooftop',
  'marshalling a % procession',
  'raising the % standard',
  'untying a % pennant',
  'a figure slipping behind the % veil',
  'a % locket hatching',
  'a % banquet falling silent',
  'a % homecoming at a ruined shrine',
  'a % crown hovering over open palms',
  'sheltering a tiny % flame from a storm',
  'a river of light connecting % homes',
  'releasing the last % captive',
  '% terraces at sunrise',
]
export function composition(n: number, seed: number) {
  if (n > 125) return ['Extreme macro', 'Sweeping diagonal', 'Monumental low angle'][n - 126]
  const school = Math.floor((n - 1) / 25)
  if (n % 25 === 0)
    return [
      'Aerial vista',
      'Horizon at eye level',
      'Towering verticals',
      'Below the horizon',
      'Distant layered ridgelines',
    ][school]
  return views[viewIndex(n, seed)]
}

// The 24 views are a permutation within each school.
export function viewIndex(n: number, seed: number) {
  const school = Math.floor((n - 1) / 25)
  const slot = (n - 1) % 25
  const step = [1, 5, 7, 11, 13, 17, 19, 23][hash(seed, 'angle' + school) % 8]
  return (step * slot + (seed % 24) + 5 * school) % 24
}
export const cardPainting =
  'Classic fantasy and science fiction trading card illustration. No textile, collage or craft treatments.'

// A draft row must belong to the same hand at writing, rendering and review.
export function assignedHand(bell: number, seed: number) {
  return (viewIndex(bell, seed) + Math.floor((bell - 1) / 25)) % 5
}
export function localScene(c: Card, feature: string) {
  const action = stages[c.bell! - 1]
    .replace('%', feature.toLowerCase())
    .replace(/\ba (?=[aeiou])/gi, 'an ')
  return (c.kind === 'creature' ? c.subject + ' ' : '') + action.replace(/\b(\p{L}+) \1\b/giu, '$1')
}

// Catch an identical set piece even when the names, animals or positions change.
// Compare scene content without the varying camera and first subject.
export function sceneRegistry() {
  const seen = new Set<string>(),
    backdrops = new Set<string>()
  const previous: Set<string>[] = []
  return (subject: string) => {
    const s = subject
      .toLowerCase()
      .replace(/[^\p{L}\p{N} ]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    const stage = s.match(
      /\b(?:in front of|before|backed by|against|beside|behind|in the background|under|aboard|perched on) (?:a |an |the )?(.+)$/,
    )?.[1]
    const words = new Set(
      s
        .split(' ')
        .filter((w) => w.length > 2 && !['the', 'with', 'and', 'from', 'into', 'over'].includes(w)),
    )
    if (!words.size || seen.has(s) || (stage && backdrops.has(stage))) return false
    if (
      previous.some((other) => {
        if (Math.min(words.size, other.size) < 4) return false
        let common = 0
        for (const w of words) if (other.has(w)) common++
        return common >= 4 && (common * 2) / (words.size + other.size) >= 0.67
      })
    )
      return false
    seen.add(s)
    if (stage) backdrops.add(stage)
    previous.push(words)
    return true
  }
}
