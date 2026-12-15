import { themeTerms } from './setwriting'

// Each image and name still points to the action in its recipe when no prose
// model responds. % is a table motif, @ a character, # a school faction.
const patterns = [
  [
    '% Courier',
    'High Wire of %',
    '% Sprinter',
    'Torchbearer of #',
    '% Salvager',
    'The % Giant',
    'Last Light of %',
    '% Devourer',
    'Strike the %',
    '% in Pieces',
    '% Fanfare',
    'Feed the % Fires',
    'Midnight % Raid',
    'The % Escape',
    'Drummer of #',
    '% Charlatan',
    '% Sparkler',
    'Two Tickets to %',
    'The % Hoard',
    '% Uproar',
    'Three Days of %',
    '@, Ash of %',
    '@, % Alchemist',
    'The % Works',
    '% Heights',
  ],
  [
    '% Swift',
    '% Eavesdropper',
    'Ferryman of %',
    'Deepwater % Diver',
    'The % Cipher',
    '% Gatekeeper',
    'Hunter of the % Sky',
    '% Leviathan',
    'Sift the % Tide',
    'Return to %',
    'Veto of #',
    'A Second %',
    '% Apprentice',
    'The % Medium',
    'Thief of %',
    'Warden of %',
    '% Reprieve',
    'Mirror of #',
    '% Echo Chamber',
    'The % Flood',
    '% Curator',
    '@, Tide of %',
    'The % Vault',
    '@, % Pilgrim',
    '% Anchorage',
  ],
  [
    '% Forager',
    'Climber of %',
    'The % Shell',
    '% Groundskeeper',
    '% Outrider',
    '% Excavator',
    'Heart of %',
    '% on the March',
    'Bramble of %',
    'Claim the % Road',
    'Duel at %',
    '% Waystone',
    '% Messenger',
    'Keeper of the % Hive',
    'The % Ram',
    '% Webspinner',
    'Bury the % Sun',
    'A Gift of %',
    '% Magnate',
    'Sanctuary of #',
    'The % Revolt',
    '@, Root of %',
    '% Understory',
    '@, % Heir',
    '% Commons',
  ],
  [
    '% Nightwatch',
    '% Revenant',
    'Viper of #',
    '% Assessor',
    'The % Mourner',
    '% Creditors',
    'Sentinel of %',
    '% Haunting',
    'Debts of #',
    'Snip the % Thread',
    'Price of %',
    'The % Sentence',
    '% Witness',
    'The % Broker',
    '% Parasite',
    'Ghost of the % Gate',
    '% Reliquary',
    'Settle the % Score',
    'The % Bargain',
    'Hand of #',
    'Seize the % Deed',
    '@, Shade of %',
    'The % Toll',
    '@, % Matron',
    '% Narrows',
  ],
  [
    '% Origamist',
    'Herald of #',
    '% Protector',
    'Clockwork % Guide',
    'Trailguard of %',
    'Wings of %',
    'Captain of #',
    '% Colossus',
    'Swear the % Oath',
    'Shut the % Gate',
    'Rally the % Crew',
    '% Accord',
    '% Seraph',
    'Marshal of #',
    '% Standard Bearer',
    'Banner of %',
    'Beyond the % Veil',
    '% Keepsake',
    'Quiet in %',
    '% Homecoming',
    'Crown of %',
    '@, Light of %',
    'The % Parade',
    '@, % Steward',
    '% Promenade',
  ],
]

export function localTitle(number: number, cue: string, person: string, home: string) {
  return patterns[Math.floor((number - 1) / 25)][(number - 1) % 25]
    .replace('%', cue)
    .replace('#', home)
    .replace('@', person)
}

const associations: [RegExp, string][] = [
  [/whale|ocean|sea\b|reef|fish|sail|pirat|ship|water|dive/i, 'Reef Pearl Keel Barnacle Anchor Shoal'],
  [/librar|archive|paper|book|story|word|alphabe|page/i, 'Quill Index Bookmark Parchment Inkwell Letter'],
  [/mountain|migrat|giant|road|travel|caravan|port|train/i, 'Waypost Caravan Cairn Compass Pass Summit'],
  [/planet|space|moon|star|comet|galaxy|universe|cosm/i, 'Orbit Nova Meteor Eclipse Crater Nebula'],
  [
    /bake|baking|bread|cook|chef|feast|dinner|pastry|pie\b|candy/i,
    'Saffron Sugar Apron Ginger Hearth Pepper',
  ],
  [/music|song|bell|opera|orchestra|jazz|choir|dance/i, 'Aria Fiddle Chorus Velvet Trumpet Waltz'],
  [/winter|snow|glaci|ice\b|cold|frost/i, 'Icicle Snowdrift Glacier Fir Snowcap Tundra'],
  [/garde|forest|fruit|wood|tree|flowe|mushroom|plant/i, 'Acorn Apple Conifer Petal Seed Briar'],
  [/clock|steam|gear|robot|machine|invent|mechan/i, 'Cog Brass Valve Beacon Boiler Piston'],
  [/ghost|haunt|night|dream|spirit|shadow|death|soul/i, 'Wisp Wick Shadow Mirror Whisper Shroud'],
]

export function tableWords(ideas: string[]) {
  const terms = ideas.map((line) => {
    const words = themeTerms([line])
    const nouns = words.filter(
      (w) =>
        !/^(move|moving|moved|make|rise|wake|live|die|fight|rule|attack|walk|march|fall|speak|talk|open|together|forever|drift|giant|tiny|small|huge|distant|magical|blue|lost|night|runaway|abandoned|blow|hunted|haunted|red|green|deep|space)s?$/i.test(
          w,
        ),
    )
    return nouns.length ? nouns : words
  })
  const anchors = [...new Set(terms.flatMap((group) => group.slice(0, 1)))]
  const details = terms.flatMap((group) => group.slice(1))
  const accents = associations
    .filter(([pattern]) => ideas.some((s) => pattern.test(s)))
    .flatMap(([, words]) => words.split(' '))
  return { anchors, details, accents, terms }
}
