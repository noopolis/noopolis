# What changed after watching Almagro

A correct simulation log is necessary for evaluation. A quiet breakfast, a delayed reply or an unsuccessful errand can all be plausible. We report what was observed, what the character could have known and what reviewers preferred separately.

The [earlier results](interaction-results.md) cover the original simulator and the Sonnet experiments. The [methods](interaction-calibration.md) describe the human data and how to reproduce the controls. Local recordings include private prompts. Only simulated public observations and selected dialogue were used for blind review.

## Same model, different outcomes

These trials used `gemini-4-hydrogen-low` through the local router, 13 LLM agents, the deep preset, Jungian psyche, adaptive deliberation and one-second beats. Each short run has 1,320 frames. V22 was `c556b337a`, V23 was `c1928165d`. Both used the same itinerary and entry items. The model can vary even with the same world seed. These observations concern single samples.

| Window | Version | Decisions / deliberate waits | Spoken lines / 1–3 words | Listener quotes checked | Body conflicts | Physical receipts / offers and deposits | Checks passed / observed |
|---|---|---:|---:|---:|---:|---:|---:|
| Breakfast | V22 | 119 / 16 | 15 / 10 | 26 | 0 | 1 / 1 | 8 / 8 |
| Breakfast | V23 | 124 / 11 | 18 / 11 | 21 | 0 | 2 / 2 | 8 / 8 |
| Shopping | V22 | 342 / 42 | 129 / 39 | 168 | 4 | 6 / 6 | 10 / 11 |
| Shopping | V23 | 271 / 34 | 92 / 28 | 123 | 0 | 5 / 5 | 11 / 11 |

Wait counts are included in decisions. All quoted lines checked against listener prompts matched. One line can reach several people. None of these four runs had an empty decision. Three rules had no applicable evidence at breakfast. In shopping, both versions completed three verified checkouts. Measured completions do not establish whether the shopper kept a promise.

| Window | Judges seeing public actions and words | Judges seeing dialogue alone |
|---|---|---|
| 07:19–07:41, `almagro-hyd-01` | Both V23 | Both V23 |
| 09:18–09:40, `almagro-hyd-02` | Both V22 | One each |

Each view used two fresh model judges with A/B order reversed. Their votes describe a reading of the same pair of scenes. They share a model family and are not independent samples of human opinion. The time index and actions are observational. A diary entry or a plan cannot prove that a person followed through.

### Breakfast

- **What worked.** In V23, Alma found the bathroom shut at 07:28:38, answered Lucía at 07:28:49 and went in after the room became free. She washed from 07:29:27 to 07:29:57. Her later objection to a repeated reminder at 07:31:08 had a basis in the record. She put the drawing book down at 07:28:49, recovered it at 07:34:08 and returned to drawing at 07:40:20.
- **What the averages hid.** Time with at least two people eating went from 122 to 179 seconds. Neither recording contained a moment with all three Vegas eating. Diego stood by the table in V23, had no new decision for 181 seconds after the meal began and started eating two seconds after the others finished. In V22, 238 seconds elapsed before his next decision. The test now checks the interval to a new prompt and whether it actually described the meal. Nobody has to join.
- **What still needed attention.** A closed door supplied a full name even though the door alone could not reveal it. A custom bathroom spot also bypassed the entry guard in a controlled test. The simulator now protects both entry routes. An explicit waiter can hear the door open. A different person may enter before the waiter acts. The monitor separates name disclosure, a prompt, subsequent entry and any simultaneous occupancy.

### Shopping

