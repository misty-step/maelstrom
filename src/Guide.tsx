import { Appearance } from './Appearance'
import { SiteFooter } from './SiteFooter'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUp,
  ArrowRight,
  ChevronDown,
  Heart,
  Search,
  Swords,
  X,
} from 'lucide-react'
import { CardFace, ManaCost, CardContext, Detail, SchoolIcon, Sigil, inkFor } from './ui'
import { colorName } from './colors'
import { SCHOOLS } from './world'
import { bellWorld } from './bellSet'
import { priceLabel } from './price'
import './guide.css'

const bell = bellWorld()
const hourEater = bell.cards.find((card) => card.id === 'bell-019')!

function ExampleCard() {
  const [open, inspect] = useState(false)
  return (
    <CardContext.Provider value={{ modern: true, world: bell }}>
      <button
        className="guide-print"
        aria-label={'Inspect ' + hourEater.name}
        onClick={() => inspect(true)}
      >
        <CardFace card={hourEater} full />
      </button>
      {open && <Detail card={hourEater} close={() => inspect(false)} />}
    </CardContext.Provider>
  )
}

function Painting({ number }: { number: number }) {
  return (
    <img
      src={'/art/mini/bell/' + String(number).padStart(3, '0') + '.webp'}
      width="80"
      height="80"
      alt=""
      loading="lazy"
    />
  )
}

const opening = (
  <>
    <div className="guide-cover">
      <span className="guide-kicker">Player’s guide</span>
      <h1>How to play</h1>
      <p>
        Pass packs in Draft or keep them all in Sealed. Build a deck that can beat everyone at the table.
      </p>
    </div>
    <div className="guide-ribbon">
      <a href="#draft">
        <Painting number={1} />
        <span>
          <b>Draft</b>45 picks
        </span>
      </a>
      <a href="#sealed">
        <Painting number={34} />
        <span>
          <b>Sealed</b>90 cards
        </span>
      </a>
      <a href="#deck">
        <Painting number={53} />
        <span>
          <b>Build</b>40 cards
        </span>
      </a>
      <a href="#duels">
        <Painting number={22} />
        <span>
          <b>Duel</b>20 life
        </span>
      </a>
    </div>
    <h2>Your first game</h2>
    <p>
      Choose <b>Play solo</b>, then <b>The Thirteenth Bell</b> and <b>Start draft</b>. You’ll face a bot
      in a night market where you can buy an hour of tomorrow. You can play for free as a guest.
    </p>
    <p>
      Read the set mechanics, then choose <b>Open first pack</b>. Try taking a cheap creature. You’ll have
      44 more picks to find it some friends.
    </p>
    <p className="guide-note">
      These rules cover new custom sets and all but one of the <a href="/sets">free sets</a>. Playing{' '}
      <a href="#observatory">The Drowned Observatory</a>? Check its changes to the opening hand and
      combat.
    </p>
  </>
)

const tables = (
  <>
    <p>
      Choose <b>Play with friends</b>, pick a set and format, then select <b>Create table</b>. Share the
      invite link or let friends scan your QR code. They can also choose <b>Join by code</b> and enter the
      six characters on the invitation. Use a separate device or browser profile for each player. Tabs in
      one profile share a seat.
    </p>
    <p>
      A table needs two to eight players. Use <b>Add bot</b> to fill empty seats. Once everyone’s in, the
      host selects <b>Start draft</b> or <b>Start Sealed</b>. The roster closes when play begins.
    </p>
    <h3>Making a custom set</h3>
    <p>
      All featured sets are free. For an original set, a <a href="#accounts">signed-in host</a> pays{' '}
      {priceLabel} once for the whole table. Start with an idea or try <b>Suggest an idea</b>. Friends can
      add theirs in the lobby. Tell the Game Master what you want to discover, such as a maze that grows
      every time someone tells a lie.
    </p>
    <p>
      Save ideas before the host chooses <b>Review set</b>. The Game Master designs cards, strategies and
      artwork. Watch progress at the table, then explore the completed set together. Open <b>My worlds</b>{' '}
      to play a saved edition in either format for free.
    </p>
  </>
)

