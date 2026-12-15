import type { CardDef, Color, Effect, ManaProduction, TokenDef, TriggeredAbility } from './types'
import {
  BASIC_LANDS,
  activated,
  artifact,
  cost,
  creature,
  cycling,
  defineCard,
  enchantment,
  instant,
  kicker,
  kw,
  land,
  mana,
  sorcery,
  spell,
  staticAbility,
  token,
  trigger,
} from './cards'

const SET = 'firstlight'

const saproling: TokenDef = token('Saproling', ['G'], ['creature'], ['Saproling'], 1, 1)

function emberwake(): TriggeredAbility {
  return trigger(
    { event: 'attacks', subject: 'self' },
    [{ kind: 'damage', amount: 1, target: { kind: 'opponent' } }],
    { keyword: 'Emberwake' },
  )
}

function bloomwarden(): TriggeredAbility {
  return trigger(
    { event: 'enters', subject: 'self' },
    [{ kind: 'createToken', token: saproling }],
    {
      keyword: 'Bloom',
      condition: {
        kind: 'control',
        filter: { types: ['land'], subtypes: ['Forest'], controller: 'you' },
        min: 1,
      },
    },
  )
}

function tidecall(): TriggeredAbility {
  return trigger(
    { event: 'attacks', subject: 'self' },
    [{ kind: 'tap', target: { kind: 'creature', filter: { controller: 'opponent' } } }],
    {
      keyword: 'Tidecall',
      condition: {
        kind: 'control',
        filter: { types: ['land'], subtypes: ['Island'], controller: 'you' },
        min: 1,
      },
    },
  )
}

function prowess(): TriggeredAbility {
  return trigger(
    { event: 'casts', subject: 'you', filter: { noncreature: true } },
    [{ kind: 'pump', target: { kind: 'self' }, power: 1, toughness: 1, duration: 'endOfTurn' }],
    { keyword: 'Prowess' },
  )
}

