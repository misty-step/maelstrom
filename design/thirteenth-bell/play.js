const app = document.querySelector('#app'),
  popup = document.querySelector('dialog'),
  nav = document.querySelector('#nav')
const ids = Object.keys(schools)
const glyphs = {
  E: '<path d="M13 1C15 10 1 10 5 19c3 6 13 5 15-2 1-5-2-9-3-10 .5 3-1 4-2 4C17 5 13 1 13 1Zm0 12c-1 4-5 5-2 8 5 0 5-4 2-8Z" fill-rule="evenodd"/>',
  T: '<path d="M12 1Q4 10 4 15a8 8 0 0016 0Q20 10 12 1Zm-5 12q0 6 6 6c-3 3-8-1-6-6Z" fill-rule="evenodd"/>',
  B: '<path d="M3 19Q1 7 21 3Q22 23 6 20L17 8 3 19Z"/>',
  D: '<path d="M19 3A10 10 0 1019 21Q5 12 19 3ZM18 8l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"/>',
  A: '<circle cx="12" cy="12" r="5"/><path d="M12 0v5m0 14v5M0 12h5m14 0h5M4 4l3 3m10 10 3 3M4 20l3-3M17 7l3-3" stroke="currentColor" stroke-width="2.5"/>',
}
const guide = {
  Carry:
    'As you declare this creature as an attacker, you may tap a different untapped creature you control that is not attacking or already riding. It rides this carrier until combat ends. Even a newly played creature can ride. One passenger per carrier.',
  Ride: 'A passenger rides when it joins a carrier. It stays on the field, can be targeted, and deals no combat damage. If an effect moves it to a new carrier it rides again.',
  Cross:
    'A carrier crosses when it deals combat damage to a player while carrying a passenger. The passenger at the time of damage gets the benefits. An unaccompanied attacker cannot cross.',
  Detach:
    'Leaving combat, losing either creature or detaching the passenger ends the pairing. It does not untap the passenger or reverse a resolved effect.',

  'Bottle N':
    'Create N Hours. An Hour is a single-use artifact. As your first main phase starts, sacrifice all your Hours together. Each pays 1 generic mana during that phase. Unused mana expires before combat.',
  Crack:
    'Sacrifice one Hour to activate the printed effect whenever you can respond, even on another player’s turn. Each such ability is usable once per turn. An Hour sacrificed this way can’t pay for tomorrow’s spell.',
  Break:
    'Any time you sacrifice an Hour, you break it. Destroying or returning it to hand does not count. Several at sunrise form a single event.',
  'Second spell':
    'Count spells you cast this turn, including a countered spell. Lands, abilities and copies placed on the stack don’t count. Each player counts separately. Start from zero each turn.',
  'Bequeath N':
    'When this creature dies, put N permanent +1/+1 counters on another target creature you control. Choose it when you put the trigger on the stack. If that creature leaves, the gift is lost.',
  Moth: 'A 1/1 creature token with Flying. Tokens die normally, then cease to exist. A token returned to hand disappears without dying.',
  Porter: 'A 2/2 creature token. It can attack, block, receive counters or pay a sacrifice cost.',
  Ambush:
    'You can cast this whenever you can cast an instant, including before blocks on an opposing turn. Entering after blocks is too late to block.',
  Flying: 'Only creatures with Flying or Reach can block this.',
  Reach: 'Can block flying creatures.',
  Haste: 'May attack and pay tap costs the turn it enters.',
  Vigilance: 'Attacking leaves this creature untapped.',
  Menace: 'Must be blocked by at least two creatures, or go unblocked.',
  Trample:
    'Assign lethal damage to each blocker before assigning excess to the defending player. If all blockers leave, all damage may go through.',
  Venom:
    'Any positive damage this deals to a creature is lethal. One point counts as lethal for assignment. Prevented damage does nothing.',
  Lifesteal:
    'Its controller gains life equal to the damage it actually deals. Prevented damage earns nothing.',
  Shield:
    'Prevent the next damage event to this creature, then remove Shield. Shield doesn’t stop destruction or loss of toughness. A second Shield does not stack.',
  'Double strike':
    'Deal damage in an early combat step and again in the regular one if still in combat. A dead blocker stays gone. Without Trample, a blocked attacker stays blocked.',
  Mill: 'Move that many cards from the top of your deck to your graveyard. If fewer remain, move all of them.',
  Fight:
    'The two creatures simultaneously deal their power to each other outside combat. Flying and Double strike don’t help. Venom and Lifesteal apply.',
  Tap: 'Turn a ready card sideways. It can’t pay another tap cost or be declared as a blocker until it untaps. A new creature needs Haste to pay a tap cost right away.',
  'Counter a spell':
    'Remove the spell from the stack without resolving it. Its costs stay spent. This is different from a +1/+1 counter, which marks a lasting stat increase.',
  'Mana value':
    'The total of the number and all school symbols printed in the cost. Discounts and Hour payments never change that number.',
}
const tactics = [
  {
    title: 'Spend the last Hour?',
    line: 'The cost of winning a fight',
    board: ['Kiln Runner', 'Hour', 'Furnace Diver', 'Redglass Leviathan'],
    setup:
      'Your 2/2 Kiln Runner attacks into their 3/2 Furnace Diver. They block. You have one Hour, five lands including Ember, a known nonland on top, and Redglass Leviathan in hand. Neither player has another trick.',
    branches: [
      [
        'Crack it now',
        'Two damage gets through',
        'Runner becomes 4/2 with Trample. Assign 2 to the Diver and the remaining 2 to your rival. Both creatures die. With five lands next turn the Leviathan is stranded. If your rival was on 2 life, this ended the game.',
      ],
      [
        'Let them trade',
        'A 5/5 next turn',
        'Both die. Your Hour breaks as the next first main phase begins. Five lands plus one Hour cast the Leviathan. Spending that Hour unlocks 2 damage to a creature. If it’s alone, it has to target itself.',
      ],
    ],
    twist:
      'If your rival has 2 life, crack it. If they have 12 and another threat on the board, which resource matters more?',
  },
  {
    title: 'Who inherits?',
    line: 'Costs, triggers and removal',
    board: ['Seed-Money Mouse', 'Bridgevine Stag', 'The Buyback', 'Cut the Thread'],
    setup:
      'Your Mouse has a +1/+1 counter, making it 2/2. You also have a 3/2 Stag. Your rival casts Cut the Thread on your Mouse. You have The Buyback and two open mana including Dusk. Only these creatures are in play.',
    branches: [
      [
        'Sell the Mouse',
        'Two cards and a 4/3 Stag',
        'Pay for The Buyback by sacrificing the Mouse. Its Bequeath 1 trigger goes above The Buyback and targets the Stag. The Stag grows, you draw two, then Cut the Thread loses its only target. The sacrifice was a cost. Your rival could answer the gift but couldn’t undo the payment.',
      ],
      [
        'Sell the Stag',
        'Two cards and an empty field',
        'The Stag’s Bequeath 1 makes the Mouse 3/3. You draw two. A creature has now died this turn, so Cut the Thread gives the Mouse −4/−4. It dies with nobody to inherit.',
      ],
      [
        'Keep The Buyback',
        'A trade of one card each',
        'Cut the Thread gives the Mouse −2/−2. It dies, its gift makes the Stag 4/3 and you save two mana. You still have The Buyback for another removal spell.',
      ],
    ],
    twist: [
      'A spell with no legal target left cannot undo an earlier sacrifice.',
      'The 3/3 Mouse could have survived −2/−2. The Stag’s death powered the very spell you hoped to beat.',
      'The Mouse was still alive when the spell checked its strength. Its death came afterward.',
    ],
  },
  {
    title: 'Bait the second bell',
    line: 'Counting spells before they resolve',
    board: ['Wick Acrobat', 'Pocket the Rain', 'Throw a Spark', 'Cancel the Sale'],
    setup:
      'Your 2/1 Wick Acrobat can attack. Your rival has a grounded Porter with a +1/+1 counter (3/3), three lands and Cancel the Sale. You have just one Tide and one Ember mana. Your rival is on 4 life and will counter Throw a Spark. No other actions are available.',
    branches: [
      [
        'Find a card first',
        'The Acrobat wins through a counter',
        'Cast Pocket the Rain, then Throw a Spark at the Porter. The second cast triggers the Acrobat. Cancel the Sale counters the Spark, but the trigger still makes a 4/1 flier. The Porter cannot block.',
      ],
      [
        'Lead with the Spark',
        'The same win with a different sequence',
        'The Spark gets countered. You still cast it. Cast Pocket the Rain before attacking and the Acrobat gets its bonus. Saving the Rain until after the Porter blocks would leave the Acrobat blocked even after gaining Flying.',
      ],
      [
        'Attack, then cast before blocks',
        'Slip past the Porter',
        'Declare the Acrobat as an attacker. Before the rival chooses blockers, cast both instants. The second spell triggers Flying in time. Even though Cancel the Sale stops your Spark, the 4/1 gets through.',
      ],
      [
        'Wait until after blocks',
        'Flying comes too late',
        'The Porter blocks. Now cast both instants. Your Acrobat still becomes 4/1, but gaining Flying does not remove a blocker. They trade and your opponent survives.',
      ],
    ],
    twist:
      'The last safe moment is after attacks, before blocks. You keep your options open without risking a grounded fight.',
  },
]
const label = (k) => [...k].map((k) => schools[k]).join(' + ')
function pips(cost) {
  return [...cost]
    .map(
      (k) =>
        `<span class="pip ${schools[k] ? 'c' + k : ''}" title="${schools[k] || k + ' generic'}" aria-label="${schools[k] || k + ' generic'}">${glyphs[k] ? '<svg viewBox="0 0 24 24" aria-hidden="true">' + glyphs[k] + '</svg>' : k}</span>`,
    )
    .join('')
}
const cardByName = (n) => cards.find((c) => c.name === n)
const grade = (c) => (c.creature && c.mv ? 'Creature · ' + c.type : c.type)
const tiny = (n) => String(n).padStart(3, '0')
const image = (c, kind = '') =>
  `<img class="${kind}" data-pic="${c.id}" alt="${c.scene}" decoding="async" loading="lazy">`