const draft = (
  <>
    <p>
      Everyone opens a pack of 15 cards. The first card is rare or mythic, followed by three uncommons and
      eleven commons. Choose one card to read its rules. Choose it again to inspect it up close. Use{' '}
      <b>Lock pick</b> to keep it. That choice is final.
    </p>
    <p>
      When everyone locks in, the remaining cards pass to a neighbor. Choose one from the pack they send
      you. Keep going until the packs run out. You’ll open three packs in all, passing left, then right,
      then left again.
    </p>
    <h3>What makes a good pick?</h3>
    <p>
      In the first few picks, look for creatures you can play early and spells that deal with a threat.
      Watch which <a href="#mana">colors</a> keep reaching you. A strong card arriving late can be a clue
      that your neighbor is collecting something else.
    </p>
    <p>
      Open <b>Ten draft plans</b> in the set notes for ideas. In The Thirteenth Bell, red and blue reward
      casting two spells in a turn. Red and green can use stored mana to bring out a giant early. The same
      cheap spell might fit both plans.
    </p>
    <p>
      Open <b>Picks</b> to see what you’ve taken and start planning your deck. Changes carry into
      deckbuilding. Only you can see your pack and picks.
    </p>
    <h3>Draft shortcuts</h3>
    <dl className="guide-keys">
      <dt>Arrow keys</dt>
      <dd>Move through the pack</dd>
      <dt>1–9, 0, Q W E R T</dt>
      <dd>Select cards 1 through 15 in order</dd>
      <dt>I / P</dt>
      <dd>Inspect the selection / open Picks</dd>
      <dt>Esc / Enter</dt>
      <dd>Clear the selection / lock a pick</dd>
    </dl>
  </>
)

const sealed = (
  <>
    <p>
      Choose a set, then <b>Sealed</b>. Everyone gets six private packs of 15 cards from the same set.
      Each pack has a rare or mythic, three uncommons and eleven commons. Keep all 90 cards. If you open
      the same card twice, you can play both copies.
    </p>
    <p>
      Select a pack to see its contents and a card to read it up close. You can go straight to
      <b> Build deck</b> at any time. <b>Review packs</b> takes you back without changing your deck.
      Rejoining the table brings back the same cards.
    </p>
    <h3>Finding your colors</h3>
    <p>
      Look for two colors with early creatures, ways to stop a threat and a strong finish. A single
      powerful rare in a third color might cost you an early turn if you can’t find the right land.
      Compare your options before you lock in. Duels begin when everyone is ready.
    </p>
  </>
)

const deck = (
  <>
    <p>
      From your 45 Draft picks or 90 Sealed cards, choose <b>23 cards</b>. Add <b>17 basic lands</b> to
      make a deck of 40. Lands come from a separate supply. You never need to spend a pick on one.
    </p>
    <div className="guide-plan">
      <div className="guide-curve" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div>
        <b>15</b> creatures
      </div>
      <div>
        <b>8</b> other spells
      </div>
      <div>
        <b>17</b> lands
      </div>
    </div>
    <p>
      Try this split for your first deck. Favor two colors and include several creatures that cost two or
      three mana. The cost chart shows your curve. If most cards cost five or more, you’ll struggle to
      defend yourself early.
    </p>
    <p>
      Choose <b>Auto-build</b> for a starting point. Move cards between your deck and bench, then open
      your lands and use <b>Auto lands</b>. For two evenly split colors, try nine lands of one and eight
      of the other. Favor the color you need early or see twice on a single card.
    </p>
    <p>
      Choose <b>Ready to duel</b> once you’re satisfied. The deck stays locked for the whole tournament.
      You can review it while you wait for the other players.
    </p>
  </>
)

