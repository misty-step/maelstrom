// Deal every starting point once before shuffling another deck.
export const inspirations = [
  'The last well on a ruined planet is guarded by a society of librarians. Raiders want the map hidden in its depths.',
  'An archipelago of floating gardens drifts apart each night. Rival gardeners race to stitch the islands together with roots.',
  'The moon has gone missing. Every owl in the capital has a different alibi.',
  'A travelling opera company stages duels that rewrite the history of the losing city.',
  'The debts of the dead have come due. A guild of undertakers has six hours to steal the imperial treasury.',
  'A salt desert where the skeletons of ancient ships set sail whenever it rains.',
  'There is a second city inside every mirror. Tonight the reflections are holding elections.',
  'Pilgrims climb the spine of a sleeping giant. The higher they climb, the younger they grow.',
  'A deep-sea monastery raises a choir of whales to hold back winter. One of the whales starts singing a different song.',
  'The last city on wheels races the sunrise across a planet of glass.',
  'In a kingdom where memories are currency, a band of thieves has stolen an entire summer.',
  'Retired heroes run competing inns at the entrance to a bottomless dungeon. Their guests keep bringing trouble upstairs.',
  'A comet orchard blooms once a century. Harvesters in silk wings compete for fruit hot enough to hatch a star.',
  'An endless banquet turns guests into the creatures on their family crests.',
  'Giant beetles haul whole towns across a canopy of rope bridges. Something is cutting the ropes.',
  'The emperor is a swarm of bees, and two rival queens have just been born.',
  'A city of paper is preparing for its first rainstorm in a thousand years.',
  'An abandoned observatory receives a distress call from a constellation that no longer exists.',
  'Ghost pirates race pearl divers to the bottom of a sea that drains away at noon.',
  'An orchestra of clockmakers tunes the seasons. Rebels have stolen the instrument that ends winter.',
  'A mountain village carves guardian spirits from ice. The glacier is melting, and the spirits want to leave.',
  'The ancient gods are buried under a train station. Every new tunnel wakes another one.',
  'A scrapyard on the edge of a black hole. Crews dive for lost inventions before time catches up with them.',
  'A carnival buys your shadow for a night. At dawn, none of the shadows want to go home.',
  'A coven of lighthouse keepers guides lost planets into orbit around a dying star.',
  'The forest is moving south. Castle walls, cathedrals and armies are caught in its roots.',
  'Five masked families gather for a wedding on a volcano. Both brides have vanished into the crater.',
  'In a city of canals, glassblowers trap storms in bottles and smugglers set them free.',
  'A nation of tiny knights lives in the armour of a single wandering champion.',
  'A rebellion in a museum where the exhibits remember exactly who stole them.',
  'A lake reflects the future. Fishing villages on opposite shores see different endings.',
  'The first expedition into a living labyrinth returns with a baby maze.',
  'The stars are dragon eggs. Tonight the shells begin to crack.',
  'A convoy of bakers crosses a frozen sea to deliver the last living flame.',
  'In the court of the river king, every lie becomes a fish. The hall is filling up.',
  'A rescue mission to a flooded space station where coral grows into copies of the crew.',
  'The sky is stitched from cloth. A guild of acrobats guards the last needle as the seams unravel.',
  'Lunar prospectors find an underground forest lit by the dreams of hibernating machines.',
  'A castle moves one room to a different kingdom every midnight. Its kitchens have just crossed enemy lines.',
  'Racing snails carry rival cities up a colossal sunflower before it turns to face the sun.',
  'A silent order of monks keeps a sleeping sea monster calm. A marching band arrives for the festival.',
  'Desert merchants trade in bottled distances. A thief has stolen the road home.',
  'A jungle of carnivorous flowers competes to hire the best hummingbird mercenaries.',
  'A drowned capital rises for one hour each year. Everyone inside believes only a minute has passed.',
  'The royal family has turned to stained glass. Each sunrise reveals a new suspect.',
  'An academy of cartographers discovers that erasing a road from a map strands everyone travelling on it.',
  'Pastoral robots tend herds of thunderstorms. Lightning rustlers are coming over the ridge.',
  'Three rival crews salvage treasure from a ghost ship too large to fit in the ocean.',
  'A winter festival inside a giant lantern. The flame has started granting wishes with terrible precision.',
  'The constellations are on strike. Sailors follow the lights of a mysterious underwater city instead.',
  'An avalanche uncovers a village of living porcelain. Its residents are terrified of music.',
  'A desert kingdom summons rain by racing wind-powered chariots around the bones of an ancient god.',
  'A library at the end of the world is burning. The characters are fleeing their books.',
  'A kingdom of moss and mushrooms grows in the footprints of a forgotten army.',
  'Couriers on giant kingfishers deliver secret messages between waterfall cities at war.',
  'A thief steals the colour red from a city of painters. The only clue is a trail of scarlet feathers.',
  'A choir of stone statues sings a new island into existence. Every verse brings a different inhabitant.',
  'Shipwrights build arks from the bones of dragons to survive a flood of stars.',
  'A village wakes inside an enormous hourglass. The sand is falling upward.',
  'The last garden on a barren moon has decided to choose its own ruler.',
  'A travelling circus discovers that every audience is the same crowd, one year older at each performance.',
  'Mines beneath a desert uncover a freshwater sea. Two nomad clans and a city of blind eels claim it.',
  'A post office delivers letters from alternate lives. Yesterday a letter arrived addressed to the whole town.',
  'Glass foxes steal sparks from a city of sleeping furnaces to light a path through the longest night.',
]

export function suggestionDeck() {
  let bag: string[] = []
  return (current: string) => {
    if (!bag.length) bag = [...inspirations]
    const at = Math.floor(Math.random() * bag.length)
    if (bag[at] === current && bag.length === 1) {
      bag = inspirations.filter((s) => s !== current)
      return bag.splice(Math.floor(Math.random() * bag.length), 1)[0]
    }
    return bag.splice(bag[at] === current ? (at + 1) % bag.length : at, 1)[0]
  }
}