function face(c, action = 'show', index = c.id) {
  return `<button class="card c${c.colors[0]} ${c.colors.length === 2 ? 'dual' : ''}" data-${action}="${index}" aria-label="${c.name} · ${label(c.colors)} · ${c.rarity}"><span class="name"><b>${c.name}</b><span class="pips">${pips(c.cost)}</span></span>${image(c)}<span class="type">${grade(c)}</span><span class="rules">${c.text}</span><span class="bottom"><span class="${c.rarity}">${c.rarity} · ${tiny(c.id > 128 ? c.id - 128 : c.id)}</span>${c.creature ? `<b>${c.stats}</b>` : ''}</span></button>`
}
function strip(ids) {
  return `<div class="strip">${ids
    .map((n) => {
      const c = cardByName(n)
      return `<button data-show="${c.id}">${image(c)}<span>${c.name}</span></button>`
    })
    .join('')}</div>`
}
const style = (text, att, kind = '') => `<button ${att} class="btn ${kind}">${text}</button>`
const go = (page, title, kind) => style(title, `data-go="${page}"`, kind)
const eye = (t) => `<div class="eyebrow">${t}</div>`
const title = (tag, h, desc = '') =>
  `${eye(tag)}<h1>${h}</h1>${desc ? `<p class="intro">${desc}</p>` : ''}`