const mana = (
  <>
    <p>
      You spend mana to cast spells and pay for abilities. Play one land per turn for free, during either
      main phase with an empty stack. A basic land can supply one mana of its color right away. Spending
      it exhausts the land. It normally readies at the start of your next turn.
    </p>
    <div className="guide-schools">
      {SCHOOLS.map((school) => (
        <span key={school} style={{ color: inkFor(school) }}>
          <SchoolIcon school={school} size={22} />
          {colorName(school)}
        </span>
      ))}
    </div>
    <div className="guide-anatomy">
      <ExampleCard />
      <div>
        <h3>Reading a card</h3>
        <p>
          <b>Cost on the left.</b> The Hour Eater costs <ManaCost card={hourEater} compact />.
          Match each colored symbol. Pay the number with any combination of colors or colorless mana.
        </p>
        <p>
          <b>Stats at the top.</b> This 4/4 creature deals 4 damage in combat and dies if it takes 4
          damage in a turn. The rules below its name explain what happens when it attacks.
        </p>
      </div>
    </div>
    <p>
      The number is the <b>generic cost</b>. If a spell costs 1 less, that number goes down by 1. The Hour
      Eater would cost <ManaCost card={hourEater} cost={4} compact />. A discount can’t remove a colored symbol.
    </p>
    <p>
      Check the highlighted sources before you commit. When several payments work, choose the one that
      leaves the color you’ll need for a <a href="#responses">Reaction</a> ready. Use{' '}
      <b>Cancel payment</b> to reconsider before you pay.
    </p>
    <h3>Storing mana</h3>
    <p>
      Some sets let you store mana. <b>Bottle 1</b> makes one storage token. At the start of your next
      first main phase, all your storage tokens break. Each gives you <b>1 colorless mana</b> for that
      phase. It automatically pays the numbered part of a cost before you spend lands. Any unused mana
      from the tokens expires when you leave that phase.
    </p>
    <div className="guide-example">
      <Painting number={126} />
      <p>
        In The Thirteenth Bell, that token is an <b>Hour</b>. Four lands including two red, plus one Hour,
        can cast The Hour Eater. Or use a <b>Crack</b> ability to spend the Hour early for the printed
        effect, once per ability per turn.
      </p>
    </div>
  </>
)

const duels = (
  <>
    <p>
      Each player starts at <b>20 life</b>. Reduce your rival to zero to win. Trying to draw from an empty
      deck also loses the duel. If both players lose at once, the pair plays again.
    </p>
    <h3>Keep or redraw</h3>
    <p>
      Draw seven cards. Look for two to four lands, the colors you need and an early play.
      <b> Redraw</b> shuffles your hand back and deals seven new cards. When you keep, put one card on the
      bottom of your deck for each redraw. Redraw twice and you’ll start with five cards.
    </p>
    <h3>Play from your hand</h3>
    <p>
      Drag a card onto the field or a highlighted target. If there’s a choice left, pick the action you
      want. A red outline explains what’s missing. Return the card to your hand or press Escape to cancel.
      On a phone, swipe sideways to browse your hand and drag up to play.
    </p>
    <h3>One turn, in order</h3>
    <ol className="guide-turn">
      <li>
        <b>Ready and draw.</b> Your exhausted cards normally ready. Resolve upkeep effects, then draw one
        card. The starting player skips their very first draw.
      </li>
      <li>
        <b>First main.</b> Play a land, cast spells and use abilities in any order. Select a card to see
        its legal actions. Choose an action and its targets to play it. Select the card again to inspect
        it, or choose <b>All choices</b> to clear the selection.
      </li>
      <li>
        <b>Combat.</b> Choose attackers, let your opponent block and deal damage. You can{' '}
        <a href="#combat">skip attacks</a> to keep defenders ready.
      </li>
      <li>
        <b>Second main.</b> Cast more spells with the sources you saved. You can still play a land if you
        haven’t played one yet. You get one combat per turn.
      </li>
      <li>
        <b>End and cleanup.</b> Resolve end effects and discard down to seven cards. Surviving creatures
        lose their damage. Temporary bonuses expire. Counters stay.
      </li>
    </ol>
    <h3>Finding your next move</h3>
    <p>
      Follow <b>Your decision</b>. The table skips steps with no choices. The hourglass opens set notes,
      the gem explains your available mana and the book opens the duel record. Use the double arrows to
      change playback speed.
    </p>
    <h3>Set mechanics</h3>
    <p>
      Cards with the same gold ability name share a trigger. The effects can vary. For example, one
      creature might let you draw when you attack with exactly one creature. Another might give you life
      for the same attack. If you control both, you get both effects. Each tracks its own once-per-turn
      limit.
    </p>
    <p>
      Open <b>Set mechanics</b> to compare examples. Use the card gallery’s type filter to find every card
      with that ability.
    </p>
    <h3>World rules</h3>
    <p>
      In a set with a world rule, watch for <b>Ready</b> or <b>Used</b>. When the rule triggers, choose
      its usual reward or one alternative from a card you control. A card that says
      <b> instead</b> replaces the reward for that trigger. You still have to meet the original condition.
      Each player tracks their own use.
    </p>
    <p>
      For example, if the rule asks you to attack with two creatures, you can keep a third creature back
      to defend. If that defender offers an alternative reward, you can still choose it.
    </p>
  </>
)

