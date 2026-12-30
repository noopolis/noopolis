# Local interaction study

## What is being tested

Can a small model follow the people and work in one household without losing track of its own role? A valid action says little about whether the action made sense. Check the attempt, what actually happened, what was heard and what the person did next.

The default endpoint protocol stays unchanged. The opt-in `--structured-actions` mode constrains each decision to one JSON action with fields selected from the available tools. The model may wait, act or speak. A malformed decision has no substitute. The ordinary world checks access. A person can make another attempt if the first failed. The manifest includes `model.actionFormat` and the matched reader checks it. A schema run and an ordinary tool run do not form a matched pair.

## Plan recorded before the local comparison

- Use the box and tape scene, all thirteen agents, 09:20 local time, one simulated second per tick, a decision beat every tick, four wakes of history, deep mind, Jungian preset and adaptive deliberation. Use local Qwen2.5 3B, the same weights and endpoint, a 16,384 token context, one slot, temperature 0.55 and the existing seeded request sequence. The model may still vary between runs.
- Development uses `almagro-local-check-01`, 360 seconds. V70 is `4571976aa`. Use its first sealed recording and two independent blind readings to identify missing checks and guide changes. Log unsuccessful attempts and keep protocol prototypes separate.
- Reserve `almagro-local-check-02` and `almagro-local-check-03` for comparisons, each 600 seconds, same start time and fixture. Keep the first sealed run of each build and seed. Do not read the reserved baseline behavior until the candidate is fixed. If budgets allow, reverse which build runs first on the second seed.
- Use the same final evaluator on both sides. For each seed, get two independent readings with activity and two with speech only, in opposite orders. Ask for evidence before revealing build identity. Readers use the same model family. Votes are judgments on these clips, not independent samples of people.
- Report exposure alongside errors. Count decisions, unresolved outcomes, rejected attempts, lines, word reception, repeated speech, self-address and spoken handles, support for claims and nearby competing actions. Count active work that continues during a new decision. Explain censoring, missing evidence and ordinary alternatives. Check the rest of each household during quiet periods.
- More silence, fewer opportunities, or better agreement with a single corpus cannot establish an improvement. Keep mixed results. Do not tune an aggregate score to the votes or make a claim about the hosted models from local runs.
