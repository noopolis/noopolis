# Testing one decision in context

The [reserved comparisons](interaction-holdout.md) stay fixed. This is a separate **development** experiment. In V78–V81, 91 of 93 lines containing a repeated six-word sequence had a sequence of that length somewhere in the submitted input. The matching span in the input need not be the same one that triggered the self-repetition check. For 45 of 93, at least one person heard the matching phrase in full on both occasions, had the earlier words in a verified prompt and had a line presented back to the original speaker between them. This does not establish what they understood, whether the repetition was appropriate or whether the prompt caused it.

## Paired design

Hold earlier events fixed. Use the first 210 seconds of V79 and all 360 seconds each of V80 and V81. Use the original build, weights, settings, actor, seed, action schema, temperature and request history unless a treatment below changes a specific input. Only the original recorded actions ever enter the replayed world. An alternative choice says nothing about whether it would have succeeded or what would have happened later.

- **Control B** submits the reconstructed request unchanged.
- **History H** changes earlier assistant messages consisting of a local `say` decision. Keep the assistant role, words, other arguments, subsequent result and chronology. Present the decision as an earlier attempt to speak aloud, in prose. Leave texts, posts, failed attempts in the current decision, observations and other actions alone.
- **Temperature T** changes only temperature from 0.55 to 0.85.

Only use decisions with a prior local speech action in the retained assistant history. For each source select six decisions with six-word self-reuse, six other spoken lines, four physical actions and two waits. Within each group prefer people represented least so far in that group, breaking ties by ascending numeric request seed. Cycle through BHT, HTB, TBH, BTH, THB and HBT. The resulting 54 rows cover nine, ten and seven people by source. The plan was fixed before making new requests. Local plan file SHA-256 `c5097026be46ed0a23d022dc7564a4dc032825d72e8743c719c901e5cf89ad27`.

Check the agreement of fresh controls with the recorded actions. Report empty or malformed choices. Count exact repeats and six-word reuse against the speaker's actual previous five minutes, new speech, silence, changed physical choices and attempts outside the available channels. Treat retention of a physical verb separately from selection of the same object, destination or duration. Check whether the language and responsibility are appropriate to that moment. Simply replacing speech with waits or actions cannot demonstrate better conversation. These cases are deliberately enriched for repetition. Keep them out of population rates and require a fresh continuous recording for a simulation claim.

## Reconstructing requests

A local test adapter matched a structured action request to a recorded explicit command by the per-person seed and round. It substituted a response containing only the recorded verb and arguments, with no remote service. One request for each recorded command must match uniquely. A replay passes only after a byte comparison of the world events and body frames over the chosen interval. Reconstruct alternative inputs in memory. Never send the original prompts to the judges.

Returning actions immediately changed 30 of the V80 frames. Two responses from different rooms on the same tick could arrive in the opposite order, which changes line identifiers. Preserving the order of verbs alone restored all frames but still permuted 13 log entries. Letting one same-tick action settle before delivering the next reproduced all 641 V80 events and 360 frames, and all 968 V81 events and 360 frames. There were 92 and 137 matching requests respectively. Timing of concurrent completions can matter even with fixed simulation time.

V79 had 212 requests and 211 explicit commands. The replay stopped at second 217 when Elena's first recorded command was round two. We lack the response to round one. The earlier clean interval reproduced all 1,095 events, 210 frames and 151 requests. No invented reply fills the gap. Exact reconstruction of recorded outcomes does not establish byte identity of past requests, which were not saved.

## Reading alternatives

For each of the 54 situations compare the new B reply separately with H and T. Count equal choices, including arguments, as automatic ties. Do not ask readers to judge missing, invalid or blank speech. Account for these cases separately. On every other pair use two new readers with the alternatives reversed. Each reader sees only one version of the comparison. Shuffle case order and randomize the first presentation independently by case. Allow ties and abstentions. Count reversals as disagreement. Keep the four source groups separate as well as the overall counts.

The short record gives the person's name, age, occupation, location and up to 90 seconds of their own local words, attempts, task changes and verified spoken input. A received entry is shown at the prompt time, with the original onset in parentheses. Across these windows 30 of 222 entries contain only partial words. The same event can appear in multiple windows. Keep only the words that reached the listener and preserve gaps. Omit surrounding descriptions and any later consequences of the choice. The windows are incomplete, can overlap and come from only three runs. The reader has less information than the agent.

Assess each next decision by how it fits what just happened and who is making the choice. Give the case number and the strongest counterexample. Check agreements and disagreements manually. Wording changes alone provide little evidence. Prefer a candidate for a continuous trial only when the context readings, repeat counts and retained physical choices make a useful case. Do not use any votes to choose the size of the measurement window or change how repeats are counted.

## What happened on the 54 decisions

All 54 new controls reproduced the recorded choice and arguments. All 162 responses parsed, with no blank line, forbidden channel, self-address in the recipient field or truncated response. The development sample deliberately overrepresents repetition. The table describes these decisions only. A line without a repeated span can still repeat an intention.