const responses = (
  <>
    <p>
      <b>Priority</b> means it’s your chance to act. During your main phases, when no effect is pending,
      you can cast creatures, artifacts, enchantments and Rituals. A creature stays to fight. Artifacts
      and enchantments stay to provide their effects. A Ritual does its work and goes to your discard
      pile.
    </p>
    <p>
      <b>Reactions</b>, creatures with <b>Ambush</b> and many activated abilities can also be played in
      response, even on the other player’s turn. Choose targets and pay first. The spell or ability waits
      on the stack along with any other pending effects.
    </p>
    <h3>Last in, first out</h3>
    <p>
      Look at the top of the stack to see what will happen next. Choose <b>Pass priority</b> to let your
      rival act. Two passes in a row resolve just the top effect. Both players get another chance to act.
      Two passes on an empty stack advance the turn. If all you can do is pass, the game does it for you.
    </p>
    <p>
      <b>Pass quiet phases</b> passes through repeated opportunities to make the same play. It stops at a
      new play, a combat decision, a change to the board or a new turn. Use the regular pass button to
      take one step at a time.
    </p>
    <div className="guide-stack">
      <div>
        <Painting number={59} />
        <p>
          <b>Resolves first · Grow a Spine</b>
          You answer with +2/+2. Your 2/2 becomes a 4/4 for the turn.
        </p>
      </div>
      <div>
        <Painting number={9} />
        <p>
          <b>Cast first · Throw a Spark</b>
          Your opponent’s first spell of the turn now deals 2 damage. Your creature survives.
        </p>
      </div>
    </div>
    <p>
      If the target leaves before a spell resolves, that spell can’t hit it or switch to another target. A
      countered spell also leaves the stack. In both cases, the spent mana stays spent.
    </p>
  </>
)

function TryBlocking() {
  const [count, setCount] = useState(1)
  const damage = Math.max(0, 5 - count * 2)
  return (
    <div className="guide-practice">
      <span className="guide-kicker">Practice combat</span>
      <h3>How many Porters would you risk?</h3>
      <p>
        You’re at 4 life. A 5/5 Redglass Leviathan with Trample is coming your way. You have three ready
        2/2 Porters. Try a few blocks with the suggested damage split.
      </p>
      <div className="guide-exchange" aria-hidden="true">
        <span>
          <Painting number={8} />
          <b>5 / 5</b>
        </span>
        <Swords size={24} />
        {[1, 2, 3].map((n) => (
          <span key={n} className={count < n ? 'on-bench' : ''}>
            <Painting number={128} />
            <b>{count < n ? '—' : '2 / 2'}</b>
          </span>
        ))}
        <ArrowRight size={20} />
        <span className="guide-life">
          <Heart size={26} />
          {4 - damage}
        </span>
      </div>
      <div role="group" aria-label="Number of Porters blocking">
        {[0, 1, 2, 3].map((n) => (
          <button key={n} aria-pressed={count === n} onClick={() => setCount(n)}>
            {n === 0 ? 'None' : n === 1 ? '1 block' : n + ' blocks'}
          </button>
        ))}
      </div>
      <p role="status">
        <b>{damage >= 4 ? 'You lose.' : 'You have ' + (4 - damage) + ' life left.'}</b>{' '}
        {
          [
            'All 5 damage gets through. You needed at least one blocker.',
            'One Porter dies. Trample carries 3 damage through. The Leviathan takes 2 and survives.',
            'Both blockers die. You take just 1 damage, but the 4 they deal leaves the Leviathan alive.',
            'Your Porters deal 6 together and kill the Leviathan. Two die and the third takes 1. You take no damage.',
          ][count]
        }
      </p>
    </div>
  )
}

const combat = (
  <>
    <h3>Send attackers</h3>
    <p>
      Drag ready creatures across the center line or select them to attack as a group. Select one again to
      withdraw it before you confirm. A new creature can block right away but needs Haste to attack this
      turn. Attacking exhausts it unless it has Vigilance. Keep a defender back if you’re worried about
      the return swing.
    </p>
    <h3>Choose blockers</h3>
    <p>
      Drag a ready defender onto an attacker, or select the two in that order. Each defender normally
      stops one attacker. You can put several defenders in front of the same attacker. Blocking leaves
      them ready. Choose <b>Lock blocks</b> or <b>Take the attack</b> if you’re letting everything
      through.
    </p>
    <p>
      Both players can respond after attacks and again after blocks. Once blocked, an attacker stays
      blocked even if its blocker leaves. An attacker with Trample can still push damage through.
    </p>
    <p>
      Pause a replay to study the board, or choose <b>Skip replay</b> to jump to the next decision. The
      speed control changes how fast plays unfold. Your choices stay the same at every speed.
    </p>
    <h3>Deal damage</h3>
    <p>
      Unblocked attackers hit the defending player for their power. Opposing creatures in a fight deal
      their power to one another at the same time. Damage adds up throughout the turn. A creature dies
      once that damage reaches its health.
    </p>
    <p>
      Check <b>Projected damage</b>. A response can change the forecast. When you can split damage, use{' '}
      <b>Move 1</b> to shift a point, then <b>Confirm damage</b>. With Trample, assign enough to kill
      every blocker before sending any extra to the player.
    </p>
    <TryBlocking />
  </>
)

