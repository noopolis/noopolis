# Does the local change travel?

## Fixed comparisons

The [study plan](interaction-local.md#plan-recorded-before-the-local-comparison) and [selection decision](interaction-endpoint.md#local-candidate-decision-before-reading-either-reserved-seed) fix the scene, two builds and evaluator. The primary model is Qwen2.5 3B. Read all ten minutes of each recording. Keep the first sealed recording for each combination. Preserve errors. Each reader sees one pair in a single order. The two orders in each view put the same recording in opposite positions. A reader can tie or abstain.

### Separate model check

This additional comparison was specified while recording seed 02, before reviewing either reserved pair. Keep everything in the [reproduction commands](interaction-local.md#reproduce-the-clips) including the box, tape and all thirteen people. Change only the model to `llama3.2:3b` for a second series on the same two seeds. The local weights are Q4_K_M, digest `a80c4f17acd55265feec403c7aef86be0c25983ab279d83f3bcd3abbcb5b8b72`. Keep the structured protocol. The [failed ordinary tool pilot](interaction-audit.md) used a different protocol. Record any unresolved actions or malformed speech separately from rejected actions. If a pair has no usable exchange or is missing a recording, report the failure instead of assigning a preference. Do not pool models or interpret another run on the same seed as a new scene.

| Local model | Seed suffix | Run first | Run second |
| --- | --- | --- | --- |
| Qwen | 02 | V70 | V80 |
| Qwen | 03 | V80 | V70 |
| Llama | 02 | V80 | V70 |
| Llama | 03 | V70 | V80 |

### Where the quiet comes from

This descriptive check follows a finding in development. It leaves the evaluator, prompts and voting rules unchanged. In the [minute view](interaction-study.md#inspect-one-recording) count a full minute for one person only with complete awake evidence throughout. Exclude minutes with a task displayed, a journey including time stopped en route, a timed indoor approach, a speech start, a new prompt or any other recorded command, task transition, transfer, draft, communication or change of room. Check the last explicit command at the preceding decision and the next recorded wake. A prior wait with no duration does not establish how long the person intended to wait. Someone can still be listening or finishing a line. An elapsed minute is not an independent sample.

In the six-minute development pair the count was 33/78 on V70 and 34/78 on V80. Six in each occurred before that person's first prompt. Of the other 28 in V80, 18 followed speech and ten followed a wait. Eleven occurred in the final minute. From 09:21:20 Inés had 280 seconds left in the recording, with no subsequent prompt after saying she would check the fridge. She was alone in the kitchen. The [ordinary scheduling interval](../packages/builder/scripts/society-autonomy.ts) there is 280–320 seconds. Her last decision already used the [return after a pause](../packages/builder/scripts/society-decision-clock.ts). The recording cannot tell us what she would do next.

### Interpreting fast starts

Read the [timing controls](interaction-calibration.md#can-quick-starts-mean-natural-overlap) before interpreting overlaps. The rapid exchange count in the minute view covers consecutive spoken lines at a place where each addresses the other within 30 seconds. The V80 pilot has no such pair. For the broader check, use `audit.conversation.switches` in the detailed report. Keep every change of speaker in the same room up to 30 seconds apart with known positive previous word count. Flag `previousWords > 4 * onset`, including simultaneous starts. Finishing the earlier line before that start would require more than 240 words per minute. This does not establish an actual end, a response or an error.

Across all twelve development clips, 199/597 met that condition and 198/585 did with continuous awake presence of both speakers in the room. In V80 the figures were 12/30 and 12/28. None of the 12 had the preceding line verified in the new speaker's decision input. There were 13 switches with that link in the pilot. The definition of the link itself requires waiting for the appropriate [delivery time](../packages/model/src/measure/hearing-evidence.ts), so this is a check on interpretation. The separate prompt check could test the arrival time of words in 67 of 70 eligible V80 cases. None required over 300 words per minute with a tick of tolerance.

Inés starts a 27-word question at 09:20:08. Tomás starts discussing bread at 09:20:13. Her words are absent from his input at that point. He gets them in the decision at 09:20:19 when he mentions the fridge. He still does not clearly answer whether he bought a thermometer. Knowing the timing does not resolve the meaning.

## Qwen, seed 02

**The development preference reversed.** Both activity readers chose V70 with moderate confidence. Both speech readers chose the second file. One therefore preferred V70 (moderate), the other V80 (low). The excerpts in all four ballots matched at their stated times. Each build has one run here. The agreement on activity and the disagreement on speech matter more than a 3–1 headline.

| Observation | V70 | V80 |
| --- | ---: | ---: |
| Decisions / unresolved | 166 / 0 | 219 / 0 |
| Refused / explicit commands | 5 / 174 | 0 / 222 |
| Completed / interrupted / cut off tasks | 9 / 3 / 1 | 20 / 2 / 0 |
| Spoken starts / 1–3 words | 128 / 8 | 146 / 2 |
| Normal volume, clear / partial only / voice only / nobody | 114 / 11 / 1 / 2 | 125 / 14 / 0 / 6 |
| Six words reused / opportunities | 17 / 96 | 64 / 128 |
| Whole lines among those hits | 8 | 26 |
| Repeated exchange / opportunities | 2 / 67 | 16 / 64 |
| Same future verb and object across people / opportunities | 3 / 11 | 33 / 56 |
| Physical choice in next decision within 30 seconds / observed after speech | 16 / 124 | 42 / 130 |
| Cut short / unverified after conversation | 1 / 1 | 1 / 9 |
| Rapid mutual starts / reciprocal pairs | 6 / 23 | 0 / 0 |
| Fast starts / same-room switches within 30 seconds | 29 / 95 | 7 / 87 |
| Of switches with prior words in the decision | 1 / 63 | 1 / 75 |
| Quiet person-minutes / complete awake minutes | 66 / 130 | 42 / 130 |

Both recordings failed the listener check. In each, eight of eleven rules had evidence. Neither had shelf picking, checkout or a text delivery to evaluate. The 219 resolved V80 decisions involved 223 calls. Verb and call counts can differ. The absence of unresolved decisions cannot establish that every individual call produced a valid action.

### Minute by minute

- **09:20** V70 starts Martín reading and interrupts him six seconds later. In V80 Tomás closes the window, then Inés asks him to open it. She has been looking outside.
- **09:21** Tomás opens it. The Sosas start cooking and making coffee. V70 has 43 speech starts, 31 from the Vegas. At 09:21:07 Diego gets Alma's words about an octopus. He mentions the octopus, then asks which animal she learned about.
- **09:22** At 09:22:42 in V70 Julián finishes boiling and announces hot water. Mara has the line in her input three seconds later. V80 has Martín finishing coffee as Alma interrupts her writing in a different home.
- **09:23** V70 has no spoken starts. Rosa and Vale are reading and Alma is writing. V80 has eight starts, five at the Vegas. Mara finishes heating food.
- **09:24** V70 has Vale trying a closed bathroom door. V80 has Martín and Bruno taking turns pouring. Lucía takes Alma's pencils and starts boiling water.
- **09:25** V70 Martín resumes the interrupted book. V80 Bruno finishes pouring at 09:25:03 and reports it two seconds later. Martín's project suggestion at 09:25:07 follows verified receipt.
- **09:26** Mara and Julián return to conversation in V70. In V80 Martín takes Bruno's pencils. Bruno repeats a proposal to pour coffee at 09:26:32 and 09:26:35. His second pour ends between them. Another cup is possible.
- **09:27** V70 has one spoken start. In V80 Nico tells Tomás that Lucía is in the queue at 09:27:14. The [location view](interaction-study.md#inspect-one-recording) shows Nico at the checkout, Lucía at home and Tomás in his own living room on both ticks. Nobody received words. No intention to deceive can be inferred.
- **09:28** In V70 Inés wants to start making dinner. Planning ahead is possible. In V80 Julián twice checks the fridge, interrupting a snack after 14 seconds.
- **09:29** V70 Lucía says they should head out at 09:29:03 and starts a trip to Día at 09:29:25. No arrival is visible. In V80 the Vegas are still negotiating milk and flour at 09:29:38.

The V80 repetition comes largely from two places. The Vegas account for 30/46 and Mara and Julián for 25/40. V70 has 11/53 and 0/3 respectively. An apparent improvement in completing activities can coexist with a worse conversation. The [paired decision study](interaction-replay.md) uses only development histories.

### Observer check after review

The new location view in `0a0307369` is for inspecting what a person said or did. No frame was added to any ballot, prompt or evaluation rule. Against 12 development recordings and this first reserved pair, all 2,493 event clocks and 29,393 person positions in 2,261 sampled frames matched the raw recordings. The measurement summaries were byte-identical to their earlier versions. Automated tests also cover unknown positions, conflicting records, indoor timers, midnight, keyboard access, small screens and quoted names.

### Do the repeated words matter?

In V80 at 09:26:42 Alma uses six words from 26 seconds earlier to suggest adding cookies instead of bread. Those six words are “Maybe we could also get some”. At 09:26:49 Lucía repeats her entire earlier flour and bread sentence, then adds a suggestion about cookies. Both are hits. Their significance depends on the conversation.

The [comparison view](interaction-study.md#inspect-one-recording) preserves the original spelling and marks only the matching passages. Across twelve pilot recordings and the first reserved pair all 380 linked pairs matched the original speaker, time and two utterances. There were 158 whole-line matches after normalization. Independently checking each of the 10,318 word positions in the two-line displays found 8,274 covered by a shared passage, all marked as expected. A line in more than one pair counts more than once here. The 14 summary records were byte-identical to the earlier summaries. The first reserved reports also match a clean install of the selected evaluator at `4c22133f0` apart from the path to the pack.
