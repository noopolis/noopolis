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

| Choice | Spoken / eligible | Reused / whole | Other spoken | Words | Wait | Read | Physical | Original physical still physical / same verb / same arguments |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Control | 36 / 35 | 18 / 7 | 18 | 469 | 6 | 0 | 12 | 12 / 12 / 12 |
| History | 33 / 32 | 15 / 5 | 18 | 419 | 3 | 3 | 15 | 6 / 3 / 3 |
| Temperature | 32 / 30 | 7 / 2 | 25 | 401 | 9 | 0 | 13 | 10 / 8 / 8 |

Of the original 18 repetitions, temperature produced ten other lines, six repetitions and two waits, with one new repetition elsewhere. History produced eight other lines, seven repetitions, one wait and two physical choices, with eight new repetitions elsewhere. History changed five of the original physical actions into speech, four of those repetitive. Its three requests to read replaced two waits and one spoken line. A read can be followed by another decision. The alternative ends before that result. By source V79, V80, V81 the repetition counts were 6/6/6 in control, 5/4/6 in history and 3/1/3 in temperature.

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

## Checking repeated intentions after the decision study

A fifth promise to check the kettle can sound bad even with different words. The [new diagnostic](../packages/model/src/measure/repeated-work.ts) compares the same speaker's English first-person future verb and detail word. It reuses the [existing vocabulary](../packages/model/src/measure/first-person-reuse.ts). Keep the most recent matching line strictly earlier and within 300 seconds. Count one hit per later line, even for lists. Count a third mention only if one detail in the selected pair appears on at least three lines in that window. Exclude messages, uncertain line identifiers from receipt evidence and simultaneous starts from the match. Changing rooms need not start a new conversation.