const terms = [
  [
    'Ambush',
    'Cast this creature whenever you could play a Reaction. It can surprise an attacker before blockers are chosen.',
  ],
  [
    'Bequeath',
    'When this creature dies, choose another surviving creature you control. It receives the printed number of +1/+1 counters.',
  ],
  [
    'Bottle & Crack',
    'Bottle makes the stated number of storage tokens. Each turns into 1 colorless mana for your next first main phase. Crack spends a token early to activate the printed ability.',
  ],
  [
    'Colorless mana',
    'Mana with no color. Spend it on the numbered part of a cost. A colored symbol always needs its matching color.',
  ],
  [
    'Counter',
    'To counter a spell is to stop it from resolving. A +1/+1 counter on a creature instead adds one power and one health while it stays in play.',
  ],
  [
    'Discard & Void',
    'Discard moves a card from your hand to your discard pile. The Void is a separate zone. Play a card from there only if an effect allows it.',
  ],
  [
    'Double strike',
    'Deal damage early, then again in the normal damage step if the creature survives. Killing a blocker early still leaves the attacker blocked.',
  ],
  [
    'Exhaust & Ready',
    'An exhausted creature can’t attack or block. A frozen card skips its next refresh.',
  ],
  [
    'Flying & Reach',
    'Only a creature with Flying or Reach can block a flying attacker. Reach alone doesn’t let it fly on attack.',
  ],
  [
    'Generic cost',
    'The number beside the colored symbols. Any mana can pay it. A discount lowers only this number, to a minimum of zero.',
  ],
  ['Haste', 'This creature can attack on the turn it arrives.'],
  ['Legendary', 'If you control multiple copies of the same legend, choose one to keep. The others die.'],
  ['Lifesteal', 'You gain life equal to the damage dealt. Damage that was prevented doesn’t count.'],
  ['Menace', 'Block this attacker with at least two creatures or let it through.'],
  [
    'Mill',
    'The named player moves that many cards from the top of their deck to their discard pile. If no player is named, mill your own deck.',
  ],
  [
    'Sacrifice',
    'Give up a card or token you control on the field to pay a cost or follow an effect. A creature sacrificed this way dies.',
  ],
  [
    'Shield',
    'Prevent all damage this creature would take at one time, then its Shield breaks. If two blockers hit it together, both hits are stopped. A separate effect that prevents a fixed amount stops only that much.',
  ],
  [
    'Token',
    'A piece created during play. In The Thirteenth Bell a Moth is a 1/1 with Flying and a Porter is a 2/2. Other sets have their own tokens.',
  ],
  [
    'Trample',
    'An attacking creature can deal excess damage to the player after assigning lethal damage to all its blockers.',
  ],
  [
    'Venom',
    'Even one point of damage dealt to a creature is lethal. Preventing all of it saves the creature.',
  ],
  ['Vigilance', 'Attacking leaves this creature ready. It can block on the next turn.'],
]

const glossary = (
  <dl className="guide-terms">
    {terms.map(([term, description]) => (
      <div key={term} id={termId(term)} tabIndex={-1}>
        <dt>{term}</dt>
        <dd>{description}</dd>
      </div>
    ))}
  </dl>
)

