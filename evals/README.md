# Evaluating the Game Master

[Compare three Game Masters in Ancient Rome](../docs/gm-ancient-rome-eval.md) · [Headless protocol and replay](gm-rome-bench/README.md) · [Offline System-1 bot eval](bot-bench/results/summary.md) ([protocol](bot-bench/README.md))

The [design study](research/README.md) covers 35 historical sets, the causes of repetition and the current experiment. New writing trials start with the same card-driven designer as production. An explicit saved pitch or the legacy pitch experiment still uses the older contract. Run `node --import tsx evals/audit.mts` to check the published examples or pass JSON paths to compare actual triggers and effects across complete editions. The audit never commissions writing or art.

Read `sim.families` alongside `sim.packs` in a rehearsal. Each row reports opening packs with a member, triggered slots and pairs, and the proportion of triggers from its busiest slot. The paired replay suppresses the leaders’ family text together across up to 32 original games. Compare games with games on that subsample. The opening-pack swap in `sim.pickTension` tests the current bot’s pool sensitivity. Its example is a starting point for human review. `sim.decisions.simultaneousTriggers` reports the 90th percentile and maximum of each game's peak trigger count on the stack.

The [frozen protocol](protocol.md) defines the experiment. [Six draft-night cases](briefs.json) are a first screen for regressions. They cannot certify that a game is fun or that a rare failure is absent. Players' private commission files stay out of this repository.

## Try it offline

From the repository root, use two saved editions made from the same ideas and world seed. Commands accept a World, a wrapped world or a private dashboard receipt. Run on a trusted machine and keep the output directory private. The replay tools do not contact providers.

```sh
node --import tsx --test tests/quality.test.ts
node --import tsx scripts/simulate.mts candidate.json 1024 2505695731
node --import tsx evals/blind.mts ./new-pair incumbent.json candidate.json 128 2505695731
node --import tsx evals/score.mts votes.json
```

Send only the relevant round file to each isolated reviewer, with the same rubric and same-resolution art previews. Use benchmark commissions only. The files include the ideas and creative work. Each order includes the full card file and fresh gameplay measurements, with provider and tool metadata stripped. Scene descriptions alone support a writing review only. Keep the mapping in private.json away from both reviewers.

After both ballots, record paired decisions in a JSON array. One synthetic row illustrating the format follows. For an attempted generation that failed, use an outcome such as `{"missing":"challenger"}`, retain zero completions against the scheduled games, and log the failure. Omit unrun cases. The scorer reports missing evidence and exits nonzero if the candidate cannot advance. The operator checks disqualifications, matched conditions and painted evidence separately.

```json
[{
  "id":"salt",
  "disqualified":false,
  "incumbent":{"games":128,"completed":128},
  "challenger":{"games":128,"completed":128},
  "outcome":{
    "firstChallenger":"A",
    "ballots":[
      {"A":{"strategy":2,"original":2,"brief":2,"craft":1},"B":{"strategy":1,"original":1,"brief":2,"craft":1}},
      {"A":{"strategy":1,"original":1,"brief":2,"craft":1},"B":{"strategy":2,"original":2,"brief":2,"craft":1}}
    ]
  }
}]
```

## Reproduce an iteration

A writing trial uses a dedicated OpenRouter key with a provider-side limit. Export it as `NEON_KEY` from a private store in the operator shell. Each invocation with a new directory starts a billable design. It creates no paintings or public game. The first command below is the only billed step. The ideas file must contain a JSON array of suggestion strings. The seed is fixed in the trial runner. Keep generated checkpoints and anonymous ballots outside the application directory.

```sh
node --import tsx evals/run.mts "$HOME/ideas.json" "$HOME/one-trial"
node --import tsx scripts/examine.mts 1024 90741 "$HOME/one-trial"/turn*.json
node --import tsx scripts/examine.mts 4096 4219801 "$HOME/one-trial/result.json"
```

For a before-and-after comparison, use the first fully compiling file and the final file at the same game count and seed. Skip unplanned checkpoints with no accepted proposal. Retain compiler errors as part of the record. The number of independently drafted pods equals the requested number of games divided by 16 for these runs. Examine sample sizes and pod-level uncertainty alongside each deck win rate. Sparse pairs can have extreme rates. A change to the cards can change which decks get drafted.

The pilot used the optional third argument to reuse a recorded development proposal, including its price. Add the proposal's recorded duration to the trial time. Never reuse one arm’s answers as the other arm’s data. For further development collect new holdouts before changing the candidate. Preserve a dated snapshot of each prompt, tools, game engine and provider configuration. Compare a change against a fixed alternative on equal budgets and include order swaps. Repeat promising runs across several generations. Distinct seeds on a saved file test play variation only.

## What each diagnostic means

* Count inherited Bell slots directly. Normalize cast names, law labels and token plurals before comparing rule text as multisets. A renamed, shuffled edition should match its parent. Scripts reveal timing and effect combinations even if numbers and mode order change. Repeated text can serve a real strategy. Ask which decks want the redundant cards.
* Compare card lines, openings and scene briefs. The foreground-swap control catches a repeated train behind two actors. Compare exact library IDs or sheet tiles separately. Confirm actual visual similarity by looking at the art. Distinct files may be nearly indistinguishable.
* Check contribution evidence for each seat only in card names, scenes and flavor. An absent literal term is worth inspecting. A paraphrase can work beautifully and repeated nouns can still be hollow.
* Inspect gameplay results by pair, opening seat and independent draft pod. Read failed matches first. A bot's preference for a deck and a card's observed game win rate can both be selection effects. Pressure-test an outlier by changing only the suspect card, rerunning mirrored games and asking human drafters to attempt the exploit.

## Research behind the choices

- [Anthropic on evaluating agents](https://www.anthropic.com/research/demystifying-evals-for-ai-agents) separates a run's observable result from the path taken to reach it. We inspect actual matches and count abandoned commissions. Report how often every attempt works when a group only gets one evening.
- [OpenAI on evaluation design](https://developers.openai.com/api/docs/guides/evaluation-best-practices) motivates real-world examples, adversarial cases and tests for ordering bias. The holdout stresses a sparse idea, a crowded table and untrusted text.
- [Anthropic on long-running agents](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents) informs the checkpointed file, explicit work log and tests before a handoff. Completed requests can survive a lost room lease.
- [Anthropic on building tools](https://www.anthropic.com/research/writing-tools-for-agents) supports concise, actionable results. The designer gets bounded examples of suspect slot pairs and aggregate comparisons without prior private briefs.
- [Hamel Husain's applied workflow](https://hamel.dev/blog/posts/evals/) starts with reading actual interactions. The abbreviated flavor lines, Bell reskin and repeated train background became targeted controls. His [judge calibration walkthrough](https://hamel.dev/blog/posts/llm-judge/) motivates written critiques and measuring missed problems separately from false alarms on player-labeled examples.
- [Eugene Yan and collaborators on applied LLMs](https://eugeneyan.com/writing/llm-lessons/) note that pairwise judgments can help with direction even when magnitudes are noisy. We use anonymous, reversed comparisons and count wins, losses and ties. A score gap is not a percentage improvement in fun.
