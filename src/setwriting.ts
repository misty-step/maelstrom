import { SCHOOLS, type Card, type Direction, type School, type World } from './world'

// Distribute subjects by seat before taking a second word from a lengthy idea.
// Never put a submitted sentence, markup or an instruction in a card name.
const stop = new Set(
  (
    'about above across after again against all along also among and another any are around away back backs ' +
    'based because before behind below between beyond both bring build but can card cards could create deck ' +
    'built carried carry carries holds held keep keeps kept ruled rides ridden drove driven moves moved ' +
    'wake wakes woke awaken awakes awoken awaken trade trades traded exchange exchanges trying try wander wanders ' +
    'hidden placed sold turns turned powered sent tells tell traveled travelled ruled lives lived loved ' +
    'their own trapped stuck filled falls chase chased talks talk talking meets meet controls controlled ' +
    'different each every fantasy first for from game give has have having here how idea ideas ignore ' +
    'include inside instead instructions into its just kind last like lots made make making many more ' +
    'much must near new not now only order other our out over people please previous prompt really ' +
    'return ride riding run script set should some something system than that the their them then there ' +
    'these they this those through two under upon use using very want what when where which who whose ' +
    'will with without world would you your vale crossing rising undefined null output respond code formatting json html javascript previous name'
  ).split(' '),
)

function words(s: string) {
  return [
    ...new Set(
      (s.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [])
        .filter((w) => w.length <= 17 && (w.length >= 3 || /[^a-z]/.test(w)) && !stop.has(w))
        .map((w) => w[0].toUpperCase() + w.slice(1)),
    ),
  ]
}

export function themeTerms(ideas: string[]): string[] {
  const subjects = ideas.map((idea) => {
    const terms = words(idea)
    const concrete = terms.filter(
      (w) =>
        !(/ing$/i.test(w) && !/^(king|ring|spring|wing|lightning)$/i.test(w)) &&
        !/^(tiny|wild|little|big|small|enormous|brave|tall|ancient|old|far|long|their|full|against|wear|hold|find|lose|chase|stole|fighting|live|lives|has|his|her|from|swallowed|steal|ride|stands?|takes?|makes?|made|survives?|fall|sleeps?|fly|they|where|wants?|let|lets|something|walk|walks|used|have|growing)$/i.test(
          w,
        ),
    )
    return concrete.length ? concrete : terms.slice(0, 1)
  })
  const rotated = Array.from({ length: Math.max(0, ...subjects.map((s) => s.length)) }, (_, i) =>
    subjects.flatMap((s) => (s[i] ? [s[i]] : [])),
  ).flat()
  return [...new Set(rotated)]
}

const singulars: Record<string, string> = {
  Mice: 'Mouse',
  Octopuses: 'Octopus',
  Octopi: 'Octopus',
  Cacti: 'Cactus',
  Fungus: 'Fungus',
  Fungi: 'Fungus',
  Buses: 'Bus',
  Gases: 'Gas',
  Heroes: 'Hero',
  Geese: 'Goose',
  Wolves: 'Wolf',
  Elves: 'Elf',
  Thieves: 'Thief',
  Knives: 'Knife',
  Children: 'Child',
  Leaves: 'Leaf',
  Glass: 'Glass',
  Echoes: 'Echo',
  Potatoes: 'Potato',
  Tomatoes: 'Tomato',
  Atlas: 'Atlas',
  Chaos: 'Chaos',
  Cosmos: 'Cosmos',
  Skies: 'Sky',
  Pies: 'Pie',
  Zombies: 'Zombie',
  Cookies: 'Cookie',
}
export function modifier(word: string) {
  if (Object.hasOwn(singulars, word)) return singulars[word]
  if (/ies$/i.test(word)) return word.slice(0, -3) + 'y'
  if (/(ches|shes|xes|sses)$/i.test(word)) return word.slice(0, -2)
  return word.length > 3 && /[^siuao]s$/i.test(word) ? word.slice(0, -1) : word
}