const tournament = (
  <>
    <p>
      Once all decks are ready, the table shuffles players into a single-elimination bracket. Some players
      may get a bye and advance without playing that round. Other duels happen at the same time. Open the
      crown to check the bracket.
    </p>
    <p>
      Win and wait for the rest of the round to finish. Lose or concede and you’re out. The last player
      standing takes the crown. At new tables, open <b>Champion’s deck</b> to see the winning list and
      copy it after the final duel. You can return to past results from <b>My worlds</b>.
    </p>
    <h3>Stepping away</h3>
    <p>
      Choose <b>Save and return to menu</b> in the game menu, then <b>Resume game</b> when you’re ready.
      If you disconnect during play, the table waits for your decisions. In the lobby, the host can free
      an away seat. Someone else can take over if the host is away.
    </p>
    <p>
      To let your friends finish without you, choose <b>Hand seat to a bot</b> during play. This gives up
      control for the rest of that game. You can’t take the seat back.
    </p>
  </>
)

const observatory = (
  <>
    <div className="guide-observatory">
      <img loading="lazy" alt="" width="120" height="120" src="/art/observatory.webp" />
      <p>
        The Drowned Observatory uses an earlier duel format. You still bring 23 cards and 17 lands, and
        play at 20 life. Check its mechanics before you build.
      </p>
    </div>
    <h3>What changes at this table?</h3>
    <ul>
      <li>
        <b>Opening.</b> Start with three lands and four other cards. The first player skips their first
        draw. The second player draws twice on their first turn.
      </li>
      <li>
        <b>Fatigue.</b> The first missed draw from an empty deck deals 1 damage, the next 2, and so on.
      </li>
      <li>
        <b>Defense.</b> Pair one defender with each attacker in either order. Select either card again to
        undo. You can’t combine several blockers. Frozen creatures can’t attack or block.
      </li>
      <li>
        <b>Undertow.</b> A common blue freeze Reaction can instead counter an opposing spell on top of the
        stack. Count all your blue lands, even exhausted ones. With three, you can counter a spell costing
        up to three mana. Both spells stay paid.
      </li>
      <li>
        <b>Abilities.</b> Lifelink heals you like Lifesteal. Deathtouch makes damage to creatures lethal
        like Venom.
      </li>
    </ul>
    <h3>Observatory controls</h3>
    <p>
      Choose a life portrait to see the field and discard pile. The green hand number counts playable
      cards. Use <b>Choose lands</b> to keep a color ready for later.
    </p>
    <dl className="guide-keys">
      <dt>1–9 / H</dt>
      <dd>Inspect a card / open your hand</dd>
      <dt>A / Esc</dt>
      <dd>Select all attackers / cancel</dd>
      <dt>L / P</dt>
      <dd>Open the log / change playback speed</dd>
    </dl>
    <h3>Older saved games</h3>
    <p>
      A table with ten-card packs uses first-edition rules. Draft three packs, bring 20 picks and start at
      18 life. Mana grows by one a turn up to ten. The second player gets one extra mana on each of their
      first two turns. Two creatures of the same color make cards of that color cost one less, to a
      minimum of one.
    </p>
  </>
)

const accounts = (
  <>
    <h3>Play right away, save anytime</h3>
    <p>
      Start drafting or playing Sealed immediately as a guest with no sign-up wall. To keep your
      seats and saved worlds across phones and laptops, open <a href="/sign-in">Sign in</a> (or the
      player icon at a table) and request a one-tap email link or save a passkey. Your guest seats
      and saved worlds come with you automatically.
    </p>
    <h3>Email links &amp; passkeys</h3>
    <p>
      Maelstrom uses passwordless sign-in. Enter your email to get a one-time link valid for ten
      minutes, or use Touch ID, Face ID, or a device PIN. Once signed in, open{' '}
      <a href="/settings">Settings</a> to add or remove passkeys, attach an email address, or update
      your player name.
    </p>
    <h3>Earlier password accounts</h3>
    <p>
      If you created an account earlier with a player name and password, select{' '}
      <b>Older password or recovery code?</b> on <a href="/sign-in">Sign in</a> to enter your password or
      saved one-time recovery code (with a new password). Previously registered passkeys also work directly with{' '}
      <b>Sign in with a passkey</b>. Your seats and saved worlds remain untouched.
    </p>
    <h3>Personal API keys for AI assistants</h3>
    <p>
      Signed-in players can create scoped, read-only personal API keys under{' '}
      <a href="/settings">Settings</a> so a personal AI assistant can read saved worlds, card pools,
      drafts, and match history. Keys are shown once and can be revoked at any time. See the{' '}
      <a href="/agents.md" target="_blank" rel="noopener">
        plain-text agent guide
      </a>{' '}
      for endpoint details.
    </p>
  </>
)