- **What the judges saw.** In V22, a missing box led to drawing and a shoelace workaround. Lucía and Tomás went out and made it back together. V23 improved the alignment of an open studio's speech and body locations, but reviewers found the shopping scene less convincing. The studio change models common sight and hearing while preserving separate areas for physical reach. It does not remodel walls.
- **A correction lost.** Rosa declined milk and bread at 09:27:47 in V22. Lucía bought the reserved milk at 09:33:55. Rosa changed her mind by text only at 09:38:04. The words reached Lucía at 09:38:06. Lucía stocked the milk in her own home at 09:39:46. The earlier refusal was absent from the rendered decisions to collect and pay. In V23 Rosa actually requested the goods at 09:30:03 and the words appeared at collection and payment. Payment at 09:39:48 left only 12 seconds to observe what came next.
- **A decision lost.** In V23 Tomás said he would wait outside at 09:37:26. He neither exited nor got a new prompt in the remaining 154 seconds. Vale also had 140 seconds with no further prompt after speaking. A controlled replay showed that speaking could displace an already scheduled opportunity to continue browsing or moving. The new scheduler preserves the outstanding decision while the person remains in the same situation. It cancels it on a new choice.
- **A missing capability.** Diego sent a text describing Alma's drawing. Martín saw the text at 09:39:06, then said at 09:39:22 that Diego had sent the drawing. The text channel has no attachments. Sends, receipts and memory now state that limit. A review link pairs such claims with prior related messages. Its existence is a cue to check context.

## Comparison plan

Use the first sealed, valid recording of each setting, including an unflattering result. Preserve aborted attempts separately. Score relevant checks on both sides with the same evaluator. Report unavailable instrumentation, cutoffs and changes in conditions. Keep all full-scene and dialogue-only preferences separate. Use the same window, seed, scene export, model and simulation settings within each pair. Keep later tests on fresh seeds separate from development. A shared setting cannot suppress variation in model output.

| Window and seed | Versions | Question selected before reviewing the recordings |
|---|---|---|
| 09:20–11:05 · `almagro-heldout-01` | V22 and V23 | Does the household complete the errand through the 10:35 visit, 10:55 return and 11:05 cutoff? |
| 07:19–07:41 · `almagro-tool-01` | V24b and V25 | If someone is idle near a meal, do they get a real opportunity to notice it? Is the meal still natural? |
| 09:18–09:40 · `almagro-tool-02` | V25 and V26 | Do brief exchanges interrupt the next movement or shopping opportunity? Are corrections and ownership preserved? |
| 09:20–11:05 · `almagro-delivery-02` | V25 and the next full candidate | Are requests, actual purchases, pickup by the intended person, storage and any reimbursement distinguishable through the return? |
| 07:20–07:45 · `almagro-validation-03` | V25 and a frozen revision | Do physical continuity and observable breakfast behavior hold up with a new opening and seed? |
| 09:22–09:47 · `almagro-validation-04` | V25 and the same frozen revision | Are promises, handoffs, conversations and shopping still credible as the window extends past checkout? |

The original expanded design had SHA-256 `9578c8db79986d963fdffe05a9adf0d0ebf6bdbaba910ba36c5457dbb1159e53`. V24b onward use the registry export `910476580ffac14375a39c646f493b710916686576b6eb8a21fb76a3898f76a2`. The new design explicitly places pencils at the Vega fridge and on the Sosa table and two already sewn masks on Rosa's sewing table. These locations and quantities are scenario assumptions. V24b is `e21d8aaee`, V25 is `26354e015`, and V26 is `529d3097e`. The change from V24b to V25 isolates a cue at a shared table. The following revisions combine changes. Attribute an individual mechanism only where there is a separate controlled reproduction.

## Additional control for eating together