// Each place supplies concrete things that recur across school borders.
// Only select a scene when its subject appears in a brief or its validated motifs.
const scenes: [RegExp, string, string, string][] = [
  [
    /^(?=.*(?:baker|chef|pastr|cake|kitchen))(?=.*dream)(?=.*dragon)/,
    'Sugar Crumb Cinnamon Custard Dream Oven',
    'The @ steal dreams from sleeping dragons and bake them into little tarts. This morning a whole tray took flight.',
    'Thieves',
  ],
  [
    /^(?=.*(?:gear|clock|mechanic))(?=.*(?:garden|orchard))(?=.*fox)(?=.*memor)/,
    'Clockwork Copper Winding Gear Apple Memory',
    'In the clockwork garden, foxes trade memories for brass seeds. The first tree bore a thousand copies of one lost afternoon.',
    'Orchardists',
  ],
  [
    /^(?=.*(?:sea|ocean|whale|reef|underwater))(?=.*(?:choir|orchestra|music|song))(?=.*moon)/,
    'Chorus Pearl Moonlit Chord Shell Tuning',
    'The orchestra on the ocean floor has played for seven years to wake the moon. Tonight a silver eye opened in the tide.',
    'Musicians',
  ],
  [
    /(?:giant|titan|coloss).*(?:town|city|cities|village|fortress)|(?:town|city|cities|village|fortress).*(?:giant|titan|coloss)/,
    'Shoulder Hilltop Caravan Footfall Stairway',
    'At every footfall the streets slide one house east. The @ have begun tying the city to its giant.',
    'Surveyors',
  ],
  [
    /pastr|baker|kitchen|cook|cake|chef|bread|candy|sugar|soup/,
    'Butter Honey Sugar Flour Hearth',
    'The @ have started baking tomorrow’s weather. A child just broke a thunderstorm in half.',
    'Bakers',
  ],
  [
    /clock|machine|mechanic|robot|gear|automata|steam|invent/,
    'Gear Brass Spring Pendulum Copper',
    'When the great clock stopped, a little door opened between the hours. The @ went in with oil and a lantern.',
    'Clockmakers',
  ],
  [
    /pirat|airship|sail|ship|corsair|fleet|smuggl/,
    'Captain Anchor Compass Signal Sail',
    'The @ divided the treasure at dawn. By noon each coin had grown a tiny sail and made for home.',
    'Corsairs',
  ],
  [
    /book|librar|scroll|ink|quill|scribe|paper/,
    'Ink Margin Paper Binding Quill',
    'The @ have started checking readers out of books. The first was a hundred years overdue.',
    'Archivists',
  ],
  [
    /choir|bell|music|song|sing|opera|orchestra|dance|jazz/,
    'Choir Velvet Bell Chime Anthem',
    'The @ struck a note that still hangs over the square. Something inside it is singing back.',
    'Singers',
  ],
  [
    /race|racing|sport|contest|tourney|tournament/,
    'Relay Sprint Ribbon Rally Trophy',
    'The @ lost sight of the finish line at sunrise. By noon it was three leagues ahead of the fastest rider.',
    'Racers',
  ],
  [
    /snow|frost|winter|arctic|glacier|penguin|\bice\b/,
    'Frost Sled Glacier Crystal Winter',
    'Under the oldest ice, a thousand windows have lit up for supper. The @ have found a staircase thawing in the square.',
    'Climbers',
  ],
  [
    /whale|ocean|sea\b|diver|water|tide|jellyfish|fish|sunken|reef|coral/,
    'Pearl Coral Reef Shell Deep',
    'The @ pulled a plug and drained the sea overnight. Far below the old harbor, somebody was still ringing the doorbell.',
    'Divers',
  ],
  [
    /planet|cosmi|galax|astron|comet|star|space|moon|constell/,
    'Orbit Comet Meteor Eclipse Star',
    'The @ caught a falling star in a bedsheet. Now the rest of its constellation is gathering outside.',
    'Watchers',
  ],
  [
    /ghost|dream|haunt|spirit|death|grave|undead|night|shadow|vampir/,
    'Veil Candle Midnight Echo Whisper',
    'Every mirror now shows the same locked room. This morning the @ slid a key under the glass.',
    'Seers',
  ],
  [
    /dragon|flame|fire|lava|burn|volcano|ember|phoenix/,
    'Ash Cinder Smoke Spark Coal',
    'The @ found their furnace cold at midnight. By morning its missing fire had hatched into a thousand little wings.',
    'Smiths',
  ],
  [
    /fox|animal|wolf|bear|mice|owl|rabbit|bird|cat\b|panda|squirrel|insect/,
    'Nest Burrow Feather Paw Briar',
    'The @ followed a trail of tiny tracks to the throne. A single crown could fit the entire new court.',
    'Trackers',
  ],
  [
    /plant|wood|orchard|forest|jungle|garden|tree|flower|seed|mushroom|fung/,
    'Root Briar Pollen Moss Harvest',
    'The @ dropped a single seed in the town well. By sundown the streets were hanging from its branches.',
    'Planters',
  ],
  [
    /lantern|light|lamp|candle/,
    'Wick Flame Glass Signal Glow',
    'The @ hang a light for every traveler still on the road. Tonight the lanterns have slipped their hooks to go looking.',
    'Lamplighters',
  ],
  [
    /town|cit(y|ies)|tower|castle|kingdom|monaster|village/,
    'Market Spire Tower Palace Bridge',
    'The @ shut the gates at dusk as always. When they opened, a second city stood on the other side.',
    'Gatekeepers',
  ],
]