const chapters = [
  { id: 'start', title: 'Your first game', body: opening },
  { id: 'tables', title: 'Playing with friends', body: tables },
  { id: 'draft', title: 'Drafting a pack', body: draft },
  { id: 'sealed', title: 'Playing Sealed', body: sealed },
  { id: 'deck', title: 'Building a deck', body: deck },
  { id: 'mana', title: 'Lands & mana', body: mana },
  { id: 'duels', title: 'Playing a turn', body: duels },
  { id: 'responses', title: 'Reactions & the stack', body: responses },
  { id: 'combat', title: 'Attacking & blocking', body: combat },
  { id: 'keywords', title: 'Keywords & effects', body: glossary },
  { id: 'tournament', title: 'The tournament', body: tournament },
  { id: 'observatory', title: 'The Drowned Observatory', body: observatory },
  { id: 'accounts', title: 'Accounts & agent access', body: accounts },
].map((chapter, i) => ({ ...chapter, number: String(i + 1).padStart(2, '0') }))

function termId(term: string) {
  return term.toLowerCase().replace(/ & /g, '-').replaceAll(' ', '-')
}

// Build the search index from the rendered chapters so it follows copy and price changes.
function searchIndex() {
  return chapters.flatMap(({ id, title, number }) => {
    const chapter = document.getElementById(id)!
    const text = chapter.innerText.replace(/\s+/g, ' ')
    const entry = { id, title, number, text }
    if (id !== 'keywords') return [entry]
    return [
      { ...entry, text: title },
      ...terms.map(([name, text]) => ({ id: termId(name), title: name, text, number })),
    ]
  })
}

function GuideNav() {
  const [active, setActive] = useState('start')
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const [index, setIndex] = useState<ReturnType<typeof searchIndex>>([])
  const search = useRef<HTMLInputElement>(null)
  const sidebar = useRef<HTMLElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const nav = useRef<HTMLElement>(null)
  const query = filter.trim().toLowerCase()
  const words = query.split(/\s+/)
  const matches = query
    ? index
        .filter(({ id, title, text }) => {
          const haystack = [id, title, text].join(' ').toLowerCase()
          return words.every((word) => haystack.includes(word))
        })
        .sort((a, b) => score(b.title, b.id) - score(a.title, a.id))
    : chapters

  function score(title: string, id: string) {
    if (id === query || title.toLowerCase() === query) return 2
    return title.toLowerCase().includes(query) ? 1 : 0
  }
  function close() {
    setOpen(false)
    setFilter('')
  }

  useLayoutEffect(() => {
    setIndex(searchIndex())
    const sections = chapters.map(({ id }) => document.getElementById(id)!)
    const anchor = window.location.hash.slice(1)
    const target = document.getElementById(anchor === 'flux' ? 'mana' : anchor)
    if (target) target.scrollIntoView()
    let frame = 0
    const update = () => {
      frame = 0
      const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
      const current = end
        ? sections.at(-1)
        : sections.findLast((s) => s.getBoundingClientRect().top <= 160)
      setActive(current?.id ?? 'start')
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.key !== '/' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.target === search.current
      )
        return
      event.preventDefault()
      setOpen(true)
      search.current?.focus()
    }
    update()
    window.addEventListener('scroll', schedule)
    window.addEventListener('resize', schedule)
    window.addEventListener('keydown', shortcut)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('keydown', shortcut)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    // A touch on a chapter link can blur the search field before the click arrives.
    const outside = (e: Event) => {
      if (!sidebar.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])

  useEffect(() => {
    const list = nav.current
    const link = list?.querySelector<HTMLElement>('[aria-current]')
    if (!list || !link || list.clientHeight === 0) return
    if (link.offsetTop < list.scrollTop) list.scrollTop = link.offsetTop
    else if (link.offsetTop + link.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = link.offsetTop + link.offsetHeight - list.clientHeight
  }, [active, open, query])

  return (
    <aside
      className="guide-side"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          close()
          if (toggle.current?.offsetWidth) toggle.current.focus()
          else search.current?.focus()
        }
      }}
      ref={sidebar}
    >
      <div className="guide-tools">
        <button
          ref={toggle}
          aria-controls="guide-contents"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          Chapters <ChevronDown size={17} />
        </button>
        <div className="guide-search">
          <Search size={18} />
          <input
            ref={search}
            type="search"
            autoComplete="off"
            placeholder="Search the guide"
            aria-label="Search the guide"
            aria-keyshortcuts="/"
            value={filter}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onChange={(event) => {
              setFilter(event.target.value)
              setOpen(true)
              if (nav.current) nav.current.scrollTop = 0
            }}
            onKeyDown={(event) => {
              if (!query) return
              const first = nav.current?.querySelector('a')
              if (event.key === 'Enter') first?.click()
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                first?.focus()
              }
            }}
          />
          {filter ? (
            <button
              aria-label="Clear search"
              onClick={() => {
                setFilter('')
                search.current?.focus()
              }}
            >
              <X size={18} />
            </button>
          ) : (
            <kbd>/</kbd>
          )}
        </div>
      </div>
      <nav id="guide-contents" ref={nav} aria-label="Guide chapters" data-open={open}>
        <div className="guide-kicker" role="status">
          {query ? matches.length + (matches.length === 1 ? ' result' : ' results') : 'Contents'}
        </div>
        {matches.map((chapter) => {
          const { id, title, number } = chapter
          const text = 'text' in chapter ? chapter.text : ''
          const at = text.toLowerCase().indexOf(words[0])
          const from = Math.max(0, at - 26)
          return (
            <a
              key={id}
              href={'#' + id}
              aria-current={active === id && !query ? 'location' : undefined}
              onClick={close}
            >
              <span>{number}</span>
              <div>
                {title}
                {text && (
                  <small>
                    {from ? '…' : ''}
                    {text.slice(from, from + 85)}
                    {text.length > from + 85 ? '…' : ''}
                  </small>
                )}
              </div>
            </a>
          )
        })}
        {!matches.length && <p>Try “lands”, “combat” or “passkey”.</p>}
      </nav>
    </aside>
  )
}

