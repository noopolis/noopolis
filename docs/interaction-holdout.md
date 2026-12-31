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