const term = (key) => `<details><summary>${key}</summary><p>${guide[key]}</p></details>`
const head = (text) => `<div class="heading"><h2>${text}</h2><i></i></div>`
function paint(root) {
  for (const img of root.querySelectorAll('[data-pic]')) img.src = paintings[img.dataset.pic - 1]
}
let scene = 'home',
  school = '',
  query = '',
  kind = '',
  lane = '',
  hand = null,
  reading = 0,
  branch = -1,
  helps = true
let seed = 450,
  picks = [],
  day,
  chosen = [],
  plan = '',
  district = ''
const pool = () => day.pools[0]
const memory = 'wm-thirteenth-bell-v1'
function restore() {
  try {
    const v = JSON.parse(localStorage.getItem(memory))
    if (!v || !Number.isInteger(v.seed) || !Array.isArray(v.picks) || v.picks.length > 45) return false
    seed = v.seed
    day = table(cards, seed)
    for (const index of v.picks) day.pick(index)
    picks = v.picks
    if (day.count === 45) {
      const suggestion = buildDeck(pool())
      plan = suggestion.lane
      chosen =
        Array.isArray(v.main) &&
        v.main.every((x) => Number.isInteger(x) && x >= 0 && x < 45) &&
        v.main.length <= 23 &&
        v.main.length === new Set(v.main).size
          ? v.main
          : suggestion.main
    }
    return true
  } catch {
    return false
  }
}
function reset(value) {
  seed = value
  day = table(cards, seed)
  picks = []
  chosen = []
  hand = null
  plan = ''
}
if (!restore()) reset(450)
function save() {
  try {
    localStorage.setItem(memory, JSON.stringify({ seed, picks, main: chosen }))
  } catch {}
}
const draftTitle = () => (day.count === 45 ? 'Review deck' : day.count ? 'Resume draft' : 'Open a pack')
function homePage() {
  let tease = ['Escrow Beetle', 'The Ticking Tax', 'Redglass Leviathan']
  return `<section class="cover"><div class="wrap"><div>${eye('Draft study &nbsp; / &nbsp; 01')}<h1>The Thirteenth<br>Bell</h1>
 <p>Tomorrow is for sale. Break an Hour for a trick tonight, or save it for a bigger play at sunrise.</p>
 <div class="row">${go('draft', draftTitle() + ' &nbsp; →', 'gold')}${go('set', 'Explore 120 cards')}</div>
 <div class="caption">One seat is yours. Seven rivals draft alongside you.</div></div></div></section>
 <div class="wrap content"><section class="premise"><div>${eye('The wager')}<h2>What’s an Hour worth?</h2><p>A beetle dies and leaves you two bottled Hours. Each one can buy a bigger spell tomorrow. But your rival is tapped out right now.</p>${go('puzzles', 'Try a combat decision  →', 'ink')}</div>${strip(tease)}</section>
 ${head('Inside this edition')}<section class="tiles">${[
   ['draft', 'A seat at the auction', 'Draft three packs, read the table and build a deck.'],
   ['plans', 'Ten ways to win', 'See how one common can lead to three different decks.'],
   ['guide', 'The rules of trade', 'Explore the keywords, timing and costs behind the cards.'],
 ]
   .map(([id, t, d]) => `<button data-go="${id}"><b>${t} ↗</b>${d}</button>`)
   .join('')}</section>
 <p>${go('crossing', 'Next night · Where Mountains Go in Winter →', 'ink')}</p><p class="caption">Original Wild Magic design study · Local draft simulation and scripted combat decisions · No account or network required</p></div>`
}
function paths(c) {
  return c.lanes
    .map(
      (k) => `<button class="path" data-lane="${k}">${pips(k)} <span>${guilds[k][0]}</span> →</button>`,
    )
    .join('')
}
function open(html) {
  popup.innerHTML = `<button aria-label="Close" class="close" data-close>×</button>` + html
  if (!popup.open) popup.showModal()
  paint(popup)
  popup.scrollTop = 0
}
function viewCard(c, mode = '', i = 0) {
  let cta = ''
  if (mode === 'take') cta = style('Draft this card', `data-take="${i}"`, 'gold')
  if (mode === 'swap')
    cta =
      style(
        chosen.includes(i) ? 'Move to bench' : 'Add to deck',
        `data-swap="${i}" ${!chosen.includes(i) && chosen.length === 23 ? 'disabled' : ''}`,
        'gold',
      ) +
      (!chosen.includes(i) && chosen.length === 23 ? '<small>Bench a card to open a slot.</small>' : '')
  const words = Object.keys(guide).filter((k) => {
    if (['Carry', 'Ride', 'Cross', 'Detach'].includes(k)) return c.id > 128

    const text = (c.text + ' ' + c.type).toLowerCase()
    return (
      text.includes(k.split(' N')[0].toLowerCase().replace('counter a spell', 'counter target')) ||
      (k === 'Bottle N' && /hour|crack/.test(text))
    )
  })
  open(`<div class="detail"><div>${image(c, 'painting')}<blockquote>“${c.flavor}”</blockquote></div><div>
 ${eye([c.rarity, tiny(c.id > 128 ? c.id - 128 : c.id), label(c.colors)].filter(Boolean).join(' · '))}
 <h2 id="popTitle">${c.name}</h2><div class="row">${pips(c.cost)} ${grade(c)} ${c.creature ? `<b>${c.stats}</b>` : ''}</div>
 <p class="bodytext">${c.text}</p>${cta}
 ${words.length ? `<div class="meaning">${words.map(term).join('')}</div>` : ''}
 ${c.lanes.length && helps ? `<div class="links">${eye('Draft paths')}${paths(c)}</div>` : ''}
 </div></div>`)
}
const option = (k, t, on) => `<option value="${k}" ${on ? 'selected' : ''}>${t}</option>`
function gallery() {
  return `${title('The collection', 'The complete set', '120 draftable cards, five basic lands and three tokens. Select a painting to inspect it.')}
 <div class="filters"><input type="search" aria-label="Find a card" placeholder="Name, ability or creature type" id="search"><select aria-label="School" id="school">${option('', 'All schools', !school) + ids.map((k) => option(k, schools[k], k === school)).join('')}</select><select aria-label="Card filter" id="kind">${option('', 'All cards', !kind) + ['Creature', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Common', 'Uncommon', 'Rare', 'Mythic', 'Basic', 'Token'].map((k) => option(k, k, k === kind)).join('')}</select><button class="link" data-clear>Clear</button></div><div class="caption" id="num"></div><div id="shelf" class="grid"></div>`
}
function filter() {
  const results = cards.filter(
    (c) =>
      (!school || c.colors.includes(school)) &&
      (!kind || grade(c).startsWith(kind) || c.rarity === kind) &&
      (!lane || c.lanes.includes(lane)) &&
      [c.name, c.text, c.type, c.flavor].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  )
  document.querySelector('#num').textContent =
    `${results.length} matches` + (lane ? ' · ' + guilds[lane][0] : '')
  const shelf = document.querySelector('#shelf')
  shelf.innerHTML = results.map((c) => face(c)).join('') || '<p>Try a broader search.</p>'
  paint(shelf)
}
function plans() {
  return (
    title(
      'Strategy',
      'Ten ways to win',
      'Follow a pair or look for a bridge between two of them. Each row names a way an opponent can interrupt your plan.',
    ) +
    `<div class="planlist">${pairs
      .map((k) => {
        const [name, aim, ...pieces] = guilds[k]
        const stop = pieces.pop()
        const dual = cards.find((c) => c.colors.length === 2 && c.lanes[0] === k)
        return `<article id="lane-${k}" class="tile">${eye(pips(k) + ' ' + label(k))}<h2>${name}</h2><p>${aim}</p>${strip([dual.name, ...pieces])}<p class="counter"><b>Across the table</b> ${stop}</p>${style('See related cards →', `data-related="${k}"`, 'ink')}</article>`
      })
      .join('')}</div>`
  )
}