export function Guide() {
  const table = new URLSearchParams(window.location.search).get('table')?.toUpperCase()
  const to = table && /^[A-Z2-9]{6}$/.test(table) ? '/?table=' + table : '/'
  const [active, resume] = useState('')
  useEffect(() => {
    if (to !== '/') return
    fetch('/api/me')
      .then((r) => r.json<{ rooms?: { code: string; phase: string }[] }>())
      .then((me) => resume(me.rooms?.find((room) => room.phase !== 'complete')?.code ?? ''))
      .catch(() => {})
  }, [to])
  // Chapters start closed so the guide scans as a list. A link opens its chapter.
  useLayoutEffect(() => {
    const reveal = (hash: string) => {
      const id = hash.slice(1)
      const target = id && document.getElementById(id === 'flux' ? 'mana' : id)
      if (!target) return
      const chapter = target.closest('details') ?? target.querySelector('details')
      if (chapter && !chapter.open) {
        chapter.open = true
        target.scrollIntoView()
      }
    }
    const moved = () => reveal(location.hash)
    // Following the current hash again fires no hashchange.
    const clicked = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.('a[href^="#"]')
      if (link) requestAnimationFrame(() => reveal(link.getAttribute('href')!))
    }
    moved()
    window.addEventListener('hashchange', moved)
    document.addEventListener('click', clicked)
    return () => {
      window.removeEventListener('hashchange', moved)
      document.removeEventListener('click', clicked)
    }
  }, [])
  return (
    <div className="guide">
      <header className="guide-mast">
        <div>
          <a href="/" className="guide-brand">
            <Sigil size={32} />
            Maelstrom
          </a>
          <Appearance />
          {(to !== '/' || active) && (
            <a href={active ? '/?table=' + active : to}>
              <ArrowLeft size={17} />
              {to === '/' ? 'Back to game' : 'Back to table'}
            </a>
          )}
        </div>
      </header>
      <main className="guide-layout">
        <GuideNav />
        <article>
          {chapters.map(({ id, title, number, body }) => (
            <section key={id} id={id} tabIndex={-1} aria-label={title}>
              {id === 'start' ? (
                body
              ) : (
                <details>
                  <summary>
                    <h2>
                      <span>{number}</span>
                      {title}
                      <ChevronDown size={20} aria-hidden />
                    </h2>
                  </summary>
                  {body}
                </details>
              )}
            </section>
          ))}
          <footer>
            <a href="#start">
              <ArrowUp size={18} />
              Back to top
            </a>
            <a href={to}>
              {to === '/' ? 'Play Maelstrom' : 'Return to table'}
              <ArrowRight size={18} />
            </a>
          </footer>
        </article>
      </main>
      <SiteFooter />
    </div>
  )
}