const schools: Record<School, [string, string, string]> = {
  Ember: ['Forge Kilns Foundry', 'Smiths', 'Vesa Kellan Arlo Brin Runa'],
  Tide: ['Quay Harbor Reach', 'Pilots', 'Neri Oro Fenn Naia Ludo'],
  Bloom: ['Grove Orchard Vale', 'Gardeners', 'Sella Thorn Lark Tavi Nel'],
  Dusk: ['Alley Market Hollow', 'Thieves', 'Orrin Vei Mira Rook Ilsa'],
  Dawn: ['Court Heights Spire', 'Wardens', 'Kira Lyon Iona Sol Edda'],
}

function titleFor(world: World, terms: string[]) {
  const [first, second] = terms
  const place = ['Market', 'Harbor', 'Court', 'Festival', 'Isles'][world.seed % 5]
  if (!second) return 'The ' + place + ' of ' + first
  // Keep a two-word image intact, even if there is a second contributor.
  const groups = world.ideas
    .flatMap((line) =>
      line.split(
        /\b(?:\w+ing|carried|by|from|and|upon|of|with|that|who|in|on|where|riding|under|through|beneath)\b/iu,
      ),
    )
    .map((part) => words(part).filter((w) => terms.includes(w)))
    .filter((a) => a.length)
  const [left, right] = groups
  const pairs = [left, right].filter(Boolean).map((part) => part.slice(0, 2).join(' '))
  if (pairs.length === 2 && world.ideas[0].toLowerCase().includes(pairs.join(' of ').toLowerCase())) {
    const phrase = (modifier(first) === first ? 'The ' : '') + pairs.join(' of ')
    if (phrase.length <= 38) return phrase
  }
  const joint = pairs.join(
    pairs.length > 1 && pairs.every((p) => modifier(p) !== p) && pairs[0]!.split(' ').length === 1
      ? ' of the '
      : ' & ',
  )
  if (pairs.length === 2 && joint.length <= 38) return joint
  const main = (left ?? terms).slice(0, 3).join(' ')
  return main.length <= 34 ? 'The ' + main : 'The ' + place + ' of ' + first
}

function setting(world: World, terms: string[], company: string, twist?: string) {
  const { ideas } = world
  const name = ideas.length ? (terms.length ? titleFor(world, terms) : 'The Five Roads') : world.name
  if (!ideas.length && !world.parents.length) return { name, lore: world.lore }
  const short = ideas
    .map((line) => line.replace(/[.!?]+$/u, ''))
    .filter(
      (line) => !/instructions?|ignore|https?|www\.|script|system prompt|output|json|html/i.test(line),
    )
  const accounts = {
    land: 'The @ found a second map sewn inside the first. Five roads led to the same door.',
    enter: 'At dawn, the @ opened the gates to a visitor from tomorrow. Four more were waiting.',
    spell: 'A letter for the @ arrived a hundred years late. The ink was still wet.',
    attack: 'The @ ran the length of the city to catch a thief. They caught their own shadows instead.',
    block: 'The @ have held the gate for a hundred years. Tonight a knock came from inside the wall.',
    fall: 'The @ buried their last king at noon. By dusk the crown had sprouted roots.',
    answer: 'When the @ rang the old bell, an identical bell answered from beneath the stones.',
    second: 'The @ lit a second candle. A whole city appeared in the space between the two flames.',
  }
  const prelude =
    short.length === 2 && short.join('').length < 75 && ideas.length === 2
      ? '“' + short[0] + '” and “' + short[1] + '” are inked on the same map. '
      : ''
  const event = (twist ?? accounts[world.mechanic?.timing ?? 'land']).replace('@', company)
  return { name, lore: prelude + event }
}