The two residents in one ARAS home each labelled their activities, including breakfast, lunch and dinner. A label persists until a change. See [Alemdar et al.](https://eudl.eu/doi/10.4108/icst.pervasivehealth.2013.252120) and [the research archive](https://github.com/funzi-son/mdm/tree/d54bcc8c065ca12222d53e3805751cdd15de8409/examples/aras). Only columns 21 and 22 are analyzed. The [local control](../packages/model/scripts/interaction-controls/meals.ts) keeps the input in memory and prints aggregates. Reproduce the development check with `pnpm --silent eval:meals`. Add `--reserved` to include the second home.

House A is the development home. Before opening B we chose these tests for each full day and each of the 1 s and 5 s clocks.

1. Count directly the seconds when either or both residents have a meal label (4, 6 or 8). For 5 s, use the first label of each five-second interval. Rebuild activity spans. Temporarily assign both to one artificial room. Check exact agreement of union, shared seconds and pair seconds.
2. Assign distinct rooms instead. Require zero shared seconds. Where there is an overlap, omit the second person's observations for up to 60 s from the first overlap. Require a loss of exactly the overlapping seconds masked.
3. Describe all within-day runs of each uninterrupted meal label, excluding those touching midnight. Keep quartiles, the 90th percentile, and the counts at and below the simulator's 180 s setting. Retain long intervals. They may include unmarked gaps or other activity. The label alone does not establish a common room, conversation, attention or continuous chewing.

The initial six short comparisons had 17 eating tasks. All 17 lasted exactly 180 s. In House A, only one of 33 complete breakfast labels lasted 180 s or less. This motivated a check of the simulator's fixed durations. Two homes cannot set a population target, and the simulation's short window censors longer tasks.

Both homes passed every day and both clock resolutions, including the separate-room and gap controls. The original one-second observations were as follows.

| Home | Days | Breakfast labels | 25th / median / 75th percentile, seconds | At most 180 s | Seconds with a meal label for either resident | Seconds with meal labels for both | Days with overlap | Seconds removed by gaps |
|---|---:|---:|---|---:|---:|---:|---:|---:|
| A, development | 30 | 33 | 1,042 / 1,614 / 2,057 | 1 | 98,862 | 17,076 | 13 | 780 |
| B, check | 30 | 42 | 519 / 643 / 809 | 0 | 27,256 | 15,685 | 19 | 1,140 |

The overlap columns cover all three meal labels. They do not measure shared eating in one room. The two homes have different rhythms. Prolonging every simulated breakfast to hit a single median could make short individual meals less realistic.

### A test of longer meals

V27 (`940f49519`) is the frozen full candidate for the long delivery comparison. V28 (`23136c712`) is a development candidate for `almagro-tool-01`. Compare it to V25 on the same fixture. V28 includes the changes between those versions, so it cannot attribute a difference to any one of them. Check time budgets and completed, interrupted and censored activities separately. For each diner, report time with others, time with another eater, and chances to act in company. Inspect departures and remaining food. More shared seconds alone are insufficient evidence of an improvement.

In the earlier Gemini breakfasts, the Vega family had three 180 s intervals with company in each version. V22 gave none of the three a prompt inside those intervals. V23 gave Diego one prompt and he spoke. A controlled test showed another loss of attention. When all three came due on the same tick, only Alma got a turn. The scheduler advanced Diego’s and Lucía’s clocks even though they had yet to act. Each now receives a separate turn when the room is available.

The new assumptions are an individual default of 8–15 minutes, shortened for an upcoming departure to a minimum of three minutes, and a choice of 1–60 whole minutes. The default is stable for an individual within a seed. These are modeling choices. ARAS provides too little evidence to estimate them. A meal in company allows ordinary opportunities to act. Talking or waiting leaves it running. An interrupted diner has 30 minutes to resume at the same table. Eating even part of a serving takes it out of the pantry. Hunger is adjusted at interruption and completion in proportion to time spent. Starting another explicitly timed serving replaces that plan.

## Table and conversation trials

Same fixture and `almagro-tool-01`, 07:19–07:41. Two reviews per view with the order reversed. V24b and V25 isolate a shared meal cue. V28 adds a number of changes including flexible meal times and attention during meals. In these three recordings all eight applicable checks passed. Nobody made an empty decision. That agreement left the visible differences below open for review.

| Measure | V24b | V25 | V28 |
|---|---:|---:|---:|
| Spoken lines | 12 | 22 | 18 |
| Seconds with at least two eating together | 180 | 180 | 629 |
| Seconds all three Vegas ate together | 176 | 170 | 536 |
| Decision prompts while eating in company | 1 | 0 | 14 |
| Lines while eating in company | 0 | 0 | 5 |
| Deliberate waits while eating in company | 1 | 0 | 9 |
| Possibly overstated kitchen notices | 3 / 6 | 3 / 11 | 16 / 21 |
| Model calls | 128 | 147 | 153 |
| Input tokens · cache reads | 766,868 · 52.3% | 876,914 · 52.2% | 1,002,042 · 53.8% |

V24b and V25 gave both bystanders prompt opportunities within ten seconds. The new cue did not improve that interval here. Other events can also cause a prompt. Action-aware judges split. Dialogue reviewers both chose V25. Their examples included Alma’s request to finish drawing the dog’s ears. All four noticed the five starts in six seconds at 07:34. The [human timing control](interaction-calibration.md#five-starts-in-six-seconds) supports looking at the circumstances of that exchange before changing anyone’s pace.

Against V25, both action-aware judges chose V28. Both dialogue judges chose V25. In V28 the three-way meal lasted from 07:29:30 to 07:38:26. Alma put her pencils down. Lucía picked them up at 07:30:16 and gave them back at 07:38:29. Alma finished her drawing at 07:38:42. In company Lucía had six turns including three waits, Alma four including three waits and Diego four including three waits. Observed eating with company lasted 630, 540 and 670 seconds respectively. Diego’s planned 840-second meal was still underway at the cutoff. Counting only completed tasks would exclude it.

### What the judges caught

- At 07:23:36 Alma asked what her parents were talking about. Lucía answered at 07:23:37 and Diego gave the same six-word reply at 07:23:38. Both had received the child’s question. Lucía’s sentence was scheduled to finish at 07:23:39. Diego’s prompt had neither its words nor any indication of an ongoing voice. Only one of the six eligible pairs in V28 matched. There were no matches in 116 such pairs in the V23 long recording. [Recorded dinners](interaction-calibration.md#two-voices-using-the-same-words) also contain occasional matches.
- The revised model lets a listener on another turn notice an ongoing voice. A choice to speak can still interrupt it. The cue has no text from the pending sentence. If either party leaves the place mid-sentence, the engine can retain a partial receipt. Delivery remains approximate at whole-second resolution.
- In V25 Alma wanted toast six minutes after an earlier meal. A completed eating action gives limited evidence of what someone ate or how hungry they are. In four earlier Gemini scenes, the evaluator inferred 14 possible overstatements among 31 notices of prepared food. In the V23 breakfast at 07:31:06 one meal was prepared, Alma took a serving at 07:31:08 and Lucía still saw one serving available at 07:31:09. She got bread. The longer eating times in V28 made this problem more visible. Historical observations of reserved ingredients are inferred. Starting with V29 the simulator records the actual ingredient taken and subtracts servings in use from availability.
- In the V23 long recording Rosa asked Lucía about additional groceries at 09:30:45. Lucía paid for yerba and lentils at 09:36:03, without an exact quotation of that line at payment. Rosa picked up milk and bread from Lucía at 09:42:28 and put them away at 09:56:04. The price of the traced goods was 147. A second request reached Mara by text. At 10:10:30 she quoted 260, equal to 165 for yerba plus 95 for lentils. Rosa picked them up at 10:31:04 and stored them at 10:33:03. Neither exchange showed cash coming back in the subsequent observation period. The simulator now provides each buyer with their own itemized prices and respects exact cash amounts even with multiple piles nearby.

### Additional comparisons chosen before viewing results

Freeze V29 (`1fb6005fd`) and V30 (`b0aec599d`). V30 is the revision for the two validation windows in the comparison plan. It includes the voice cue and a correction to cut off unheard words when the speaker leaves. Keep V25 as the earlier comparison. To examine voice cues separately, use V29 and V30 on `almagro-voices-05` from 07:19 to 07:41. Count opportunities, prompt cues and duplicate replies, including absence of opportunity. Review the behavior even if both versions have no duplicate. Use a second new window, 20:48–21:12 with `almagro-evening-06`, to check the distinction between an authored neighborhood event, awareness and actual participation. Use the same fixture and model. Keep these exploratory checks distinct from the two validation windows.

### Recording reliability

The first 105-minute V22 attempt ran out of JavaScript heap after writing 5,458 frames. It did not seal. We kept the partial recording separate and repeated the original code and setting with an 8 GiB heap ceiling. V23 sealed on the default heap. Both delivery comparisons were assigned the larger ceiling. The ceilings limit memory use on the host, without changing simulated time or the model's context.

In V29 and later, the CLI compresses inactive ledger blocks in memory. It still writes the original UTF-8 event files. Replaying the saved files through the adapter reproduced all 26 ledgers in each of two recordings byte for byte, 118,986,458 bytes from the V22 shop visit and 891,925,256 bytes from the V23 long run. The adapter can still need the full expansion of the active log. For a fresh test of this limit use `almagro-recording-07`, 09:20–11:05, on the first revision after V31 with the room-crossing change, default heap and the same 13-person model setup. Check the ledger, checkout and item evidence again. This run is exploratory.

### One second that changed a search

In the V23 long run, Alma was in the bathroom and Lucía in the kitchen. At 11:02:01 they both received their next decision prompts. Alma walked into the kitchen first. Her tool result named Lucía, who then walked to the bedroom. The settled frame shows the two already separated. Lucía’s next prompt, 18 seconds later, lacked the entry. At 11:02:19 Lucía went to the threshold and at 11:02:40 she left for the Sosas. At 11:04:38 she asked Diego about Alma in passing. Alma had started eating in the kitchen at 11:03:07. Other members of her household were away for the final 139 observed seconds. The recording ends with the search unresolved.

In the V25 shop recording at 09:37:48 Alma left the living room before Diego entered. Each got an empty-room result. We replayed both orders in a controlled scene. In V32 (`dcb9c0c23`) Lucía's next decision after the first sequence includes a note about the kitchen encounter. Reversing the order produces no note. The note only reports an entry that was in sight. The new [checks](interaction-calibration.md#when-two-people-pass-each-other-indoors) distinguish the two sequences even without the new receipt fields. We cannot establish whether an earlier note would have changed the search.

### Scheduled sound

Use V30 and V31 (`ca39a1269`) for the evening comparison. The household script refers to a routine at 20:53. The street calendar sets applause for 21:00–21:03. In V31 the latter can be heard at home outside the bathroom by awake, stationary residents. That range is a coarse assumption. The event makes the sound available without naming participants or the reason. A listener can keep reading, mention it or choose to walk over and clap. A controlled reader received the cue once through the event scheduler and continued reading, while sleeping and bathroom occupants received no such cue. The cue remains in the environment for decisions while the event is active. Count the street event, who was in range, actual prompts, mentions, actions and depicted duration separately.

## What changed around the checkout

Both `almagro-tool-02` runs from 09:18 to 09:40 passed all 11 applicable checks, had three verified payments and no empty decisions or body conflicts. The timing differed substantially.

| Measure | V25 | V26 |
|---|---:|---:|
| Decisions including waits | 307 | 317 |
| Explicit waits | 45 | 48 |
| Speech · 1–3 words | 109 · 39 | 122 · 46 |
| Verified listener quotations · unknown | 177 · 0 | 176 · 0 |
| Physical receipts / offers and deposits | 7 / 10 | 10 / 13 |
| Verified / eligible unpacking | 0 / 0 | 1 / 1 |
| Model calls | 331 | 342 |
| Input tokens · cache reads | 2,737,138 · 52.2% | 2,746,900 · 50.6% |

- **V25**. At 09:34:39 Lucía yielded the counter and returned to the aisle for 290 seconds. She made two explicit waits and picked nothing else. At most 254 seconds passed without a prompt. Vale paid at 09:34:43 and spent another 34 seconds at the till and 274 seconds outside. At 09:35:20 Tomás paid and stayed at the counter through the remaining 280 seconds. Lucía paid at 09:39:47 and requested a departure 12 seconds later. The clip ended before she could be seen off site.
- **V26**. Lucía, Tomás and Vale requested departures 19, 14 and 11 seconds after paying. The first frames away were at 21, 15 and 12 seconds. Lucía said she would wait outside at 09:33:23 and spent 17 seconds there. A controlled scheduler test establishes a possible cause of very long pauses. Waiting and intervening prompts complicate attribution in these recordings.
- **Whose groceries?** In V25 Rosa wanted only coffee. Lucía bought that and ordinary household milk, declining the separately reserved milk. In V26 she paid for reserved milk for Rosa at 09:33:19 without a verified current request. She deposited it at her own doorway at 09:36:16. Diego offered to help at 09:37:00. The record ends without a confirmed receipt by Rosa.

### Checking the reviewers’ objections

Both full-view judges favored V26. Speech judges split. One concern was that a vivid Vega family story had carried the scene. Two fresh dialogue judges both chose V26 after removing exchanges involving the Vegas. There were 45 lines left in V25 and 58 in V26. To repeat this sensitivity check add `--omit-speaker alma --omit-speaker diego --omit-speaker lucia` to `eval:blind --speech-only`. This removes whole same-place speech sequences with successive gaps of at most 30 seconds when a named person speaks or is directly addressed. It can also remove unrelated remarks.

Both later judges noticed Bruno's request for “thick tape” at 09:19:30. Vale received the words at 09:19:34. She used the phrase with Nico at 09:37:47. Nico received it at 09:37:49. Of 49 qualifying phrases that could recur, two did. The other was “maybe later.” In V25, none of 47 did. The [dinner comparison](interaction-calibration.md#when-wording-returns) illustrates why this is a review cue.

Several reviewers questioned Nico’s “Gotcha” at 09:39:54 in V25, one second **before** Lucía's explicit refusal. His prompt already included her 09:39:47 explanation that Rosa only needed coffee. The refusal reached him at 09:39:58. There is no evidence that he read ahead. In the interactive timeline, select a turn and inspect the verified wording available then. Hearing an earlier explanation can resolve an apparent timing problem.

## Keeping a chosen time in mind

Across the 26 completed recordings reviewed before V33, 353 of 959 successful wait actions named a target. Just 24 named an exact clock time. These are tool calls, including waits that share a decision with another action. The named requests included 10 repetitions and two replacements before a due-time prompt. Six were cut off early. Six reached a prompt at or after the target. Older recordings have no dedicated receipt for a reminder. A bare clock reading or repetition of a time in a conversation does not establish that the person was reminded.

In V25 Tomás selected 09:30 at 09:28:25, answered five further prompts before then and got the next one at 09:32:07. In the V23 long run Lucía selected 10:47 four times between 10:35:03 and 10:45:52. Her first subsequent prompt at or after 10:47 occurred at 10:47:42. In both cases there was other activity.

The [scheduler replay](../packages/builder/scripts/society-wait-clock.test.ts) uses only the elapsed times of the six eligible cases. It fixes one actor, place, seed, due time and synthetic interruption. It turns each earlier prompt into a brief exchange. It also tries every case without interruptions. The two versions were V32 and V33 (`ca4526cd3`).

| Seconds until target | Earlier turns in seconds from the choice | V32 seconds late | V33 seconds late |
|---:|---|---:|---:|
| 471 | 12, 418, 455 | 292 | 13 |
| 84 | None | 13 | 13 |
| 149 | None | 13 | 13 |
| 95 | 30, 42, 57, 61, 67 | 280 | 13 |
| 103 | 51 | 256 | 13 |
| 68 | 1, 53 | 293 | 13 |

V32 lost the clock signal in all four interrupted cases. Without the earlier turns, both versions issued the signal once in each trial and the same test actor was selected 13 seconds later. The fixed delay reflects a fixed input to the reaction calculation. These are isolated scheduler checks. They do not replay what the people were doing.

V33 keeps an exact time through conversation, movement and ordinary pauses. It shows the person's earlier choice without requiring a particular response. The next named wait replaces the previous one. Sleep or a rewind clears it. An earlier clock minute means the next day. This is a modeling choice about intentions. It gives no guarantee of punctuality. The new evaluator checks the clock field and actual rendered cue, independently of whether a prompt arrived on time.

Use the same 105-minute `almagro-recording-07` settings as V32 for V33. Compare the first valid recordings and count real opportunities to observe a reminder, including none. Use the same blind review and body, request and transfer checks as for the previous long scenes.

## Repeats

[The repeat protocol](interaction-validation.md) fixes the earlier export, two fresh time windows and two attempts per simulator and window. It uses the same original setting on both sides even when a later design would avoid a known problem.

## What happened in the two long recordings

V32 and V33 sealed 6,300 frames each on the default heap. Both ran 09:20 to 11:05 with `almagro-recording-07`. Both passed the 11 checks in use when they were recorded. The subsequent [pantry investigation](interaction-followup.md#packages-and-contents) overturns those passes. Neither recording had a body conflict, a missing directed prompt or an unresolved decision.

| Observed | V32 | V33 |
|---|---:|---:|
| Spoken lines | 313 | 291 |
| Addressed lines shown | 308/308 | 289/289 |
| Explicit decisions | 905 | 907 |
| Completed / interrupted / still underway | 157 / 7 / 10 | 178 / 5 / 8 |
| Payment checks | 4/4 | 6/6 |
| Transfer records with receipts | 15/18 | 26/30 |
| Unpacking tasks with incorrect egg credits, reviewed later | 1 | 3 |

**The clock question.** Only Vale set a clock time. She requested 09:32 three times in each run. In V32 she departed at 09:31:09 and the next prompt after the target came 65 seconds late. She had changed her plans and was in transit. In V33 the first two intervening prompts included the reminder. The third request at 09:31:05 had no further interruptions. Vale got a prompt showing the reminder at 09:32:12 and departed. This confirms the cue can reach the live model. Different trips and one person per side prevent estimating a typical improvement. The controlled replay above gives the stronger evidence about interruptions.

**Blind review.** Both action readers and both speech readers chose V33 with moderate confidence, reversing file order in each pair. The reviewers particularly liked Alma's drawing traveling to Bruno after the failed photo. Diego left before Bruno picked it up. Their favorite counterexample was the V32 garage, where the missing string prompted cardboard strips and a successful test at 10:44:29.

- In V32 Rosa declined bread at 09:28:06. At 09:39:36 Lucía mentioned that Rosa still had some. At 09:53:13 she nevertheless deposited both bread and milk for Rosa and quoted $147. Lucía collected $147 at 10:09:39. The arithmetic is correct. The contents conflict with the request.
- In V33 Rosa asked for milk, bread and coffee and left $500 at 09:27:50. At 09:47:23 she collected those three items and the correct $158 change. This was a different order. It cannot demonstrate an improvement on refusals.
- In V33 Bruno finished eating at 09:32:44, said he was done, then answered “Not yet” when asked if he ate at 09:40:44. Also, a carton of eggs effectively became one egg. The package error and the missed wait for a cello in V32 prompted separate investigations. The reviews were useful even when the preferred scene had more inventory mistakes.
