// Research-only. No production Worker imports this variant.
import { type Ask, invent as baseline, type Lens } from '../src/director'
import { hash, rewards } from '../src/gamemasterGame'

export function invent(ideas: string[], history: Lens[], seed: number) {
  // Vary the question, never the legal choices. The same checkpoint must ask it again.
  const keys = Object.keys(rewards)
  const fresh = keys.filter((key) => !history.some((w) => w.mechanics?.reward === key))
  const pool = fresh.length ? fresh : keys
  const alternative = pool[hash(seed, JSON.stringify(ideas)) % pool.length]
  const { game, contract, events, restrictions } = baseline(ideas, history, seed)
  return {
    ideas,
    history,
    seed,
    tool: 'Pitch two or three distinct worlds. Turn a physical action from the players’ ideas into a trigger and its consequence into a reward. Show which common you would pick earlier in each world and how a rival could answer it. Commit the strongest fit for the story and the draft with design_world. Give every color pair a playable plan. Give each faction a separate visual territory. Let the conflict suggest an unusual medium, lighting and palette. Original characters only.',
    challenge: {
      reward: alternative,
      question: 'What would change if you used this reward in one pitch? Any legal pitch can win.',
    },
    contract: {
      ...contract,
      ruleOptions:
        'One object per pitch in the same order, each {event,reward,story}. Use distinct event keys and distinct reward keys. In story write one short in-world sentence (max 180 characters). Show the physical cause AND the benefit through the players’ imagery. This sentence will appear beside the rule.',
    },
    events,
    rewards,
    game,
    restrictions,
  }
}

// Use the same message, session, tool, provider and validator as the normal
// turn, including on retries. Never change a later chapter or editor call.
export function challenge(ask: Ask): Ask {
  return (stage, input, max, images, allowed) => {
    if (!allowed?.includes('design_world')) return ask(stage, input, max, images, allowed)
    const { ideas, history, seed, session, validation } = input as ReturnType<typeof baseline> & {
      session: unknown
      validation?: string
    }
    return ask(stage, { ...invent(ideas, history, seed), session, validation }, max, images, allowed)
  }
}