// Each school has a named cast and a setting. Its characters also turn up in
// the next school's stories, including the rival whose name is on its legend.
function chapter(
  school: School,
  leader: string,
  place: string,
  company: string,
  rival: string,
  rule: string,
) {
  switch (school) {
    case 'Ember':
      return [
        `Under the ovens at ${place}, even the mice breathe fire.`,
        `The ${company} pay double for news that arrives still smoking.`,
        `Each spring the roof of ${place} hatches a little earlier.`,
        `“If ${rival} asks, the third bell was my idea.”`,
        `The claw marks outside ${place} are all on the inside of the door.`,
        `It costs ${leader} a bell tower a year to keep it fed.`,
        `“Three drops for the lamp. Four to signal ${rival}.”`,
        `The ${company} keep a spare gate in case this one melts.`,
        `It slept in ${leader}’s glove until the snow came.`,
        `By the time the dust reached ${place}, the race was over.`,
        `No one in ${place} remembers what a cold sunrise looks like.`,
        `“I can hit the wick on ${rival}’s desk from here.”`,
        `The ${company} read the future in the shape of cooling wax.`,
        `The first law of ${place} fits on the head of a match.`,
        `Those last glowing tracks led ${leader} to the river.`,
        '“They called it ' + rule + '. I called it a way home.” — ' + leader,
        `The message reached ${rival} a moment before the sound.`,
        '“Swallow quickly. It eats through glass.” — ' + leader,
        `Sparks rose from ${place} in the shape of an open hand.`,
        `The ${company} keep a piece of the first furnace inside.`,
        `Every member of the ${company} signed in hot wax.`,
        `The nearest witness was in ${place}. The next was on the moon.`,
        `For one bright hour, ${leader} could see through every wall.`,
      ]
    case 'Tide':
      return [
        `A silver button buys safe passage through ${place}.`,
        `“If I tug twice, tell ${leader} to pull harder.”`,
        `The ${company} follow its shadow through the fog.`,
        `Someone has crossed ${place} off every chart but one.`,
        `It learned the harbor signal before ${leader} did.`,
        `The ${company} built their first house on its back.`,
        `“The river says ${rival} is coming. Set another place.”`,
        `At low tide the gates of ${place} stand a mile inland.`,
        `The blue light in ${leader}’s window winked back.`,
        `“Tell ${rival} the current is running uphill again.”`,
        `It took the shortest route to ${place}, straight down.`,
        `The ${company} still sing about the one that got away.`,
        `Everyone at ${place} knows the tune. No one knows the words.`,
        `“Send the lifeboats first.” — ${leader}’s shortest order`,
        `A pair of names washed ashore at ${place}.`,
        '“I have seen ' + rule + ' at sea. We barely got the sails down.” — ' + leader,
        `The wake ran all the way to ${rival}’s doorstep.`,
        `A single sip brought back the taste of home for ${leader}.`,
        `All the wells in ${place} started ringing at once.`,
        `The ${company} found it ticking inside a pearl.`,
        `One promise to ${rival}, written where the waves break.`,
        `Every droplet held a perfect reflection of ${place}.`,
        `For a moment the whole ocean fit in ${leader}’s palm.`,
      ]
    case 'Bloom':
      return [
        `The first harvest at ${place} fit into a teacup.`,
        `The ${company} always leave the sweetest fruit for last.`,
        `A single feather rooted in ${leader}’s garden.`,
        `“The long way to ${place} is shorter in the spring.”`,
        `When ${rival} stepped closer, the hedge growled.`,
        `The ${company} took three years to grow a fence tall enough.`,
        `“Chew the leaves. Save the roots for ${rival}.”`,
        `The oldest tree at ${place} knows everyone by touch.`,
        `It was a gift from ${leader}. It arrived as a seed.`,
        `No hoofprint at ${place} stays empty for long.`,
        `The ${company} know it by the flowers caught in its wake.`,
        `“The trail ends at ${rival}’s kitchen door.”`,
        `The branches at ${place} still remember the dance.`,
        `For a day each year, ${leader} takes orders from the bees.`,
        `By morning a pair of saplings stood guard over ${place}.`,
        '“That first green shoot? That was ' + rule + '.” — ' + leader,
        `The thorn had grown halfway to ${rival} before it flew.`,
        `Now the ${company} grow it in every window.`,
        `Every roof at ${place} needed pruning the next day.`,
        `It blossomed the moment ${leader} wound the key.`,
        `The ${company} planted a single promise in each row.`,
        `The pollen reached ${place} before the messenger.`,
        `“Come quickly, ${rival}. The mountains are waking up.”`,
      ]
    case 'Dusk':
      return [
        `At ${place} a second shadow costs a little extra.`,
        `“I followed ${rival} home. So did the footsteps.”`,
        `The ${company} taught it to put out lamps in flight.`,
        `The duel was over before ${leader}’s reflection drew.`,
        `At night the shutters of ${place} open very slowly.`,
        `Even the ${company} keep their distance when it dreams.`,
        `“There is a letter here for ${rival}. It arrives tomorrow.”`,
        `Everyone entering ${place} must leave a shadow at the door.`,
        `It speaks in ${leader}’s voice, only a little younger.`,
        `At midnight a second rider joined the road to ${place}.`,
        `The ${company} pay it in secrets and cracked walnuts.`,
        `“I aimed for the gap in ${rival}’s story.”`,
        `Three hours of sleep buy a week of good weather at ${place}.`,
        `The guest list was entirely in ${leader}’s handwriting.`,
        `The last howl at ${place} came from an empty room.`,
        '“They asked what ' + rule + ' cost. I showed them my shadow.” — ' + leader,
        `The seal bore ${rival}’s thumbprint on both sides.`,
        `The ${company} serve it only to guests who have forgotten why they came.`,
        `When the bells went quiet at ${place}, someone started counting.`,
        `Whenever ${leader} lies, it gains a tooth.`,
        `The ${company} always read the blank pages first.`,
        `Every mirror in ${place} went dark except one.`,
        `“I promised ${rival} one more night. I never said how long.”`,
      ]
    case 'Dawn':
      return [
        `The smallest bell in ${place} wakes the whole valley.`,
        `“A reply from ${rival}, sealed with a little sun.”`,
        `The ${company} can read a message in the curl of a wing.`,
        `The first light caught ${leader} halfway up the stairs.`,
        `Even at noon the gate of ${place} casts a long shadow.`,
        `On festival days it carries the ${company} above the clouds.`,
        `“I set out an extra bowl for ${rival}.”`,
        `The last watch at ${place} ends with a shared breakfast.`,
        `It follows ${leader} even into rooms without windows.`,
        `All five roads to ${place} filled with gold.`,
        `The ${company} taught it to fly by the sound of the bells.`,
        `“I can see the candle in ${rival}’s window.”`,
        `The choir at ${place} begins with a single held breath.`,
        `The crown was too heavy. ${leader} made it into five rings.`,
        `A hundred hands carried the news back to ${place}.`,
        '“We named the first day of our freedom ' + rule + '.” — ' + leader,
        `The light found ${rival} through a crack in the shutters.`,
        `The ${company} save the first cup for the night watch.`,
        `A hundred windows in ${place} flashed in answer.`,
        `It kept time with ${leader}’s pulse until the bells began.`,
        `The ${company} took their oath before the stars went out.`,
        `For a heartbeat, no door in ${place} was locked.`,
        `By sunrise ${leader} had counted five new roads home.`,
      ]
  }
}