export const SAMPLE_CARDS: CardDef[] = [
  // White
  creature({
    id: 'sunlit-sentry',
    name: 'Sunlit Sentry',
    set: SET,
    colors: ['W'],
    cost: cost(1, 'W'),
    subtypes: ['Human', 'Soldier'],
    power: 2,
    toughness: 2,
    abilities: [kw('vigilance')],
    flavor: 'She keeps the dawn watch, and the dawn keeps her.',
  }),
  creature({
    id: 'dawn-cleric',
    name: 'Dawn Cleric',
    set: SET,
    colors: ['W'],
    cost: cost(2, 'W'),
    subtypes: ['Human', 'Cleric'],
    power: 2,
    toughness: 3,
    abilities: [
      kw('lifelink'),
      trigger({ event: 'enters', subject: 'self' }, [{ kind: 'gainLife', amount: 2 }]),
    ],
  }),
  creature({
    id: 'skyward-griffin',
    name: 'Skyward Griffin',
    set: SET,
    colors: ['W'],
    cost: cost(3, 'W'),
    subtypes: ['Griffin'],
    power: 3,
    toughness: 3,
    abilities: [kw('flying')],
  }),
  instant({
    id: 'healing-salve',
    name: 'Healing Salve',
    set: SET,
    colors: ['W'],
    cost: cost(0, 'W'),
    abilities: [spell([], [{ kind: 'gainLife', amount: 3 }])],
  }),
  enchantment({
    id: 'blessed-armor',
    name: 'Blessed Armor',
    set: SET,
    colors: ['W'],
    cost: cost(1, 'W'),
    subtypes: ['Aura'],
    abilities: [
      staticAbility({ kind: 'pump', filter: { types: ['creature'], controller: 'you' }, power: 0, toughness: 1 }),
    ],
  }),
  sorcery({
    id: 'divine-light',
    name: 'Divine Light',
    set: SET,
    colors: ['W'],
    cost: cost(2, 'W'),
    abilities: [spell([], [{ kind: 'gainLife', amount: 5 }])],
  }),

  // Blue
  creature({
    id: 'tide-acolyte',
    name: 'Tide Acolyte',
    set: SET,
    colors: ['U'],
    cost: cost(1, 'U'),
    subtypes: ['Merfolk', 'Wizard'],
    power: 1,
    toughness: 3,
    abilities: [prowess()],
  }),
  creature({
    id: 'cloud-drake',
    name: 'Cloud Drake',
    set: SET,
    colors: ['U'],
    cost: cost(3, 'U'),
    subtypes: ['Drake'],
    power: 2,
    toughness: 3,
    abilities: [kw('flying')],
  }),
  instant({
    id: 'counterspell',
    name: 'Counterspell',
    set: SET,
    colors: ['U'],
    cost: cost(0, 'U', 'U'),
    abilities: [spell([{ kind: 'spell' }], [{ kind: 'counterSpell', target: { kind: 'spell' } }])],
  }),
  sorcery({
    id: 'divination',
    name: 'Divination',
    set: SET,
    colors: ['U'],
    cost: cost(2, 'U'),
    abilities: [spell([], [{ kind: 'draw', amount: 2 }])],
  }),
  instant({
    id: 'unsummon',
    name: 'Unsummon',
    set: SET,
    colors: ['U'],
    cost: cost(0, 'U'),
    abilities: [spell([{ kind: 'creature' }], [{ kind: 'returnToHand', target: { kind: 'creature' } }])],
  }),
  creature({
    id: 'tidecaller',
    name: 'Tidecaller',
    set: SET,
    colors: ['U'],
    cost: cost(2, 'U'),
    subtypes: ['Merfolk', 'Wizard'],
    power: 2,
    toughness: 2,
    abilities: [tidecall()],
    mechanics: ['tidecall'],
  }),

  // Black
  creature({
    id: 'grave-stalker',
    name: 'Grave Stalker',
    set: SET,
    colors: ['B'],
    cost: cost(1, 'B'),
    subtypes: ['Zombie'],
    power: 2,
    toughness: 1,
    abilities: [kw('menace')],
  }),
  creature({
    id: 'blood-acolyte',
    name: 'Blood Acolyte',
    set: SET,
    colors: ['B'],
    cost: cost(2, 'B'),
    subtypes: ['Vampire', 'Cleric'],
    power: 2,
    toughness: 2,
    abilities: [kw('deathtouch')],
  }),
  instant({
    id: 'murder',
    name: 'Murder',
    set: SET,
    colors: ['B'],
    cost: cost(1, 'B', 'B'),
    abilities: [spell([{ kind: 'creature' }], [{ kind: 'destroy', target: { kind: 'creature' } }])],
  }),
  sorcery({
    id: 'sign-in-blood',
    name: 'Sign in Blood',
    set: SET,
    colors: ['B'],
    cost: cost(0, 'B', 'B'),
    abilities: [spell([], [{ kind: 'draw', amount: 2 }, { kind: 'loseLife', amount: 2 }])],
  }),
  enchantment({
    id: 'crypt-feast',
    name: 'Crypt Feast',
    set: SET,
    colors: ['B'],
    cost: cost(2, 'B'),
    abilities: [
      trigger({ event: 'dies', subject: 'creature' }, [{ kind: 'gainLife', amount: 1 }], { keyword: 'Crypt Feast' }),
    ],
  }),

  // Red
  creature({
    id: 'ember-imp',
    name: 'Ember Imp',
    set: SET,
    colors: ['R'],
    cost: cost(0, 'R'),
    subtypes: ['Imp'],
    power: 2,
    toughness: 1,
    abilities: [kw('haste')],
  }),
  creature({
    id: 'cinder-warrior',
    name: 'Cinder Warrior',
    set: SET,
    colors: ['R'],
    cost: cost(1, 'R'),
    subtypes: ['Human', 'Warrior'],
    power: 2,
    toughness: 2,
    abilities: [kw('firstStrike')],
  }),
  instant({
    id: 'shock',
    name: 'Shock',
    set: SET,
    colors: ['R'],
    cost: cost(0, 'R'),
    abilities: [spell([{ kind: 'any' }], [{ kind: 'damage', amount: 2, target: { kind: 'any' } }])],
  }),
  sorcery({
    id: 'flame-slash',
    name: 'Flame Slash',
    set: SET,
    colors: ['R'],
    cost: cost(1, 'R'),
    abilities: [spell([{ kind: 'creature' }], [{ kind: 'damage', amount: 4, target: { kind: 'creature' } }])],
  }),
  creature({
    id: 'raid-captain',
    name: 'Raid Captain',
    set: SET,
    colors: ['R'],
    cost: cost(2, 'R'),
    subtypes: ['Goblin', 'Warrior'],
    power: 3,
    toughness: 2,
    abilities: [kw('trample'), emberwake()],
    mechanics: ['emberwake'],
  }),

  // Green
  creature({
    id: 'elvish-scout',
    name: 'Elvish Scout',
    set: SET,
    colors: ['G'],
    cost: cost(0, 'G'),
    subtypes: ['Elf', 'Scout'],
    power: 1,
    toughness: 1,
    abilities: [kw('reach')],
  }),
  creature({
    id: 'rootbound-giant',
    name: 'Rootbound Giant',
    set: SET,
    colors: ['G'],
    cost: cost(3, 'G'),
    subtypes: ['Giant'],
    power: 4,
    toughness: 4,
    abilities: [kw('trample')],
  }),
  instant({
    id: 'giant-growth',
    name: 'Giant Growth',
    set: SET,
    colors: ['G'],
    cost: cost(0, 'G'),
    abilities: [
      spell(
        [{ kind: 'creature', filter: { controller: 'you' } }],
        [{ kind: 'pump', target: { kind: 'creature', filter: { controller: 'you' } }, power: 3, toughness: 3, duration: 'endOfTurn' }],
      ),
    ],
  }),
  sorcery({
    id: 'prey-upon',
    name: 'Prey Upon',
    set: SET,
    colors: ['G'],
    cost: cost(0, 'G'),
    abilities: [
      spell(
        [
          { kind: 'creature', filter: { controller: 'you' } },
          { kind: 'creature', filter: { controller: 'opponent' } },
        ],
        [
          {
            kind: 'fight',
            target: { kind: 'creature', filter: { controller: 'you' } },
            target2: { kind: 'creature', filter: { controller: 'opponent' } },
          },
        ],
      ),
    ],
  }),
  creature({
    id: 'bloomwarden',
    name: 'Bloomwarden',
    set: SET,
    colors: ['G'],
    cost: cost(2, 'G'),
    subtypes: ['Elf', 'Druid'],
    power: 2,
    toughness: 2,
    abilities: [bloomwarden()],
    mechanics: ['bloom'],
  }),
  enchantment({
    id: 'wild-growth',
    name: 'Wild Growth',
    set: SET,
    colors: ['G'],
    cost: cost(1, 'G'),
    abilities: [
      trigger(
        { event: 'enters', subject: 'land', filter: { types: ['land'], controller: 'you' } },
        [{ kind: 'gainLife', amount: 1 }],
        { keyword: 'Wild Growth' },
      ),
    ],
  }),

  // Artifacts
  artifact({
    id: 'arcane-signet',
    name: 'Arcane Signet',
    set: SET,
    cost: cost(2),
    abilities: [mana({ any: true })],
  }),
  artifact({
    id: 'wardens-shield',
    name: 'Warden’s Shield',
    set: SET,
    cost: cost(2),
    abilities: [
      staticAbility({ kind: 'pump', filter: { types: ['creature'], controller: 'you' }, power: 0, toughness: 1 }),
    ],
  }),

  // Nonbasic lands
  land('Tranquil Cove', ['Plains', 'Island'], { anyOf: ['W', 'U'] }, { entersTapped: true, identity: ['W', 'U'] }),
  land('Cinder Marsh', ['Swamp', 'Mountain'], { anyOf: ['B', 'R'] }, { entersTapped: true, identity: ['B', 'R'] }),
  land('Thornwood Glade', ['Forest', 'Island'], { anyOf: ['G', 'U'] }, { entersTapped: true, identity: ['G', 'U'] }),
  land('Sunbaked Canyon', ['Mountain', 'Plains'], { anyOf: ['R', 'W'] }, { entersTapped: true, identity: ['R', 'W'] }),
  land('Dismal Backwater', ['Swamp', 'Island'], { anyOf: ['B', 'U'] }, { entersTapped: true, identity: ['B', 'U'] }),
]

export const SAMPLE_SET = {
  id: SET,
  name: 'Firstlight',
  lore: 'The first light after the long night fell on a valley where every color kept one promise.',
  cards: SAMPLE_CARDS,
  basicLands: BASIC_LANDS,
}