Search the [timeline](interaction-study.md#inspect-one-recording) for `own future` and `no six-word hit`. For the additional pairs it highlights the two spans. The listener must have both spans in full for the common listener count. Earlier prompt evidence must precede the repeat. Separate this from an explicit change of target. An unrelated task start can intervene. A person can be repeating a promise because a task failed, because the first attempt to communicate failed, to update a family member, or for many other reasons. No automatic penalty follows.

### Development evidence before extending the wording rule

The twelve V70–81 pilots contain 979 spoken lines. There are 364 with a recognized future and 267 with at least one earlier eligible line by the same actor in five minutes. Of 185 matches, 98 have at least three mentions. On 122 a listener had both spans intact, on 102 at least one such listener had the earlier span in a verified prompt before the repeat, and 16 had an intervening task start. Both lines have explicit recipients in 94 cases, different in seven. Among 51 later lines missed by the six-word check, 41 have a common listener with both spans intact.

From the 128 eligible later lines without a six-word hit, keep the chosen match or, on a miss, the earlier eligible line with the greatest Jaccard similarity of normalized word sets, breaking ties by recency. Deduplicate speaker and both normalized texts. In the resulting 120 cases, present only the same speaker's two lines and times. Two fresh readers saw the cases in reverse orders. Each assessed the same specific personal intention, allowing joint work, partial restatement, a changed time and added detail. They did not judge appropriateness.

| Selection | Both yes | Both no | Other |
| --- | ---: | ---: | ---: |
| Verb and detail matched | 46 | 0 | 1 |
| No match, similar earlier line | 18 | 50 | 5 |

One uncertain match compared checking on a class with checking a class list. Both readers found a missed recurrence in a plan to pour mate **and** start checking a lesson plan. Other misses include joint work, pronouns and references to something checked before or after an errand. Some readings are generous. Checking supplies and checking a class list can be different jobs. The selection omits later lines without an eligible first-person future. These figures cannot estimate recall across all dialogue.

### What human transcripts can tell us here

Run `pnpm --silent eval:exchanges --reserved` with the [dinner sources](interaction-calibration.md). In ten development dinners there are 46 eligible lines with nine opportunities. The ten check dinners have 52 and four. Neither group has a match. The English wording filter is narrow, and the transcripts lack listener receipts. Thirteen opportunities give no reliable target rate.

Keeping recorded times and speaker identities, replace two turns by the same speaker with one of three fixed pairs. Across 41,074 development and 46,111 check opportunities, the diagnostic caught every inserted alternative. It flagged none of the changed object, negated, or changed speaker controls. The six-word rule missed the three pairs throughout. The broad rule also matched hot tea to hot coffee every time. These repetitions of a few fixtures test implementation. They do not establish accuracy on natural language.

### Further test specified before the next reading

Keep the broad diagnostic for comparison. Separately try matching a more complete object phrase and recognizing a second task or explicitly joint work. Check the 120 development pairs again, including the class and lesson cases, and report tradeoffs. Keep uncertain judgments. Never change the frozen comparisons, use a repeat as an error by itself or use human word counts as a reward.

Use the separate local model series as a new reading sample once available. Exclude normalized pairs already judged here. For each rule, pair each matching line with its latest earlier match in five minutes. Keep the union of those pairs. For lines with an opportunity and no match under either rule, include the closest lexical neighbor among the candidate earlier lines as above. Keep matched and missed examples separate. Fix the rule before exposing these cases to the readers. Use fresh readers in both orders and retain ambiguity about duties and changes in context.

### A second wording rule

The [phrase comparison](../packages/model/src/measure/work-phrases.ts) keeps up to four detail words with a verb. It can find an explicit joint plan and a second job in the same clause. It recognizes some references to starting a named task. A pronoun supplies no object. This still misses paraphrases, negation outside a clause and indirect references. It can flag suggestions, reported speech, predictions and different jobs. The previous comparison and the original six-word count remain available. Search for `repeated action phrase` for additional pairs. When both shorter rules select the same two lines the timeline lists the broad cue once. For listener evidence on a longer span, use `conversation.repeatedWork.phrase` in the audit.

On the same 120 development pairs, this rule selected 53 pairs, all judged positive by both readers. It retained 45 of the 46 agreed positives from the broad check, gained eight and dropped the uncertain class example. It also dropped a kettle check modified by “real quick”. It still missed ten agreed positives from the other group, plus that one. These are in-sample results on pairs selected with the earlier rule. A later line may select a different antecedent during a full scan.

With the same dinner controls, the new rule kept all three planted patterns and excluded the hot tea versus hot coffee case throughout, in addition to excluding the changed object, negation and speaker controls. Ten development dinners now have 104 eligible lines, 19 opportunities and three matches, with two missed by literal repetition. Ten check dinners have 95, 18 and one, with no additional match. These are still few examples. Expanding the rule changes who enters the denominator.

## Offline reconstruction command

Use a sealed structured endpoint run with an explicit action for every model response in the interval. From an installed workspace, run the [replay command](../packages/noopolis/scripts/interaction-replay.ts) with the original project directory and the original mind, clock and body options. The example uses the six-minute local study settings. If the current source differs from the run, `--engine-root` loads executable code from a trusted, installed checkout of the original revision. It is optional. A recording cannot supply that path.

```sh
pnpm --silent eval:replay "$RUN" "$PROJECT" --engine-root "$ORIGINAL" \
  --start-minute 560 --beat-ticks 1 --llm-agents all --history-wakes 4 \
  --mind-preset deep --psyche jungian --deliberation adaptive --sample
```

The seed, model name, tick scale and any explicit action temperature come from the capture. Use `--ticks 210` for the V79 prefix. The command verifies the entire source, including the tail outside a selected prefix. Its process supplies the original choices in memory, blocks provider calls and removes the temporary output on exit through the normal cleanup path. A request without a recorded command, an extra reflection or a different temperature stops the replay. Some concurrent responses need time to settle. The ordering heuristic can fail on a busy machine. The tool accepts a reconstruction only after the recorded settings match and every byte of the selected events and frames agrees. It does not certify unrecorded prompts or hidden state.

`--sample` adds one-based positions in the sequence of verb records, group labels and the treatment order. It looks for earlier local speech in each reconstructed request. It returns fewer choices when a group runs short. Keep the output private. The command does not run the alternative treatments or write the request bodies.

The command reproduced all 380 requests' recorded actions, 2,704 events and 930 frames in the three study intervals. It selected exactly the same 54 cases, groups and orders as the pre-inference plan. The full V79 run failed after delivering 156 commands. Using V80-style code on the V79 prefix also failed, at event 842, a network message at second 167. Under the original V79 code the 210-second prefix passed.

### Could the speaker select the job?

Add `--offers --destination kitchen` to the offline replay. For each [possible plan](interaction-calibration.md) mapped to a task, find a single local speech command by that person at that time. Read the explicit list of `use` actions on that request and the first request by the same person on a later tick. An optional destination checks the explicit `go` list separately on that later request. A missing or ambiguous link, a missing request, an unreadable menu and a task absent from a list are different cases. A listed choice could still fail. A destination says nothing about whether the speaker was trying to get there.

In the same three intervals 18 of 110 possible plans mapped to a task, 15 to checking the fridge and three to boiling water. Six listed the action on the request that produced the speech. Sixteen had a later request within the interval. Five listed the corresponding job again. Three of these five had no clear time and two referred to later. None picked the job on that next request. For the other eleven, the request listed a move to the kitchen and none chose that move. These observations agree with a separate inspection of the reconstructed menus. The 54 sampled cases and their treatment order stayed the same.

In the V80 pilot, five of the six mapped lines were Tomás speaking from the living room. The later requests offered a move to the kitchen. Inés was already in the kitchen when she spoke at 09:21:20. She could select the action then and had no later request in the recording. No clock or menu makes either person's words a deadline. Count repeated statements separately and read the subsequent behavior before diagnosing a problem.

## Next development check on responsibility

The earlier readers found plausible individual lines that gave someone another person's job or assumed an unfinished task was done. On the same 54 situations reconstruct the unchanged choice again. In the other request replace only the last action cue with “Consider who said what, who offered to do it, and what has actually happened. Choose your own next step. You can act, speak or wait. Reply in JSON.” Keep the seed, temperature, history, available actions and their order fixed. Use the earlier six orderings with H replaced by this cue and T removed. Neither response enters the world.

Compare controls to each original decision and reader judgments in both orders. Include identical decisions, failures, changed physical work and lost opportunities to speak, along with repetition and possible changes in responsibility. A candidate warrants a new sample only if both readers prefer it more often than the control individually, joint preferences also favor it, and inspection of the choices shows no substantial loss of grounded action or conversation. Use other decisions and people where possible before considering a continuous trial. The same sample helped motivate the idea, so keep it separate from confirmation.

Separately, on V79 reconstruct Elena's first request at tick 217. Stop the comparison immediately after the observation that calls for a choice. A local probe can compare the original schema with a minimum length of one, then minimum and maximum lengths from the tool contract. Log only the selected operation, validity, field lengths and completion status. A fresh reply has no bearing on the contents of the historical gap.

## When two people offer to do the same job

Martín says he will get Bruno's notebook. Four seconds later Vale says she will get it after breakfast. The [two-offer check](../packages/model/src/measure/shared-work.ts) finds the most recent matching action phrase from a different person in the same room within five minutes. Count one opportunity per later line with an earlier eligible line by someone else. Check for a singular future on each side of the same action. Check whether the second speaker had received the complete matching phrase including the subject in a verified input by then. A person might mean to help or disagree. Search for `two personal offers` to inspect the wording. A prior matching phrase in the same room from the second speaker can also indicate they had already volunteered.

Across twelve development runs, 519 lines gave 381 opportunities and 183 matches, including 92 personal pairs. The second speaker had the first phrase in an earlier input in 70 and had offered before in 63. The broader cross-speaker verb and detail check already linked 86 of the 92 pairs. In four reserved Qwen runs there were 226 lines with 182 opportunities, 99 matches and 44 personal pairs. Of these 43 had verified input, 28 an earlier offer and 37 a link from the broader check. V80 seed 02 alone accounts for 30 of the 44. All 136 personal pairs had both word spans linked in the timeline. Sixty-three older recordings supplied only two opportunities and the four Llama recordings supplied none.

Two blind readers per sample saw only pairs of lines, in opposite orders. They distinguished two individual intentions about the same step from a joint proposal, unrelated jobs and uncertainty. Retain all distinct personal pairs, some other matching phrases and nearby pairs with shared keywords. Include conditional offers and the same job at a different time. The sample is enriched for the detector, and the development list clustered personal offers near one end. The next reading excluded exact pairs from that list and shuffled independently of selection.

| Sample | Personal pairs both endorsed / flagged | Other matching pairs both called joint | Extra personal pairs agreed among other examples | Agreement |
| --- | ---: | ---: | ---: | ---: |
| Development | 78/78 | 33/36 | 1/46 | 159/160 |
| Reserved Qwen recordings | 38/38 | 19/19 | 3/33 | 88/90 |

The three additional pairs involve getting versus grabbing snacks. An earlier miss was a plan to be at the market soon. We had used these recordings to examine other questions. These are fresh readings of familiar recordings. Neither set is a test of the overall quality of the simulation.

On [20 CHiME-6 dinners](interaction-calibration.md#calibration-design), 199 eligible lines yielded 39 opportunities, two matching phrases and no two personal offers. Joining nearby contributions gave 41 opportunities with the same counts. The 16 unlocated dinners are pooled by session. Do not use this small sample to infer a normal rate. In 56,769 speaker changes within the time window the [controls](../packages/model/scripts/interaction-controls/exchanges.ts) distinguished the same two inserted examples each time and excluded changed objects, same speakers and negation. Only timing, location where available, and speaker changes come from the transcripts for those planted cases.

The previously planned check on **one person's repeated plans** yielded no new pairs in the four Llama recordings. Apply the same fixed selection to the two V82 Qwen development runs, excluding the earlier rated examples. Keep this as another development reading.

## Temperature over six continuous minutes

**Keep 0.55.** Both speech readers chose 0.55. Both readers of activity plus speech chose the second file, one for each setting. Two additional readers with the first verified appearance in a decision marked also split, each picking the second file. All six had moderate confidence. All 53 short excerpts matched the line and onset time. These are six readings of one pair. There is no case here for advancing temperature alone to the two reserved seeds.

The first two runs on `67b751401` followed the [development plan](#decision-before-the-next-continuous-trial). For 0.55 the sequence of all 92 commands, arguments, outcomes and times per agent matched V80. All 56 spoken lines, all 88 decision observations, all 76 heard events and all 11 task endings matched after removing generated line and task links and comparing same-time events without regard to their order. Julián and Alma at second 50, then Tomás and Alma at second 71, finished in opposite orders across rooms. The raw logs differ.

| Same six minutes, 13 people | 0.55 | 0.85 |
| --- | ---: | ---: |
| Model calls / recorded attempts | 92 / 92 | 153 / 153 |
| Decisions / unresolved / refused attempts | 88 / 0 / 0 | 150 / 0 / 0 |
| Wait choices | 9 | 17 |
| Tasks completed / interrupted / unfinished | 8 / 3 / 2 | 9 / 5 / 3 |
| Full quiet person-minutes / before first decision | 34 / 6 | 30 / 6 |
| Spoken lines / with 1–3 words | 56 / 0 | 90 / 0 |
| Six words reused / comparisons | 9 / 40 | 13 / 73 |
| Same-person verb and detail / comparisons | 8 / 11 | 8 / 20 |
| Same-person longer phrase / comparisons | 9 / 18 | 16 / 34 |
| Two personal offers / comparisons | 1 / 18 | 3 / 36 |

Each recording had 360 body frames, zero empty speech requests, zero blank responses and no excess rounds. Neither passed the listener check. Neither had a grocery payment. The additional 34 spoken lines and one extra completed task do not settle whether the longer exchanges made sense.

- **09:20** In the [reproduced control](interaction-endpoint.md#v80) the Sosas start writing. Alma wants to show Bruno her drawing. At 0.85 Bruno suggests marking the walls, moves into the kitchen with Martín, and Martín starts drawing.
- **09:21** Diego receives Alma’s original request when he answers at 09:21:07, 17 seconds after it started. Her intervening offer to go alone at 09:21:06 reaches him at 09:21:13. The timing does not support treating his first reply as an answer to both. At 0.85 Vale takes Bruno’s pencils. Two drawings stop one second later. Tomás finishes checking the fridge and starts boiling water.
- **09:22** At 0.55 Julián reads and Tomás looks outside again. At 0.85 Lucía checks the fridge. Rosa repeats a line without a recorded listener.
- **09:23** At 0.55 Lucía finishes boiling water and echoes Diego's dough offer. At 0.85 the water finishes boiling for Tomás. Lucía directs the same flour proposal at Alma at 09:23:30 and 09:23:37. Alma’s reply reached Lucía's input before the second line. Lucía takes Alma's pencils at 09:23:57.
- **09:24** At 0.55 Martín resumes writing for three seconds before looking outside. At 0.85 Vale completes her drawing. Martín mentions scissors at 09:24:53. Bruno receives it and asks him to get them four seconds later.
- **09:25** The control has one decision, Martín starting to write. At 0.85 Martín answers Bruno, then repeats the plan to fetch the scissors. There is no recorded retrieval. Alma finishes getting a snack. There is no evidence of which fruit, if any, she got. Mara and Julián return to morning coffee. Nobody has left for the shop.

### New reading of one person's intentions

Of 33 distinct pairs remaining after the [earlier selection](#further-test-specified-before-the-next-reading), seven came from the control. The broad phrase check matched ten pairs. Both readers saw the same intention in nine and split between yes and uncertain on getting flour and bread versus getting them ready. The brief check found four of those nine. Of the other 23 pairs both readers endorsed ten, rejected nine and left four with at least one uncertainty. Misses included get versus grab, fruit versus apples and putting the kettle on versus heating tea. Both readers included shared proposals. Whether “fresh ingredients” and “bread and veggies” describe the same step is debatable even though both readers accepted that pair. This sample tells us about these selected examples, not the frequency of repeated plans across a recording.

### Next check before measuring the dinner transcripts

A series of agreeing and offering can feel repetitive even if all jobs and words differ. Count runs of three or more adjacent contributions with English first-person future or joint suggestion wording in one room. Require a change of speaker within 30 seconds at each step. Separately count conventional agreement openings. Test raw and joined contributions. Distinguish earlier words actually presented in time from a possible overlap. Inspect intervening physical choices separately. Compare to the same 20 dinner transcripts and to planted sequences with changed rooms, speakers, pauses and interrupted wording. A sequence may describe good coordination. Keep it a way to select examples for reading.

## Test of a shorter action cue

Several readers preferred a conversation ending to another full agreement. The second cue experiment changes only the final instruction line after the actor's name, keeping every system instruction, including the existing permission to use a fragment. The replacement is “Choose one action for this moment. Act directly when you can, or wait. If you speak, use the words you would actually say to this person now. A short reply can be enough. Reply in JSON.” Use the [same 54 decisions](#paired-design) as the responsibility experiment. Reconstruct the unchanged baseline again. In the six scheduled orderings remove H and put the new cue in T's position. No answer changes any later decision.

Assess both experiments with the same two reading orders and the [same decision rule](#next-development-check-on-responsibility). In addition to the original measures, count short, future and agreement phrasing on spoken outputs. Record both the number spoken and the number of decisions. A different short response can be bland, dismissive or inappropriate. The response has to fit the situation. Keep the two experiments separate even when the controls match.

For a cue that passes development, test the unchanged cue on the V82 recording at 0.85. Use its original temperature for both requests. Take up to twice the number in each original stratum with the same selection procedure, leaving shortages unfilled. Do not revisit the V82 control as fresh confirmation because it reproduces V80. Reject a proposed change if better individual choices come with a substantial loss of useful interaction. Any improvement on the replay still needs a continuous comparison with new readers.

### Run a controlled decision comparison

The regular `eval:replay` command remains offline. For an alternative instruction use `eval:decisions`. Set `RUN`, `PROJECT` and `ORIGINAL` as for replay and use the settings of that recording. The following example requests up to 36 cases. It prepares and validates both forms in memory without contacting a model.

```sh
CUE='Choose one action for this moment. Act directly when you can, or wait. If you speak, use the words you would actually say to this person now. A short reply can be enough. Reply in JSON.'
pnpm --silent eval:decisions "$RUN" "$PROJECT" --engine-root "$ORIGINAL" \
  --start-minute 560 --beat-ticks 1 --llm-agents all --history-wakes 4 \
  --mind-preset deep --psyche jungian --deliberation adaptive \
  --cue "$CUE" --batches 2 --slot T --dry-run
```

For a local inference run, replace `--dry-run` with `--local-port "$PORT" --digest "$DIGEST" --out "$TRIAL"`. Choose an Ollama server on 127.0.0.1 with local weights, its full model digest, and a new output directory. The model tag comes from the recording. The runner checks the digest before and after. The previous default cue must match the entire final line of each request. Use `--original` for a different original line. The default `--batches 1` selects up to 18 cases. `--slot H` or `--slot T` selects the corresponding position in the balanced orders. All other settings and the seed are identical in each pair. None of these submissions enters a live trajectory.

Treat the directory as private. The program saves counts and command positions, both reader sheets and their key. The sheets include local utterances and attempted actions. Nonlocal messages, private deliberation, hidden words, full requests and failed replies are omitted. A result lacks a usable pair if either response is empty, invalid, unfinished or unavailable. Preserve these failures in the denominator. Count identical decisions separately and read the number of exact matches to the original even for the baseline. A low match rate casts doubt on an interpretation about those particular decisions.

Give `first.txt` and `second.txt` to separate readers. Each votes in case order with A, B, T for a tie or U for unclear, one letter per case without spaces. The order of cases stays fixed. The alternatives reverse. To check both complete ballots against the saved sheets and key, run `pnpm --silent eval:decisions --score "$TRIAL" --first "$VOTES_ONE" --second "$VOTES_TWO"`. Score only a completed trial with `result.json`. Review disagreements, the strongest objection and omitted evidence separately.

The world can record the effect of a choice before the verb that produced it. A synthetic same-tick test caught a draft reader showing the answer in the context. The [reader](../packages/noopolis/scripts/decision-panel.ts) now limits spoken words and task transitions to events before the decision input. Explicit earlier attempts in the same decision may appear. The older 54-case experiment already cut its evidence at the input.

### The missing request at second 217

A separate local probe replayed the first 156 commands in V79. It matched the 217 complete frames and 1,129 events before the missing response. Given the recreated request, the same weights returned a schema-valid speech action with a channel field with 37 characters of text. The same was true after adding a minimum length of one to four free string fields. Neither result tells us what Elena's first response was in the recording.

Applying the original tools' upper bounds as well (4,096 characters of text, 256 for the other fields) failed. The local Ollama 0.13.5 grammar parser rejected the repeat count, its model process exited and the request returned HTTP 500. No choice was scored for that condition. The local service reloaded the weights on the next run. Keep length checks in the consumer. No model or engine change follows from this single missing request.

### Verification of the comparison command

A synthetic endpoint test on all 360 seconds of V82 at 0.85 first replayed its 1,089 events and 153 commands. Both calls were made for each of the 34 sampled cases. Supplying the recorded action for the control and always waiting for the alternative gave four identical pairs, 30 visible differences and no invalid replies. Two reversed ballots always selecting the control returned 30 shared control choices. This tests the workflow. It provides no votes about behavior. The [reader](../packages/noopolis/scripts/decision-rating.ts) rejects an incomplete trial, a key differing from the completed run, a sheet that no longer matches that key or a partial ballot.

## Responsibility reminder on the development sample

**Keep the original instruction.** As [specified](#next-development-check-on-responsibility), the original and the responsibility reminder were both submitted anew for all 54 selected decisions. The original reproduced every choice exactly. Both methods finished every case with a valid choice. The reminder reduced six-word repeats from 18 to 10. It gave 33 spoken choices instead of 36, 15 physical ones instead of 12 and the same number of waits (six). It lost 11 prior repeats, including nine replaced with different wording, but introduced three new repeats. Fourteen pairs were identical.

One reader preferred the reminder 18 times and the control 14. The other preferred the reminder 15 times and the control 16. Both picked the reminder on 14, the control on 13, a tie on three and unclear on four. They differed on six. They both favored going to the kitchen after proposing breakfast and starting to sew at the table instead of promising again. But they also preferred keeping the original fridge proposal to repeating the drawing plan, and waiting to getting up from a bed the child had never been shown entering. On the 18 originally repetitive decisions there were four shared preferences for the reminder and five for the control.

The units are recorded choices from three runs with a shared starting seed. Of 54, there are 48 distinct triples of actor, tick and request seed. Among the 40 differences shown, four pairs of cases had identical visible context. Only one repeated both the visible context and both choices, with the choices reversed. Each reader changed preference on that repeated comparison about eggs and thermometers. Both presentations produced disagreement. Removing either leaves the shared preference counts unchanged. These are descriptive judgments on a selected sample. The two individual readers did not both prefer the reminder, so it does not qualify for further trials.

## Shorter reply cue on the development sample

**Reject the [shorter reply cue](#test-of-a-shorter-action-cue).** The fresh control reproduced every one of the original 54 decisions. The alternative made 42 spoken choices, six waits and six physical choices. There were no invalid or blank results. Of the original twelve physical choices, it replaced six movements with speech and two with waiting. It added two new physical choices. Six-word reuse fell from 18 to 13 and exact copies from seven to two, but total spoken words rose from 469 to 524.

The first reader preferred the control on 20 decisions and the new cue on 17. The second preferred the control on 22 and the new cue on 13. Their shared choices were 19 control, 13 alternative, two ties and four unclear. They differed on six and ten were identical before reading. Both liked acknowledging an answer from Julián instead of asking him the same question again. Both also preferred Mara moving to the kitchen over promising again to get the coffee supplies. On physical choices there were five shared preferences for the control and two for the replacement.

Neither this instruction nor the responsibility reminder qualifies for a new confirmation sample. Both readers on this comparison mentioned uncertainty about room connections or visible object state. A legal destination does not establish what is there. The next improvement to the sheets should give a reader verified choices available at the input, with no inference about unseen items or what happened next.

## How much should the reader see?

The first comparison includes history, room, occupation and received words. The new [menu excerpt](../packages/noopolis/scripts/decision-offers.ts) adds destinations, possible pickups and object-action pairs taken from each exact request schema. Give it to readers when using `eval:decisions`. To inspect the same information without inference, add `--choices` to `eval:replay`. The command returns command numbers and filtered choices after a successful reconstruction. An absent or malformed menu is null. Keep the output private. The excerpt excludes free strings, channel, contact and financial choices. It does not establish that a path is clear, the person can see into another room, or an attempt will succeed.

**Design before reading.** Use the cases with at least one physical option from the two final-line trials. There are 20 displayed comparisons and 18 distinct combinations of context and two choices ignoring order. Keep the first occurrence. Verify the menu for each displayed command by replay. Make two new panels in the same shuffled order, with and without the excerpt. Keep the assignments identical in the two panels and reverse them for a second reader in each panel. Use four fresh readers. Check shared preferences, abstentions, ties and disagreement. Inspect any shift in preference and any confusion between listed choices and verified results. Agreement alone cannot validate a preference. These extra readings cannot reopen either failed instruction trial.

### Plans to fetch something

The existing task check mapped one of the 39 first-person plan lines in the higher-temperature run. It can link boiling water to an activity, but fetching something normally leaves an item or shelf record. Test a separate English cue for a speaker mentioning a specific physical item they say they will get, fetch, collect, grab or pick up. Do not give credit for a promise alone, for an object already owned, or for a shop selection as if it were a completed purchase.

Use a first sample from the twelve structured development runs. For a second reading use older recordings and the original reserved comparisons, excluding the temperature pair that motivated this check. Remove identical wording across the two samples. For each sample seek 40 distinct local lines containing a first-person future with a possible retrieval verb and 20 other first-person futures. Include simpler wording and likely misses. Fix the rule before reading the second sample. Have two agents independently mark whether the speaker proposes personally obtaining a named physical item. Include unclear and disagreement. This enriched sample can probe mistakes in the wording rule. It cannot estimate the fraction of all retrievals people intend.

Check same-speaker pickups, shelf selections and ledger entries separately within five minutes. Count the underlying events once if the same line names several items or multiple lines lead to one event. When replay is available, also check whether a matching item was listed for taking in the initial or a later request. Keep partial observation, other people, an unfulfilled request, a rejected attempt and a missing action distinct. Use the dinner recordings only for the frequency of the wording. They do not label item transfers.

### Did the menu change the reading?

All four readers made the same judgments after reversing the assignments. On the 18 distinct comparisons they preferred ten alternatives and seven controls and all marked the same case unclear. There were no ties. In the unclear case, the availability of both looking through a window and closing it did not tell the reader why Bruno would do either. In another, a choice to get up from bed did not establish that the character was in it. The menu supplies an audit trail without changing the evidence about what the character actually did.

All 380 original commands were reconstructed across the three intervals. Each physical option in the 18 cases appeared with the relevant parameters in the recovered menu. Both repeated cases had the same menu. No new response was generated. These are separate readings by a single model family, not a human validation or a reason to reverse the broader comparisons.

### What could be picked up

Pass `--pickups` to `pnpm eval:replay` with the same settings. The method and the separate reader sample are in [calibration](interaction-calibration.md#what-someone-offers-to-fetch). Each item has its speech command and ordinal within that line. Link the words to exactly one local command by actor, tick and exact text. A duplicate on either side is unlinked. Read the `take` options of the speech request and the same person's later requests on subsequent ticks until the first matching pickup, inclusive, five minutes or the recording boundary. Count the request that produced the receipt even if the world writes the verb after the transfer. Exclude further decisions on that tick.

`listed` concerns the original request. `next` is absent if there is no later request. `firstListed` can be the original or any later request. `everListed` is null when there is no match but one or more menus is missing or has an open item field. False means no matching enumerated option on the observed closed menus. A person could still walk to a shop, receive an offer or prepare food. The test never credits any of those as picking the item up.

For an additional read of the same runs, separate a possible preparation from obtaining an item. Check direct starts and completions of making coffee, mate or tea, getting a snack and using a matching pantry ingredient. Check actions to reach the kitchen or shop, separately. Neither a route nor an available action proves intent. Flag a repeated proposal about the same item by the same speaker while it has no later receipt, for review, keeping independent receipts and partial windows visible.

### Observe choices during a local run

An early private reflection stopped offline reconstruction of the V80 seed 02 recording. The world events preserve some effects of reflection, without the complete response needed to replay it. Leave its menus unknown. For **new recordings** use the [local observer](../packages/noopolis/scripts/interaction-observe.ts) with a trusted, installed engine and a local model whose digest is known. This starts inference and writes a normal headless recording. It never starts a server or downloads a model.

```sh
umask 077
pnpm --silent eval:observe "$PROJECT" --engine-root "$ORIGINAL" \
  --out "$NEW_RUN" --model "$MODEL" --local-port "$PORT" --digest "$DIGEST" \
  --seed "$SEED" --ticks 600 --sim-seconds-per-tick 1 --beat-ticks 1 \
  --start-minute 560 --llm-agents all --history-wakes 4 --mind-preset deep \
  --psyche jungian --deliberation adaptive --choices > "$REPORT"
```

Use an unused recording path and a separate new report path outside it. The report is local evidence. It includes the run settings and world digests, usage, request coverage and pickup results. Omit `--choices` to suppress the per-command physical menus. The observer uses the specified loopback port, drops credentials, rejects redirects and checks the model digest before and after the run. It passes the message body to the local model and leaves each response intact for the engine. No request text or private replies are copied to the report. The recording itself still contains sensitive events.

For the matching step, require one successful request seed per recorded structured command. A successful response without a corresponding command increments `extra`. A failed transport attempt is separate, even if a retry succeeds. Other successful calls such as reflections count toward `other`. An unexpected destination, duplicated successful decision seed, missing request or inconsistent usage prevents a report. A recording may already have been sealed at that point.

With a local fixture returning recorded commands in the original order, V80 and V82 at 0.85 reproduced their 641 and 1,089 events and all 720 frames byte for byte. All 245 command positions, menus and pickup results matched separate offline reconstruction. In a 54-second synthetic run on each of V84 and V85, eight private reflections and eight body requests produced exactly eight command menus. The private test markers occurred in the world records and did not occur in the report. These are recorder tests. They do not add observations to the behavior study.

### What the five replays actually show

With V79 through 210 seconds, all of the V80 and V81 pilots, V82 at 0.85 and V80 on seed 03, the byte checks covered 747 commands and 1,890 body frames. Exclude the 0.55 V82 reproduction of V80. The five intervals include 88 proposal lines and 123 item phrases. Only 16 lines, covering 24 phrases, have a complete five-minute window. Five lines have no subsequent decision by that person on a later tick in the available interval.

| Interval | Proposal lines | Items | Listed at speech | Listed then or later | Same item proposed again |
| --- | ---: | ---: | ---: | ---: | ---: |
| Three development intervals | 33 | 41 | 0 | 0 | 11 |
| V82 at 0.85 | 27 | 35 | 0 | 1 | 13 |
| V80 seed 03 | 28 | 47 | 5 | 5 | 25 |

A separate pass over the verb records and the filtered menus agreed on all 123 item positions and the availability flags. At least one kitchen route appeared for 103 items. A later kitchen command occurred for 67. A shop route appeared at least once for every item. There were no later supermarket commands from these speakers in these windows. A route can serve any purpose. Multiple items can point to the same command. There is no measured failure rate for promises here.

- Bruno announced pencils and tape at 09:26:01 on seed 03 with both available in the kitchen. He said he'd find them, left, reported finding them in the living room, returned and described them on the table. Finding something need not involve taking it. At 09:28:36 he offered to get them again, at his final decision.
- Martín announced cardboard and tape at 09:20:18 in the warmer pilot. He soon moved to the kitchen and drew. Tape matched a later pickup option. The strict suffix deliberately missed *cardboard* versus *large cardboard box*.
- Of 18 item phrases mapped to specific preparations, 13 had a menu offering the preparation during the interval. None had a matching new start. Separately Alma mentioned fruit at 09:23:57, went to the kitchen, checked the fridge and started a snack at 09:24:56. Its recorded ingredient was fruit. The snack completed at 09:25:41, before she mentioned fruit again in that second. There is no evidence it was an apple or that she handed it over.

The [context check](../packages/model/src/measure/pickup-context.ts) follows fresh starts and the ending of the same task, separately from taking an item. Match *snack* or *snacks* to getting a snack and *coffee*, *tea* or *mate* to making it, allowing *cup of*. Also preserve a task using an ingredient exactly matching the phrase. Ingredient use alone says little about the purpose. Count unique starts and completions, keeping all item links. For the same actor and literal item show the next such line within five minutes and any preceding take, selection, ledger purchase or completed related task.

Across the first 87 recordings this check and an independent pass through the source events agreed on the related starts, completions and next mentions for all 476 phrase positions. Two related tasks ended, both snacks. Of the 247 phrases with a repeat, 70 repeated within ten seconds and the median gap was 23 seconds. Alma's fruit was the only completed result before a repeat. The 247 links came from 190 lines in 18 recordings, with substantial overlap. A new person listening, a clarification or a plan for later can all justify repetition.

## Does repeating one's own speech in a reminder affect the next decision?

A person can read exactly the same words twice in one request. One copy is the earlier action and the next entry records its result. Another is a dated first-person reminder. In 17 of 18 sampled V79 requests and 16 of 18 V80 requests, a dated quote matched retained local speech. This occurred across choices of physical actions, waiting, new speech and repeated speech. Merely finding two copies does not explain the response.

Before testing new responses, keep the same 54 development decisions, controls and blind rule as the [earlier paired test](#next-development-check-on-responsibility). Preserve all assistant actions, their results, the newest instruction, temperature, verb schema, seed and order. Use the H slot. Remove a reminder entry only when the same words are already in the preceding history as a local speech decision with a successful result, at the same clock minute. Preserve ambiguous, truncated, multiple, differently timestamped and other people's quotes. Keep dated actions, including refusals. Never use the recorded response to the current request to decide what to change.

Report how many requests changed, all unchanged controls and any differing answers to identical input. Keep ties and invalid answers separate. Check the 18 repeated and 18 other speech cases, 12 physical choices and six waits. Review with the physical context available, reversing labels independently for a second reader. Require improvement in both orders and joint preferences, fewer repetitions and no substantial loss of contextual speech or physical activity. If these hold, apply the unchanged rule to V82 at 0.85 before considering a continuous trial. Keep the old V80 seed 03 sample for diagnostics only. Do not change the shared runtime based solely on fewer repeated phrases.

### Run the reminder comparison

In the [decision trial](#run-a-controlled-decision-comparison) command, replace `--cue "$CUE"` with `--compact-reminders` and omit `--original`. Keep slot H and one batch for each development recording. Use the V79 prefix of 210 seconds and the full V80 and V81 pilots. Start with `--dry-run`. The `reminders` array gives counts by command, with no prompt text. On a local trial `controls.unchanged` and `controls.different` identify identical inputs and any of those with different parsed outcomes. Read the key and both ballots as above.

The [matcher](../packages/noopolis/scripts/decision-reminders.ts) accepts the known clock and memory headers. It preserves quotes at the 145-character clipping boundary, ambiguous separators, repeated entries and fragments joined to later observations. It compares the minute at the original action, even when other actions occurred in that decision. A reminder cannot justify its own removal. The dry runs reproduced 2,704 world events, 930 frames and 380 commands. The same 54 sampled command positions and groups matched the earlier test. There were 73 removable entries in 46 requests. This affected 16/18 repeat cases, 14/18 other speech cases, 10/12 physical choices and 6/6 waits. The remaining eight pairs are identical inputs. No new replies were requested in this step.

## Are two offers to fetch something redundant?

Count one pair of spoken lines once, even when they mention several of the same items. Exclude the V82 0.55 reproduction of V80, and keep the other Qwen recordings from the first 87. The 246 returning item positions make 196 pairs. For 126 pairs at least one listener received both lines clearly. In 30 pairs the later line reached someone clearly who had no earlier clear receipt. A receipt does not imply the person paid attention.

Before getting labels, draw eight pairs in each combination of at most ten seconds or longer and with or without a shared clear listener. The four pools contain 48, 13, 78 and 57 pairs respectively. Draw from smaller pools first. Sort within a pool by a fixed shuffle of recording and event numbers, avoid reusing a line, and favor different people. Show up to 45 seconds of lead-in, both marked utterances, local context and relevant actions through the second line, with verified input timing indicated separately. Exclude private state and message content outside the public dialogue.

Two readers see opposite case orders. Classify the second proposal as usefully renewed, redundant, mismatched detection or uncertain. A changed audience, a request to repeat, an update, a repair or natural reassurance can justify repetition. Do not assume an earlier offer is binding or overdue. Report disagreements. Check the timing split, shared and new listeners, exact repeats, and any attempt or new input between lines. Keep any new distinction exploratory until tested on unseen cases. Never infer frustration or a broken agreement from these counts alone.

## Empty speech on Llama

A V83 run on menu seed 07 logged one empty speech request. The 210 body responses correspond to 209 commands. Diego's next recorded command is round 17 at second 242, one round beyond the expected 16. The choice to speak succeeds. The run reports one gap and one empty request globally. A counter alone cannot link the two or recover the argument. Tomás had a separate reflection before this point. Do not insert a replacement into the old recording.

For a new check, record the first 243 seconds with the same archived code, seed, clock, weights and settings. Compare the previous 242 frames and world events through the wake with the original. Locate Diego's sixteenth request by decision seed. Compare its original input with a minimum of one character on free speech text only. Check both orders, keep all fields and other calls fixed, and record only status, action type and lengths. Leave the original validation and retry in place and avoid the unsupported upper bound. Inspect collateral changes on complete decisions before any adoption.

### What the two readers saw

Both readers found a reason to repeat the offer in 17 cases and called it redundant in ten. They disagreed on four and both were unsure about one. All 16 cited excerpts checked against the marked second lines. The 32 pairs spanned 15 recordings and 11 speakers. These judges share a model family. The enriched sample cannot estimate a rate in ordinary conversation.

| Observed in the pair | Pairs | Both redundant | Both useful | Both unsure | Split |
| --- | ---: | ---: | ---: | ---: | ---: |
| At most ten seconds apart | 16 | 8 | 5 | 0 | 3 |
| More than ten seconds apart | 16 | 2 | 12 | 1 | 1 |
| Shared clear listener | 16 | 6 | 8 | 1 | 1 |
| No shared clear listener | 16 | 4 | 9 | 0 | 3 |
| Later clear listener without an earlier clear receipt | 5 | 0 | 4 | 0 | 1 |
| Physical command between lines by speaker | 11 | 0 | 10 | 0 | 1 |
| Identical text | 4 | 3 | 0 | 0 | 1 |

The last three groups overlap other rows. Alma repeated her apple offer five seconds later after a move. Diego had not heard the item clearly before. Both readers accepted the second offer. They questioned Julián repeating a coffee offer after six seconds to the same person without any reply. Inés repeated carrots when Tomás offered to chop onions but dropped onions from her own list and added celery. Both saw a useful update.

**Separate check fixed before reading more cases.** Reserve all 47 pairs whose entire displayed interval, including the 45-second lead-in, does not intersect any earlier case in its recording. Sort by increasing interval duration, then original recording and event order. Keep a pair when neither marked line has been used in this second sample. This gives 32 new pairs. Some context overlaps within this sample. Use two fresh readers, shuffled order and its reverse, with the same instructions.

Highlight an offer for review when its speaker uses identical text or repeats an item within ten seconds, unless that speaker made a physical attempt (`go`, `leave`, `take`, `hand`, `use`) between the lines or someone new received the later line clearly. Compare joint redundancy, useful renewals and missing agreement in highlighted pairs, pairs with either change and the rest. Keep receipt changes and physical attempts available separately. A move might be unrelated. The target is a useful order for manual review. It must never silence the actor, recast a movement as fulfillment or add a realism score.

### Separate excerpts and the resulting review order

The second reading involved eight speakers in 12 recordings. Both readers marked 15 redundant, eight useful and three uncertain. Six were split. All 16 excerpts matched the corresponding second line. These excerpts use different moments in previously observed recordings, with some overlap within the second sample. Separate readers do not imply independent models.

| Fixed rule | Pairs | Both redundant | Both useful | Both unsure | Split |
| --- | ---: | ---: | ---: | ---: | ---: |
| Review first | 13 | 9 | 0 | 2 | 2 |
| Physical attempt or different clear audience | 7 | 2 | 1 | 1 | 3 |
| Other | 12 | 4 | 7 | 0 | 1 |

The rule brings nine of 15 agreed repeats forward. Six would be missed by looking only at those first 13. In one, Alma starts and finishes getting up before repeating an offer to fetch a drawing. In another she starts writing between two announcements about shopping. Neither action resolves the offer. One reader considered the addition of a loaf to Lucía's milk order useful. The other marked it redundant. Do not turn the ordering into a scoring rule.

The [timeline check](../packages/model/src/measure/pickup-renewals.ts) keeps every linked pair. It gives unverified or pending hearing a separate status. Independent checks against the raw speech, attempts, ordering and clear receipts matched all 196 pairs. Four end with at least one receipt still pending. This qualification leaves 66 of the 67 original candidates marked for earlier review, removing one from the first sample and none from the second. The original readings above remain unchanged.