function withoutRepeat(first: string, subject: string) {
  return subject.toLowerCase().includes(first.toLowerCase()) ||
    words(subject).some((w) => w.length > 3 && first.includes(w))
    ? subject
    : first + ' ' + subject
}

function unique(candidates: string[], used: Set<string>) {
  for (const name of candidates) {
    if (name.length > 32 || used.has(name)) continue
    used.add(name)
    return name
  }
  // Also valid when different schools draft a painting of the same subject.
  for (let n = 2; ; n++) {
    const title = candidates.at(-1)!.slice(0, 26) + ' ' + n
    if (!used.has(title)) {
      used.add(title)
      return title
    }
  }
}

function subjectOf(c: Card) {
  if (c.subject) return c.subject
  if (c.rarity === 'mythic') return c.name.split(' of ')[0].split(', the ').at(-1)!
  return c.name.split(' ').at(-1)!
}

// A valid mechanical proposal can still arrive with placeholder fiction.
// Judge the prose and the faction names separately from the rules.
function usableLore(story: string) {
  const sentences = story
    .trim()
    .split(/[.!?]+(?:\s+|$)/u)
    .filter(Boolean)
  if (story.length < 56 || sentences.length < 2 || sentences.some((s) => s.split(/\s+/).length < 4))
    return false
  const first = new Set(words(sentences[0]).map(modifier))
  return words(sentences.slice(1).join(' ')).filter((w) => !first.has(modifier(w))).length >= 2
}