| Choice | Spoken / eligible | Reused / whole | Other spoken | Words | Wait | Physical | Original physical still physical / same verb / same arguments |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Control | 36 / 35 | 18 / 7 | 18 | 469 | 6 | 12 | 12 / 12 / 12 |
| History | 33 / 32 | 15 / 5 | 18 | 419 | 3 | 15 | 6 / 3 / 3 |
| Temperature | 32 / 30 | 7 / 2 | 25 | 401 | 9 | 13 | 10 / 8 / 8 |

Of the original 18 repetitions, temperature produced ten other lines, six repetitions and two waits, with one new repetition elsewhere. History produced eight other lines, seven repetitions, one wait and two physical choices, with eight new repetitions elsewhere. History changed five of the original physical actions into speech, four of those repetitive. By source V79, V80, V81 the repetition counts were 6/6/6 in control, 5/4/6 in history and 3/1/3 in temperature.

### Context readings

Four fresh agent readers, two per comparison. Each saw the actors and attempts in one randomized order, with the other reader seeing the opposite order in every case. Checked all 178 displayed ballots against the underlying choices. A shared tie can mean two bad decisions. A split covers any disagreement, including one reader voting tie or abstaining. No pair was excluded.

| Comparison and original group | Identical | Both prefer change | Both prefer control | Both tie | Both abstain | Split |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| History, repeated | 1 | 7 | 5 | 5 | 0 | 0 |
| History, other speech | 0 | 5 | 10 | 0 | 1 | 2 |
| History, physical | 3 | 1 | 6 | 0 | 0 | 2 |
| History, wait | 1 | 0 | 5 | 0 | 0 | 0 |
| **History, all** | **5** | **13** | **26** | **5** | **1** | **4** |
| Temperature, repeated | 1 | 5 | 2 | 3 | 0 | 7 |
| Temperature, other speech | 0 | 9 | 6 | 2 | 1 | 0 |
| Temperature, physical | 8 | 1 | 1 | 0 | 2 | 0 |
| Temperature, wait | 5 | 1 | 0 | 0 | 0 | 0 |
| **Temperature, all** | **14** | **16** | **9** | **5** | **3** | **7** |

The two readers individually preferred history to control 15 to 26 and 13 to 29. They preferred temperature 18 to 10 and 20 to 12. By source, joint preferences for temperature versus control were 6 to 2, 6 to 2 and 4 to 5. Seven disagreements in the temperature test were all in the repetition group, including three opposed votes. In one, Tomás had heard fragments about checking and picking up something. Neither proposed order of errands clearly followed. The one opposed history vote involved Bruno leaving for a bedroom before either acknowledging Dad or reading a drawing book. No inference about a population of people or a population of judges follows.

- **When repetition helps.** History case 29 repeats eggs that Tomás twice missed in his shopping plan. Temperature case 35 repeats a commitment to a different parent. Both readers recognized the change of listener.
- **When the metric misses the point.** In temperature case 12 both versions promise to check the kettle for the fifth time. In case 22 both miss the status or owner of a nearly finished drawing. In case 34 a fresh claim that coffee was sorted had less support than a repeated intention. In case 14 volunteering to start it while Julián takes the dog made more sense than changing rooms.
- **Where to look next.** Inspect promises that survive paraphrase, whether the audience changed, claims of completion, and which person now owns the job. Keep these separate from the literal count. The readers are agents from one family and share biases. Even a unanimous decision can be wrong.

### Decision before the next continuous trial

Drop H. Test temperature on Qwen using the existing local scene, all thirteen people, the structured protocol and the same weights, seed 01 and 360 seconds in development. Use one build with explicit settings of 0.55 and 0.85. Compare the first complete recording of each, control first. Retain failures. The earlier default remains 0.55. Changes to the temperature of a body choice must leave reflection, native tools and browser runs alone.

Use both views and both orders of the [reserved comparison](interaction-holdout.md) with fresh readers. Inspect each minute alongside valid and failed decisions, tasks, gaps, short responses, address, delivery, repetition, shared plans and follow-through. Check loss of useful speech or action, invented progress and role mistakes. A reduction in literal repeats alone cannot select a change. If the continuous trial warrants further testing, reserve seeds 04 and 05 of the same scene for ten minutes each. Use control first on 04 and the alternative first on 05. Keep any later prompt experiments separate from this temperature comparison.

### Reproduce the contrast

Run the same [local command](interaction-local.md#reproduce-the-clips) twice from one revision. Keep `--structured-actions`. Supply `--action-temperature 0.55` on one run and `--action-temperature 0.85` on the other. Use separate empty output paths. The decimal range is 0 to 2, subject to endpoint support. Both values must be explicit, even for the default. The manifest records the requested value. A remote service may ignore it.

```sh
pnpm eval:blind "$CONTROL" "$ALTERNATIVE" --scene "$SCENE" \
  --matched --contrast-temperature --counterbalance --out "$PANEL"
pnpm eval:blind "$CONTROL" "$ALTERNATIVE" --scene "$SCENE" \
  --matched --contrast-temperature --counterbalance --speech-only --out "$SPEECH"
```

Ordinary `--matched` includes the temperature. The contrast requires two different recorded values, matches the other settings, and rejects legacy captures without explicit values. The receipt cannot establish the weights behind a model name, the source revision or that the returned choices were sampled at the requested value. Verify the revision and local model digest separately. Keep the keys and the raw data away from readers.
