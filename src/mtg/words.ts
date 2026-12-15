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
        .filter((word) => word.length <= 17 && (word.length >= 3 || /[^a-z]/.test(word)) && !stop.has(word))
        .map((word) => word[0].toUpperCase() + word.slice(1)),
    ),
  ]
}

export function themeTerms(ideas: string[]): string[] {
  const subjects = ideas.map((idea) => {
    const terms = words(idea)
    const concrete = terms.filter(
      (word) =>
        !(/ing$/i.test(word) && !/^(king|ring|spring|wing|lightning)$/i.test(word)) &&
        !/^(tiny|wild|little|big|small|enormous|brave|tall|ancient|old|far|long|their|full|against|wear|hold|find|lose|chase|stole|fighting|live|lives|has|his|her|from|swallowed|steal|ride|stands?|takes?|makes?|made|survives?|fall|sleeps?|fly|they|where|wants?|let|lets|something|walk|walks|used|have|growing)$/i.test(
          word,
        ),
    )
    return concrete.length ? concrete : terms.slice(0, 1)
  })
  const rotated = Array.from({ length: Math.max(0, ...subjects.map((subject) => subject.length)) }, (_, index) =>
    subjects.flatMap((subject) => (subject[index] ? [subject[index]] : [])),
  ).flat()
  return [...new Set(rotated)]
}

const singulars: Record<string, string> = {
  Mice: 'Mouse',
  Geese: 'Goose',
  Wolves: 'Wolf',
  Elves: 'Elf',
  Thieves: 'Thief',
  Knives: 'Knife',
  Children: 'Child',
  Leaves: 'Leaf',
  Glass: 'Glass',
  Echoes: 'Echo',
  Heroes: 'Hero',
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