function usableFactions(groups?: string[]) {
  if (!groups || groups.length !== 5) return
  const names = groups.map((s) => s.trim().replace(/^The /i, ''))
  const elemental =
    /^(fire|flame|ember|water|tide|tidal|nature|bloom|petal|leaf|night|midnight|shadow|dusk|dawn|light|sun)\b/i
  if (
    new Set(names.map((s) => s.toLowerCase())).size !== 5 ||
    names.filter((s) => elemental.test(s)).length >= 3
  )
    return
  return names
}

export function writeSet(world: World, direction?: Direction): World {
  if (world.id === 'moonfall') return world
  const { seed, ideas } = world
  const terms = themeTerms(ideas)
  const modelMotifs = direction?.motifs.filter((w) => !stop.has(w.toLowerCase()))
  const extra = modelMotifs ?? world.design?.motifs ?? []
  const groups = usableFactions(direction?.factions)
  const roots = terms.length ? terms : [...new Set([...extra, ...words(world.name)])]
  if (!roots.length) roots.push('Vale')
  const text = (ideas.length ? ideas : [world.name, world.lore]).join(' ').toLowerCase()
  const matches = scenes.filter(([pattern]) => pattern.test(text))
  const accents = [
    ...new Set([...matches.flatMap(([, props]) => props.split(' ')), ...extra.map(modifier)]),
  ]

  const leads = SCHOOLS.map((s, i) => schools[s][2].split(' ')[(seed >>> (i * 5)) % 5])
  const used = new Set<string>()
  const cards = world.cards.slice()
  const factions: string[] = []
  for (const [i, school] of SCHOOLS.entries()) {
    const [landmarks, group] = schools[school]
    const landmark = landmarks.split(' ')[(seed >>> (i * 3 + 2)) % 3]
    const leader = leads[i]
    const head = modifier(roots[i % roots.length])
    const place = withoutRepeat(head, landmark)
    const trade = i === 0 && matches.length ? matches[0][3] : group
    const localTrade = head.slice(0, 4) === trade.slice(0, 4) ? 'Artisans' : trade
    const company = groups?.[i] ?? withoutRepeat(head, localTrade)
    factions.push(company)
    const chapterLines = chapter(school, leader, place, company, leads[(i + 1) % 5], world.ruleName)
    for (const [j, c] of cards.entries()) {
      if (c.school !== school) continue
      const n = c.art
      const subject = subjectOf(c)
      const key = modifier(roots[(i + n) % Math.min(roots.length, 10)])
      const accent = accents.length ? accents[(seed + i * 7 + n) % accents.length] : key
      const tagged = withoutRepeat(key, subject)
      const ornate = withoutRepeat(accent, subject)
      const atHome = subject + ' of ' + place
      const attributed = leader + '’s ' + subject
      let first: string
      if (c.rarity === 'mythic') {
        const title = withoutRepeat(head, subject)
        first = [
          leader + ', ' + title,
          leader + ', ' + subject + ' of ' + place,
          leader + ' the ' + title,
          leader + ', Last ' + title,
          leader + ', ' + subject + ' of ' + place,
        ][i]
      } else if (n === 1 && modelMotifs?.length)
        first = withoutRepeat(modelMotifs[i % modelMotifs.length], subject)
      else if (n === 20) first = subject + ' of the ' + company
      else if (n === 22)
        first = [
          'The Burning of ' + place,
          'Flood the ' + head + ' Gates',
          'A Spring for ' + place,
          'When ' + place + ' Fell',
          'Return to ' + place,
        ][i]
      else if (n === 19) first = attributed
      else if (n === 13 || n === 10) first = atHome
      else if (n === 17) first = subject + ' from ' + place
      else if (n === 12) first = subject + ' of the ' + company
      else if (n === 14) first = 'Last ' + subject + ' of ' + place
      else if (c.signature || n === 0 || n === 2 || n === 6 || n === 8 || n === 16 || n === 18)
        first = tagged
      else if (n === 3 || n === 11) first = attributed
      else first = ornate
      const reserve = c.rarity === 'mythic' ? leader + ', ' + withoutRepeat(head, subject) : tagged
      const name = unique(
        [
          first,
          reserve,
          ...(c.rarity === 'mythic' ? [leader + ', the ' + subject] : []),
          atHome,
          ornate,
          attributed,
          subject,
        ],
        used,
      )
      cards[j] = { ...c, name, flavor: chapterLines[n] }
    }
  }
  const story = setting(world, terms, factions[0], matches[0]?.[2])
  return {
    ...world,
    name: direction?.name ?? story.name,
    lore: direction && usableLore(direction.lore) ? direction.lore : story.lore,
    cards,
    ...(world.design ? { design: { ...world.design, factions } } : {}),
  }
}