function draftPage() {
  if (day.count === 45) return deckPage()
  const n = day.count,
    pack = Math.floor(n / 15) + 1
  const deck = pool(),
    plans = ratings(deck).slice(0, 2)
  const having = day.pack
  return `<div class="drafthead"><div>${eye(`Pack ${pack} of 3 &nbsp; / &nbsp; Pick ${(n % 15) + 1} of 15`)}<h1>Choose a card</h1></div><div class="row">${style(`Your picks · ${n}`, 'data-go="picks"')}${style('New draft', 'data-new', 'ink')}</div></div>
 <div class="progress" aria-label="${n} of 45 picks">${Array.from({ length: 45 }, (_, i) => `<i class="${i < n ? 'full' : i === n ? 'now' : ''}"></i>`).join('')}</div>
 <div class="sub"><span>${n ? `Pass ${pack === 2 ? 'right' : 'left'} · ` + ids.map((k) => pips(k) + deck.filter((c) => c.colors.includes(k)).length).join(' ') : 'Open a card to inspect it. Your pick passes the pack to the left.'}</span><button class="link" data-help>Draft hints ${helps ? 'on' : 'off'}</button></div>
 ${helps && n >= 3 ? `<aside class="suggest">Possible paths ${plans.map(([k]) => `<button class="link" data-lane="${k}">${pips(k)} ${guilds[k][0]}</button>`).join('')}</aside>` : ''}
 <div class="grid pack">${having.map((c, i) => face(c, 'look', i)).join('')}</div>
 <p class="caption">Seven simulated seats · Three packs each · Draft 45 cards, then choose 23 and add 17 lands</p>`
}
function picksPage() {
  return (
    `${go('draft', '← Back to ' + (day.count === 45 ? 'deck' : 'pack'), 'ink')}${title('Your pool', day.count + ' picks')}` +
    (day.count
      ? `<div class="grid">${pool()
          .slice()
          .reverse()
          .map((c) => face(c))
          .join('')}</div>`
      : '<p>Your picks will appear here as you draft.</p>')
  )
}
function deckPage() {
  const main = chosen.map((i) => pool()[i])
  const lands = mana(main)
  const landText = main.length
    ? ids
        .filter((k) => lands[k])
        .map(
          (k) =>
            `<button class="link" data-show="${cards.find((c) => c.rarity === 'Basic' && c.colors === k).id}">${pips(k)} ${lands[k]} ${schools[k]}</button>`,
        )
        .join(' ')
    : 'Add spells to see lands.'
  const count = main.filter((c) => c.creature).length
  const sorted = pool()
    .map((c, i) => i)
    .sort((i, j) => pool()[i].mv - pool()[j].mv)
  const row = (i) => {
    const c = pool()[i],
      inMain = chosen.includes(i)
    return `<div class="deckrow"><button class="deckentry" data-deck="${i}">${image(c)}<b>${c.name}</b><span>${pips(c.cost)}</span></button>
  <button class="add" data-swap="${i}" aria-label="${inMain ? 'Bench' : 'Add'} ${c.name}" ${inMain || main.length < 23 ? '' : 'disabled'}>${inMain ? '−' : '+'}</button></div>`
  }
  const group = (keep) =>
    sorted
      .filter((i) => chosen.includes(i) === keep)
      .map(row)
      .join('')
  return `${eye('45 picks complete · Suggested pair ' + label(plan))}<div class="drafthead"><h1>Build your deck</h1><div class="row">${style('Rebuild', 'data-rebuild', 'ink')}${style('New draft', 'data-new', 'ink')}</div></div>
 <section class="deckbar"><div><b>${chosen.length} / 23 spells</b> · ${count} creatures · ${main.filter((c) => c.creature && c.mv <= 2).length} early creatures
 <div class="landmix">${landText}</div></div>
 ${style(hand ? 'Deal again' : 'Draw a sample hand', 'data-draw ' + (main.length === 23 ? '' : 'disabled'), 'gold')}</section>
 ${hand ? `<div class="hand">${strip(hand.map((c) => c.name))}</div>` : ''}
 <p class="sub">${main.length < 23 ? 'Select ' + (23 - main.length) + ' more from your bench.' : Object.values(lands).filter((n) => n).length > 2 ? 'Three or more schools can strand expensive spells. Hours only cover generic costs.' : 'Use − to free a slot, then + to add a card. The 17 lands follow your costs.'}</p>
 <div class="decks"><div>${head('Main deck · ' + chosen.length)}${group(true)}</div><div>${head('Bench · ' + (45 - chosen.length))}${group(false)}</div></div>
 <p class="caption">The study ends with the deck and a random seven-card hand. Try the separate combat decisions to see how the rules interact.</p>`
}
function puzzles() {
  const p = tactics[reading],
    answer = p.branches[branch]
  return `${title('Combat studies', 'Play the decision', 'Three scripted positions. Make a choice and compare the other lines.')}<div class="row">${tactics.map((t, i) => style(i + 1 + ' &nbsp; ' + t.title, `data-study="${i}"`, i === reading ? 'gold' : '')).join('')}</div>
 <div class="case"><div>${eye(p.line)}<h2>${p.title}</h2><p>${p.setup}</p>${strip(p.board)}</div><div class="choices">${eye('Your move')}${p.branches.map(([t], i) => style(t + ' →', `data-answer="${i}"`, branch === i ? 'gold' : '')).join('')}
 <section role="status" id="outcome">${answer ? `<h3>${answer[1]}</h3><p>${answer[2]}</p><p class="counter">${Array.isArray(p.twist) ? p.twist[branch] : p.twist}</p>` : '<p>Choose a line to see the outcome. Open any card to read its rules.</p>'}</section></div></div>`
}
function rulesPage() {
  return `${title('The field guide', 'Rules of trade', 'This is a proposed ruleset. The study simulates the draft and three specific combat positions.')}
 <div class="case"><section>${eye('One night in the market')}<h2>A turn around the bell</h2>
 <p><b>Open.</b> Start on 20 life. Untap, resolve upkeep triggers, then draw. The starting player skips their first draw. Run out of life or fail to draw and you lose.</p>
 <p><b>First main.</b> Your Hours break together. Use them for generic costs before combat or lose their mana. Play one land per turn. A land pays one mana of its school. Numbers accept any mana.</p>
 <div class="row">${ids.map((k) => `<button data-show="${cards.find((c) => c.rarity === 'Basic' && c.colors === k).id}" class="link">${pips(k)} ${schools[k]}</button>`).join('')}</div>
 <p><b>Combat.</b> Declare attackers together. The defender assigns blockers. Players may respond after attacks and again after blocks. Deal damage simultaneously within each damage step. Lethal damage kills. Damage clears at cleanup.</p>
 <p><b>Close.</b> A second main phase lets you play spells or your unused land. Resolve end-step abilities, discard down to seven, remove damage and expire temporary bonuses.</p>
 <p><b>Replies.</b> Pay before anyone responds. Instants, Ambush and activated abilities can interrupt. Both players passing resolves the top item only. Recheck targets. If all its targets are illegal, an effect fails and the costs stay spent.</p>
 ${go('puzzles', 'Try the combat studies →', 'ink')}</section>
 <section>${eye('Rules dictionary')}<h2>Keywords & actions</h2><div class="meaning">${Object.keys(guide).slice(4).map(term).join('')}</div></section></div>`
}
function ask() {
  open(
    `<div class="ask">${eye('Shuffle the table')}<h2 id="popTitle">Start another draft?</h2><p>This replaces your current picks and deck. Both options use the same 120-card study set.</p><div class="row">${style('Fresh packs', 'data-reset="fresh"', 'gold')}${style('Replay opening', 'data-reset="opening"')}${style('Cancel', 'data-close', 'ink')}</div></div>`,
  )
}
function render(page = scene, top = true) {
  scene = page
  nav.innerHTML = [
    ['draft', day.count === 45 ? 'Deck' : 'Draft'],
    ['set', 'All cards'],
    ['plans', 'Strategies'],
    ['puzzles', 'Decisions'],
    ['guide', 'Rules'],
    ['crossing', 'Next night'],
  ]
    .map(
      ([k, t]) =>
        `<button data-go="${k}" ${scene === k || (k === 'draft' && scene === 'picks') ? 'aria-current="page"' : ''}>${t}</button>`,
    )
    .join('')
  app.className = page === 'home' ? '' : 'wrap content'
  app.innerHTML = {
    home: homePage,
    draft: draftPage,
    picks: picksPage,
    set: gallery,
    plans,
    puzzles,
    guide: rulesPage,
    crossing: crossingPage,
  }[scene]()
  if (scene === 'set') {
    document.querySelector('#search').value = query
    filter()
  } else paint(app)
  if (top) window.scrollTo(0, 0)
}
const clear = () => {
  query = kind = school = lane = ''
}
const audience = document.querySelector('#note')
let toast
function announce(s) {
  clearTimeout(toast)
  audience.textContent = s
  toast = setTimeout(() => (audience.textContent = ''), 2000)
}
popup.addEventListener('click', (e) => {
  if (e.target === popup && e.clientX !== 0) {
    const r = popup.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom)
      popup.close()
  }
})
document.addEventListener('input', (e) => {
  if (e.target.id === 'search') query = e.target.value
  else if (e.target.id === 'school') school = e.target.value
  else if (e.target.id === 'kind') kind = e.target.value
  else return
  filter()
})
document.addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (!b || b.disabled) return
  const d = b.dataset
  if ('close' in d) return popup.close()
  if ('go' in d) {
    if (d.go === 'set') clear()
    return render(d.go)
  }
  if ('clear' in d) {
    clear()
    return render('set')
  }
  if ('show' in d) return viewCard(+d.show > 128 ? preview[+d.show - 129] : cards[+d.show - 1])
  if ('look' in d) return viewCard(day.pack[+d.look], 'take', +d.look)
  if ('deck' in d) return viewCard(pool()[+d.deck], 'swap', +d.deck)
  if ('related' in d) {
    clear()
    lane = d.related
    return render('set')
  }
  if ('lane' in d) {
    popup.close()
    render('plans')
    const card = document.querySelector('#lane-' + d.lane)
    card.scrollIntoView({ block: 'start' })
    card.classList.add('focus')
    return
  }
  if ('help' in d) {
    helps = !helps
    return render(scene, false)
  }
  if ('take' in d) {
    const who = day.pack[+d.take]
    day.pick(+d.take)
    picks.push(+d.take)
    if (day.count === 45) {
      const s = buildDeck(pool())
      chosen = s.main
      plan = s.lane
    }
    save()
    popup.close()
    render('draft')
    announce(who.name + ' drafted')
    return
  }
  if ('new' in d) return ask()
  if ('reset' in d) {
    popup.close()
    reset(d.reset === 'opening' ? 450 : crypto.getRandomValues(new Uint32Array(1))[0])
    save()
    return render('draft')
  }
  if ('study' in d) {
    reading = +d.study
    branch = -1
    return render(scene, false)
  }
  if ('answer' in d) {
    branch = +d.answer
    render(scene, false)
    document.querySelector('#outcome').scrollIntoView({ block: 'nearest' })
    return
  }
  if ('rebuild' in d) {
    chosen = buildDeck(pool()).main
    hand = null
    save()
    return render('draft')
  }
  if ('swap' in d) {
    const i = +d.swap
    if (chosen.includes(i)) chosen = chosen.filter((j) => j !== i)
    else if (chosen.length < 23) chosen.push(i)
    hand = null
    save()
    popup.close()
    render('draft', false)
    return
  }
  if ('draw' in d) {
    const spells = chosen.map((i) => pool()[i]),
      lands = mana(spells)
    const stack = spells.concat(
      ...ids.map((k) => Array(lands[k]).fill(cards.find((c) => c.rarity === 'Basic' && c.colors === k))),
    )
    hand = mix(stack, Math.random).slice(0, 7)
    render('draft')
    return
  }
})
render('home')

function crossingPage() {
  return `${title('Next night · 12 concept cards', 'Where Mountains Go in Winter', 'Librarians have lashed their cities to migrating beasts. Sky whales eat the alphabet. Who carries the last copy across?')}
 <div class="crossintro"><section>${eye('The wager')}<h2>One rider, one less blocker</h2><p>Send Atlas Calf alone into a grounded 3/3 and it dies. Tap Paper Kite as its passenger and the Calf flies over. But if your rival returns the Calf to your hand, the Kite stays tapped. Was it worth risking both?</p><p>These twelve designs explore a different draft. They never appear in the night market.</p></section>
 <div class="meaning">${['Carry', 'Ride', 'Cross', 'Detach'].map(term).join('')}</div></div>
 <div class="grid">${preview.map((c) => face(c)).join('')}</div>`
}
