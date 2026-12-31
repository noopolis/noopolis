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

## Qwen, seed 03

**Readers disagreed about what the activity added.** Both activity readers chose the second file. That gave V70 one moderate preference and V80 one low preference. Both speech readers chose V80 with moderate confidence. All four ballots passed the time and quote checks. The two seeds reverse each other's 3–1 preference. The new build repeats more speech and has fewer refused commands on both. Neither the availability of a command nor how much somebody talks tells us whether the next action makes sense.

| Observation | V70 | V80 |
| --- | ---: | ---: |
| Model calls / decisions / unresolved | 173 / 154 / 0 | 214 / 214 / 0 |
| Refused / explicit commands | 4 / 162 | 0 / 214 |
| Completed / interrupted / cut off tasks | 16 / 1 / 1 | 11 / 1 / 1 |
| Spoken starts / 1–3 words | 111 / 1 | 149 / 1 |
| Normal volume, clear / partial only / voice only / nobody | 88 / 17 / 0 / 6 | 123 / 18 / 0 / 5 |
| Six words reused / opportunities | 23 / 91 | 52 / 129 |
| Whole lines among those hits | 5 | 13 |
| Repeated exchange / opportunities | 5 / 48 | 14 / 72 |
| Same future verb and object across people / opportunities | 5 / 19 | 16 / 34 |
| Physical choice in next decision within 30 seconds / observed after speech | 23 / 81 | 28 / 137 |
| Cut short / unverified after conversation | 1 / 7 | 4 / 5 |
| Rapid mutual starts / reciprocal pairs | 3 / 10 | 0 / 0 |
| Fast starts / same-room switches within 30 seconds | 16 / 68 | 21 / 95 |
| Of switches with prior words in the decision | 3 / 48 | 0 / 64 |
| Quiet person-minutes / complete awake minutes | 68 / 130 | 54 / 130 |

Both clips again failed the normal-volume listener rule. Eight of eleven rules had evidence. There was no shelf pick, checkout or text delivery. Tomás spent all 600 frames in the living room on both builds. V70 recorded four completed private reflections. V80 recorded none. The raw controller mode does not explain each model call. These fixed builds predate the [response breakdown](interaction-study.md#count-a-model-response-separately-from-the-persons-decision).

### Minute by minute

- **09:20** In V70 Inés moves into the kitchen and suggests mate because the coffee is out. Tomás catches only some words. In V80 there are 31 spoken starts, 14 in their home. Tomás volunteers to start a lentil stew.
- **09:21** Bruno asks if breakfast is ready in V70. Mara opens the window. V80 Mara starts boiling water at 09:21:15. Tomás mentions starting on the onions and garlic.
- **09:22** V70 Vale starts boiling and Martín starts heating food two seconds later. In V80 Rosa starts three minutes of mask sewing. Mara's kettle finishes at 09:22:45.
- **09:23** V70 Diego calls Lucía Mom four times. Alma's “I'll be ready when you get back” reaches Lucía at 09:23:28. Lucía uses the same words and calls Diego Mom. Vale's kettle and Martín's food finish two seconds apart. V80 Mara pours. Julián volunteers to pour at 09:23:59.
- **09:24** V70 Martín and Vale follow a proposal to pour water with “We need them for the garage.” Vale tries the kettle twice while her pour is underway. In V80 Julián pours at 09:24:08 and Mara starts another cup 21 seconds after he finishes. Several cups could be intentional.
- **09:25** V70 Inés returns to mate after 286 seconds. Mara and Julián both offer to check on Beatriz. V80 Rosa finishes sewing at 09:25:19. Mara is making mate and Martín starts reading.
- **09:26** In V70 Julián checks the fridge twice and Alma finishes writing. In V80 Tomás reports readiness with the onions and garlic. Both speech readers credited the callback. There is no recorded preparation by Tomás. Bruno says he found the pencils and tape at 09:26:51, gets Vale's praise, then offers to find them again four seconds later. There is no recorded pickup.
- **09:27** V70 has only Rosa and Elena speaking, with no recorded listener catching words. In V80 Alma asks to draw now. Lucía gets the words at 09:27:17 and tells her to go ahead. At 09:27:59 Lucía suggests working on the drawing after dinner.
- **09:28** V70 Mara finishes boiling. Twelve of the 19 starts are at the Sosas. In V80 Alma offers to help after breakfast at 09:28:08 and repeats the offer two seconds later, adding a question about supplies. Inés finishes boiling.
- **09:29** Vale finishes pouring and drinks hot water in V70. In V80 Julián finishes heating food at 09:29:21. Mara offers to start the coffee at 09:29:30. Julián gets it and offers to make it himself two seconds later. By 09:29:59 they are still deciding who pours.

The [location and wording checks](interaction-study.md#inspect-one-recording) recovered all 518 event clocks, 6,955 person positions in 535 frames and 75 pairs of spoken lines in these two recordings. The roles and readiness examples are review findings. They did not change either ballot or the comparison rules.

### Who is being called Mom or Dad?

The [family title check](../packages/model/src/measure/family-address.ts) was added after the readings of seed 03. It is a way to find examples for review. It looks at spoken words and the recorded recipient. It never infers who a person's parent is, or what they should call their partner. A speaker can use a title on behalf of a child or address two parents by the same title.

For a single title with a known recipient, check the most recent use of that title by this speaker in the previous five minutes. Did the recipient change? Also check the most recent parental address in this pair, in either direction. Did they exchange titles or did the speaker use a different title? Keep both kinds of review. Set aside joint greetings, tentative identifications, absent recipients and self-address. In **Review together**, search for “family title”.

Two readers classified 120 distinct simulated lines in opposite orders without seeing the recipient. The selection started from 681 lines containing possible titles across 63 older runs and twelve development runs. It included 48 from the two children and 36 from others in the older runs, then 36 from development. Both agreed on all labels including one unclear case. The first 60 informed the treatment of greetings. The next 60 had four misses and no false calls, including “Great idea Dad!” and a closing “right away Mom.” In one earlier recording at 07:53:49, Alma asks who is in the bathroom. Diego receives that question two seconds later. “Not sure. Mum, maybe.” is the uncertain case. Counting it as a call would create two apparent reversals around the answer.

After revising the rule, two fresh readers saw 80 other lines in reverse orders, with no repeated normalized opening of up to eight words from the 120. Both agreed on all 80. The check recognized 46 of 47 single titles, one joint call and all 32 negatives. The miss was “Mom look” without a comma. The imperative form now has a test. The updated rule also accepts “Mummy”. Rerunning on the same items is a regression test. The readings use the same model family and draw from overlapping recordings. They check title detection, not relationship correctness.

In V70 on seed 03, Alma switches recipients twice in ten opportunities, and Lucía and Diego direct a parental title at each other once in ten pair opportunities. In the 63 older recordings there were no such changes in 90 opportunities of each kind after setting aside the uncertain answer. In V80 all nine single-title lines, one on seed 02 and eight on seed 03, lacked an explicit recipient. This left no opportunity for comparison. The absence of an explicit recipient matters. Only 12/146 and 40/149 spoken lines in the V80 recordings had one, compared with 85/128 and 45/111 in V70. A room announcement can still include a spoken name.

## Llama, seed 02

**The two views disagreed.** Both readers with activity chose V80. Both with speech alone chose V70. Each view had one reading in each order. All four reported moderate confidence, and all 35 excerpts appeared at the cited times. These are judgments of the same two recordings by one family of models. The four readers can share an interpretation error.

| Observation | V70 | V80 |
| --- | ---: | ---: |
| Decisions / unresolved | 169 / 0 | 163 / 0 |
| Refused / explicit commands | 30 / 281 | 10 / 213 |
| Completed / interrupted / unfinished tasks | 22 / 4 / 6 | 32 / 5 / 5 |
| Local lines / short | 36 / 14 | 24 / 4 |
| Normal volume with clear / partial only / voice only / no listener | 26 / 2 / 5 / 3 | 18 / 5 / 0 / 1 |
| Full quiet person-minutes / possible | 33 / 130 | 40 / 130 |
| Six-word reuse / opportunities | 0 / 5 | 0 / 5 |
| Prompt appearances verified | 37 | 35 |

### Where the judgments went wrong

Mara asks about a bill at 09:27:15. All four readers contrasted Julián's next “Mate time?” with her request. **His words start at 09:27:17. His first verified input with hers is at 09:27:18.** He checks his balance then, puts down his phone and waits for mate. The request was within earshot. The earlier question cannot establish that he ignored it. Bruno's answer about his phone in V70 and Lucía's repetition of 07:30 in V80 do have the preceding words in their decision inputs. Later Lucía talks as if 07:30 were in the future at 09:27. She might have another day in mind. The receipt does not settle the interpretation.

The V70 speech readers liked Lucía's remark about paying. She collected the reserved milk at 09:28:06, paid $62 at 09:28:10, offered the milk to Martín at 09:29:25 and talked about paying at 09:29:51. There is no second completed charge here. In V80 Martín reaches the produce section after offering to shop. Only milk goes into his basket. Reaching a shop and accomplishing the requested errand are different outcomes.

### A false alarm from the original evaluator

Both recordings failed the original rule on speaking alone. V80 also failed the frozen check on task boundaries. Julián read from 09:20:51 until 09:23:14 and restarted at 09:23:48. The same book was within reach for both starts. He moved between living and kitchen areas of a single open room. After the first 143 seconds, the remaining 37 ended at 09:24:25. The old check required the area to stay identical.

The [new check](../packages/model/src/measure/activity-evidence.ts) permits a change of area for reading a book and using drawing tools within the same open room. It requires a named copy in reach at both starts, with the same person, task, room, place and remaining time. A different copy, a fixed station or unavailable inventory cannot qualify. The [test](../packages/model/src/measure/portable-resumption.test.ts) failed on the original reading case and passed with the change. Of 4,485 starts and 56 linked restarts in 81 prior and current recordings this was the only restart with a change of area. Keep the original result above and test future recordings separately.

### Check how readers use the timing evidence

Before new votes, fix an additional reading of the first Llama pair. Keep both complete activity views, the same scene detail, the question, and the order reversal. Add the timestamp of the first verified appearance of a line in a listener's decision input. Use two fresh readers and the same instructions. Without naming any event to the readers, inspect whether they mention the bill request, treat the next line as a response or reserve judgment. Also check the phone request, breakfast time and the reported preferences. No mention gives no evidence of understanding. Do this again on the second pair if both contain local exchanges. This is a sensitivity check on what readers see. It cannot change the original votes.

The two readers with the additional times preferred V80 with moderate confidence in both orders. All 15 excerpts matched. Both mentioned the breakfast clock, one mentioned Vale's phone request, neither mentioned the bill. That silence does not tell us whether they read its timing correctly.

### Direct reading check

Before collecting answers, fix 48 examples from 33 runs, five with partial hearing. Use adjacent changes of speaker in the same place and room up to 30 seconds apart with a timed clear or partial receipt. Require unique speech IDs and a legible pair of lines. Match the recipient's input to the first line using recorded IDs, words and log order independently of the printed marker. Check whether the appearance preceded the next speaker's onset, was first shown on that same second before the onset, appeared later, or had no verified appearance in the excerpt. Include 13 of each of the first three and all nine available last cases. Include the bill, phone request and breakfast clock deliberately. Fill other slots in a fixed shuffled order preferring less represented recordings within the group.

Two new readers get the two lines and any verification marker. Require the event order, with uncertainty allowed. Separately two readers get the two lines with names alone and judge whether the second sounds like a response. Reverse case order for the second reader in each test. Compare what can sound like a response with what can be established from the record. Do not use the selected proportions as a rate for natural conversation.

Both readers matched all 48 event orders. In the separate wording test, both heard a response in 26 pairs, neither in 11, both were uncertain in four and they differed on seven.

| First verified appearance of the words | Pairs | Both heard a response | Both heard no response | Both uncertain | Differed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Earlier second | 13 | 9 | 0 | 1 | 3 |
| Same second, before speaking | 13 | 8 | 4 | 1 | 0 |
| After speaking | 13 | 6 | 3 | 1 | 3 |
| No verification | 9 | 3 | 4 | 1 | 1 |

Both wording readers judged the mate question unrelated, and the phone and clock pairs responsive. In three of the six apparently responsive pairs with a late input, the decision included earlier speech from that person. In the V80 pilot Diego's 09:21:07 line appears to answer Alma at 09:21:06, but those words reached him at 09:21:13. Her original question from 09:20:50 and comment from 09:21:00 were both present at 09:21:07. In a third example Diego had repeated the same line, so Alma could respond to an earlier copy. Three other cases had no linked local speech on that decision. Earlier common context remains possible.

The [optional reading](interaction-study.md) preserved the sequence of all 45,126 timestamped observer events across 81 recordings. A separate check using receipt order, actual quoted words and listener IDs matched all 8,931 first appearances. Among 3,986 eligible speaker changes there were 154 with earlier access outside the immediate decision, 3,335 in the same second before the start, 488 after and nine without verification. These are logged events in related recordings. The checks show when the listener could have read something. They cannot tell which earlier remark the listener meant to address.

### The ten minutes in the two original views

- **09:20** In V70 Alma wants to draw Bruno, asks for breakfast and offers Diego a drawing book. In V80 Tomás offers Inés his phone at 09:20:42 and she takes it three seconds later. Nobody speaks.
- **09:21** In V70 Diego starts cooking three seconds after Alma's question. Inés transfers 50 to Alma, Tomás visits Mara and Julián, and both Inés and Tomás read in separate homes. In V80 Martín offers to shop after Vale asks about going to Día.
- **09:22** Six passing greetings and four shop lines in V70, including Nico and Lucía greeting Valeria within one second. V80 Alma starts cooking, Inés washes and Tomás starts the kettle.
- **09:23** Three shop lines have voice alone in V70. In V80 Julián interrupts reading, pours water and restarts the book. Tomás offers Inés a book at 09:23:34, tries twice more in that second, and she takes the book and starts reading at 09:23:35.
- **09:24** Neither recording has a local speech start. V70 Inés washes and starts brushing her teeth. V80 Martín leaves for Día and Julián accepts Mara's cup, checks his balance and transfers 50 to her in a single second.
- **09:25** In V70 Vale follows Bruno's snack question with a request to call Lucía. He replies that he has no phone. V80 Diego, Alma and Lucía ask the same four-word question four times in five seconds in two rooms. Diego wants to draw.
- **09:26** V70 Bruno starts pouring at 09:26:37 and again 20 seconds later. In V80 Martín visits produce, puts one milk back and picks another. Rosa drinks and pours.
- **09:27** V70 Bruno starts two more pours at 20-second intervals, then heats food. Mara and Julián's questions cross. In V80 the Vega family discusses breakfast and Martín mentions needing a phone.
- **09:28** V70 Alma asks for water, takes a phone and later asks to use one. Lucía pays for milk. V80 Lucía reassures Diego that Diego will sort out the print shop. She opens the window and Alma pours.
- **09:29** V70 Lucía volunteers to pay, while Tomás writes and Inés starts the kettle. In V80 Diego starts drawing at 09:29:22, 223 seconds after mentioning it. Lucía tells Alma to get her shoes on.

### Commands at one recorded time

The [focused check](../packages/model/src/measure/immediate-retries.ts) uses explicit outcomes. In a single recorded instant, find a refused attempt to repeat an already open offer after that same person successfully offered that item to the same destination. Separately count successful balance checks with the same device and unchanged result after a successful check. The timeline denominators include all explicit hand commands (including deposits), and all explicit balance checks. The clock resolution is important. Separate records alone cannot establish separate hand motions.

Across 81 recordings a second pass agreed on all 26,176 explicit commands, 687 hand commands, 330 balance checks and all matching timestamps. The two Llama runs above account for all 13 open-offer retries (3/72 and 10/20) and six of eight unchanged checks (0/15 and 6/22). All ten refused commands in the V80 run were retries of open offers. Five same-time deposits of identical labels in older recordings were successful. None of them counted as a retry.

### Trial plan for action choices

Keep this separate from the [temperature comparison](interaction-replay.md#decision-before-the-next-continuous-trial). On Llama use the original structured settings, seed 01, 360 seconds and thirteen residents. Run V82 with the original default first, then change the list of legal targets. Respect open offers for one person and quantity. After a balance check keep payment available and restore the check on a new decision, time step or relevant account event. Never discard already recorded commands. Keep the world's checks for free-form clients. Check where the alternatives go, including different offers, transfers, refusals and waits. Test both reading orders and views. A drop in a count removed by construction gives no evidence of more natural behavior. If promising, use fresh seeds 06 and 07 for 600 seconds each, reversing run order on 07.

## Llama, seed 03

**All four readers preferred V70.** The two reading activity and dialogue reported moderate confidence. Both readers of speech alone reported high confidence. All 36 excerpts matched their timestamps. Two additional readers with the first verified decision input marked also preferred V70 with moderate confidence. All 21 of their excerpts matched. The six agents read two recordings. The extra view checks whether timing information changes a judgment and does not supply an independent run.

| Observation | V70 | V80 |
| --- | ---: | ---: |
| Decisions / unresolved | 149 / 0 | 150 / 0 |
| Refused / explicit commands | 18 / 241 | 19 / 210 |
| Same-instant open-offer retries / all hand commands | 0 / 54 | 14 / 29 |
| Unchanged repeats / all balance checks | 0 / 9 | 6 / 17 |
| Completed / interrupted / cut off tasks | 20 / 4 / 5 | 25 / 7 / 7 |
| Spoken starts / 1–3 words | 42 / 13 | 11 / 0 |
| Same-room speaker changes / with the earlier line presented | 24 / 17 | 0 / 0 |
| Normal volume, clear / partial only / voice only / nobody | 34 / 3 / 1 / 4 | 5 / 4 / 1 / 1 |
| Six words reused / opportunities | 1 / 10 | 2 / 5 |

Each recording has 600 body frames and no body conflicts on the current check. Each still fails the spoken-listener gate. Neither records a checkout payment. On V70, 250 calls include seven completed reflections and two fallbacks. On V80, 214 calls include three completed reflections. The [round check](interaction-study.md#count-a-model-response-separately-from-the-persons-decision) finds one extra round before Lucía speaks at 09:22:10 on V80. Across all 20 structured recordings, 3,223 calls reconcile with 3,170 world attempts, 37 completed reflections, three fallbacks and 13 unexplained rounds at 12 positions.

- **09:20** In V70 Tomás puts a phone down, then tells Inés to take it. Julián asks for a book, offers one and mentions money. In V80 Inés says the coffee is out and Tomás starts boiling water and then making mate.
- **09:21** V70 Mara questions Julián about money. He gets the line three seconds later and mentions selling gear. Martín offers Bruno the box and suggests making the garage at 09:21:31. Bruno gets the words at 09:21:33 and replies with excitement. In V80 Bruno checks the fridge, Alma draws and Inés pours a cup. Tomás hears only a voice on her second coffee remark.
- **09:22** In V70 Tomás greets Valeria twice on the street. Elena asks about supplies with no recorded listener. In V80 Lucía says she will see Tomás at Día. Inés asks about his day. The words reach Tomás's input at 09:22:26.
- **09:23** In V70 Lucía and Tomás greet each other again near the dairy case. In V80 Mara asks for boiled water and Julián gets her words two seconds later. Diego tries the occupied bathroom three times at 09:23:50.
- **09:24** In V70 Lucía takes Tomás's debit card. Inés announces cello practice alone. In V80 Mara pours and drinks. Inés asks twice more about Tomás's day. He offers a book and a cup and repeats each offer twice in its original second.
- **09:25** V70 Bruno calls his mother Valeria when answering about school. Mara returns to bills. V80 Lucía repeats her sentence after 220 seconds. Inés takes Tomás’s cup 22 seconds after he offered it. She had offered him one too.
- **09:26** Neither recording has a local speech start. Julián starts heating food again in V70 and making mate in V80.
- **09:27** V70 Elena mentions protective equipment. Tomás proposes paying by card. In V80 Martín pours and Bruno starts cooking.
- **09:28** In V70 Tomás takes scissors, offers them back and repeats his checkout line in aisle 1. Nico tells Lucía he only accepts cards. In V80 Inés asks the same question using a literal handle. Nico tells an absent Diego he is waiting for 08:30.
- **09:29** V70 Vale asks for a name tag. Tomás offers scissors again and takes her laptop. In V80 Inés reads. Lucía repeats her sentence a third time.

### Checking reader concerns

At 09:24:05 Tomás offers a card to Lucía. Two seconds later she offers one back and takes his. No reciprocal take by Tomás appears before his card remarks at 09:27:55, 09:28:02 and 09:28:36. He can make an unsupported offer to pay. There is no evidence of an actual debit. Similarly, offering a box does not establish that Bruno built anything. Lucía's cash remark reached Nico in his 09:28:40 decision. His answer reached her four seconds later. The spoken card-only policy is at odds with the checkout's cash option.

The scheduler interprets a wall time as the next occurrence. At 09:23:29 Nico chose 08:30 on V80. The reminder at 09:28:43 did not specify the following day. The [clock change](../packages/builder/scripts/society-wait-clock.ts) now specifies tomorrow in the immediate reply and in decisions before midnight. It preserves the deadline, sleep cancellation and intervening conversation. A day marker lets the [reader](../packages/model/src/measure/wait-clocks.ts) distinguish an old, ambiguous reminder from one that explicitly said tomorrow.

Structured observations used to append action choices or a location after reminders. This caused three false reports of missing wording across 83 recordings with 122 clock waits and 119 duration waits. The reader now recognizes just those older endings. It verifies all 204 marked reminders including Nico's and the exact end of Lucía's 80-second wait. New reminders come last. A quoted or unmarked reminder remains insufficient. These are presentation checks and say nothing about whether waiting made sense.

### Repeating exactly the same refusal

A second pass over all 26,627 explicit commands in the 83 recordings found 282 refusals. Of these, 17 repeated the same verb, arguments and refusal for one actor inside a single decision at one tick. Twelve also appeared among the 27 retries of open offers. The additional five involved trying to move during a walk, reading, travelling to a home and two retries of Diego's bathroom attempt. The 14 repeated checks of an unchanged balance are a separate finding. These categories can overlap.

The [reader](../packages/model/src/measure/refusal-history.ts) agrees with an independent count from the recorded events. It compares full command arguments, including fields omitted from the public trace. Only the index of the earlier refusal survives the comparison. A different result for the same arguments, a new decision, wake, session or tick ends the match. This check can miss equivalent requests phrased differently. A repeat alone supplies no evidence about why an agent tried again.

After one genuine refusal, the [constrained choices](../packages/builder/scripts/society-bathroom.ts) omit that destination and spots inside it for the same visitor at that instant while the door stays closed. An opening, a new tick or a new session restores the choice. No other resident gets that information. An unconstrained command still goes to the door. Hearing it open still requires a deliberate wait. The unit reproduction covers both “bathroom” and “bathroom mirror”. The sealed recordings above predate this change.

### What Tomás knew about the card

Lucía took the card at 09:24:07. Three seconds later Tomás received both the transfer notice and an empty inventory. The note about the transfer also appeared in all three decisions with spoken card references. At 09:24:26 he had seen the empty basket at checkout. The three later inputs omitted that unchanged basket description. Out of the 83 recordings this was the only observed card taken directly from another person. His remarks do not establish a missed handoff in the simulation.

A separate test reproduced an inconsistency in the [checkout choices](../packages/builder/scripts/society-shop-browse.ts). They used to list debit and cash for every nonempty basket and omit credit. Of 173 prompts showing those two options, 163 also showed the unpaid basket and its owner's holdings. All 163 listed both cash and a debit card. The other ten lack that comparison in the same prompt. These observations cannot show that changing payment choices would have altered this run.

The displayed and constrained methods now use the shopper's current items, including transfers that have actually completed. There is no advance lookup of balance or credit. A declined attempt stays possible. A test transfers the last card after a basket is filled, leaves the unpaid total visible, tries credit at a zero limit and then pays in cash. A second test submits a successful credit payment through the same action format and verifies the basket and receipt against the ledger.

## Action choices on Llama, seed 01

**Test the change on the two reserved seeds. Keep the payment risk open.** This development pair ran for six minutes. The original build was V82 (`67b751401`), the revised V83 (`fbdbfa1b7`). Both readers with activity preferred V83 at moderate confidence. The two reading speech alone split at low confidence, both selecting the first recording shown. With the first known receipt of each line marked, two additional readers preferred V83 at moderate confidence. All 40 cited excerpts matched their source times. This is still just one pair.

| Observation | V82 | V83 |
| --- | ---: | ---: |
| Calls with explicit commands / reflection calls | 150 / 2 | 135 / 3 |
| Decisions / empty decisions / waits | 113 / 0 / 12 | 101 / 0 / 12 |
| Spoken lines / up to three words | 7 / 0 | 7 / 0 |
| Clear / partial best receipt | 4 / 3 | 3 / 4 |
| Refusals / identical repeat refusals | 5 / 2 | 4 / 1 |
| Repeated open offers / same balance checks | 2 / 1 | 0 / 0 |
| Transfers posted to other people | 0 | 1 |

There were no blank responses or empty speech results. Every command matched the run receipt and all five reflections completed. The two runs still fail the listener check. The counter in the open-offer row is a consequence of the change. It is not evidence by itself that an interaction improved.

- **09:20** Neither has local speech. Bruno begins boiling water. No unexplained empty decision.
- **09:21** Both have a busy kitchen and quiet reading. Inés checks the fridge. Mara and Julián read. Still no local speech.
- **09:22** Vale asks about the bathroom. At 09:22:45 Lucía checks her balance. At her next choice in that same second, the prior observations still agree. With the old choices she checks again. With the revised choices she sends 50 to Inés. It posts. The earlier local speech shows no request for the money. The recording cannot establish a private reason.
- **09:23** In V82 Lucía says the coffee is nearly done 12 seconds into a 90-second boil and interrupts it. In V83 Tomás asks Inés about shopping. She gets the line and waits for the kettle.
- **09:24** In V82 Lucía announces a fridge check. In V83 Inés receives only part of Tomás's snack question. She heads to the kitchen three seconds after the question and checks the fridge 20 seconds later. This sequence is compatible with a response. Her reason is unknown.
- **09:25** In V82 Lucía repeats her announcement after 46 seconds while Alma does a fridge check. Martín offers his phone, tries twice more, and Bruno takes it four seconds after the original offer. In V83 Vale starts a ten-second approach to the bathroom 13 seconds after Bruno starts leaving. Tomás offers hot water to Inés, sets it down and leaves in the same second. Her late greeting addresses neither question.

The activity judgments correctly identified the coffee and grocery problems. They also illustrate two blind spots. The control's attempted repeats accompany a genuine handoff. In the preferred clip the bank transfer is real, but Lucía's announced look out the window never happens. Her last input was at 09:22:45. She is awake in the living room with no recorded task or movement through the cutoff 195 seconds later. This turn included two other commands, so the existing [single-command pause check](../packages/model/src/measure/conversation-pauses.ts) excludes it. Investigate mixed decisions separately. Neither a silent interval nor a transfer proves a mistake.

### Which payments happened?

The [transfer check](../packages/model/src/measure/personal-transfers.ts) separates explicit requests from postings. It matches the agent, time, device, amount and result, checks command order and decision boundaries, and uses the credited account recorded by the world. It does not infer identity from an alias. Count wage payouts, store payments and physical cash separately. A pair of postings with the same sender, recipient, sum and recorded time deserves inspection. There is no inference about motive or time within a tick.

Through the first 87 runs there were 12 explicit transfer commands. Three were refused. Nine matched postings, eight of 50 and one of 10. Three immediately followed a same-device balance check. One pair posted twice in a single decision, Julián to Mara at 09:23:40 in the V80 Llama seed 03 run. The postings occurred in the Llama comparisons. A separate pass over the raw ledger matched senders, recipients, sums, times and immediately preceding checks. The revised observer view shows nine payments once each and preserves both postings by Julián. Previously it also printed the tool acknowledgement for each payment. Keep the earlier panels and judgments as originally shown.

For seeds 06 and 07 retain the paired ten-minute plan above. Review money and extended pauses after mixed decisions in addition to the fixed panels. Require both seeds to support a behavioral benefit before treating the development preference as replicated. An unprompted payment or another missed reply can outweigh any reduction in redundant selections.

### Pauses after several actions in the same decision

The [additional group](../packages/model/src/measure/conversation-pauses.ts) covers a final local utterance after a same-place use, hand or take attempt by the same person. Keep earlier refusals distinct. Require explicit outcomes in order after one verified input. Exclude movement and waits. For the first 30 seconds after the observed or estimated end, apply the original single-command tests unchanged. For quiet cases, measure the continuous awake interval until another decision, an intervening change, loss of coverage or the end of the recording. Only describe what is observable. A cutoff is a lower bound.

Across the 24 structured runs through seed 01 there were 39 such turns. In 24 the speaker got a new decision within the window. One window was cut short and seven could not be verified. Seven showed more than 30 seconds without a new decision or displayed activity, including six with future wording. A separate pass checked command and wake counts on all 39 and every one of the 1,201 body samples in the seven longer intervals, including speaking time. No visible work, sleep or movement contradicted those intervals.

| Person and run | Observed seconds after speech | What followed |
| --- | ---: | --- |
| Rosa, Qwen V80 seed 02 | ≥237 | Announced tea after looking up her balance. No further decision before cutoff. |
| Mara, Llama V70 seed 02 | 67 | Said she would check on her mother later. The next input followed a signal. |
| Martín, Llama V80 seed 02 | 146 | Announced a shopping trip. Next chose to walk to the kitchen. |
| Rosa, Llama V70 seed 03 | 271 | Announced a store trip. Next chose to go to that store. |
| Mara, Llama V70 seed 03 | 227 | Asked to talk later. Next routine decision was on time. |
| Lucía, Llama V82 seed 01 | 38 | Mentioned coffee, then went to the kitchen. |
| Lucía, Llama V83 seed 01 | ≥192 | Announced a quick look out the window. No further decision before cutoff. |

Dropping all pauses would erase appropriate deferral and the eventual store trip. The two clearest misses both follow a balance check and end with a statement about a short household task. Both women had already returned for one decision after speaking. A controller change needs to prevent repeated speech from scheduling itself indefinitely.

### Next tests on the shared controller

1. Check exact duplicate phone transfers in a single decision against the ledger. The same amount to the same resolved person in the same decision must have at most one effect. Preserve refusals, other recipients, other sums and a fresh choice next decision. Test both the free-form command and structured menu. Do not block sending money based on guesses about a person's motivations.
2. Keep the original comparison between V82 and V83 on 06 and 07 as planned. Its archived builds predate the duplicate correction. Do not claim it tests the correction.
3. In a separate build on top of the payment fix, offer one ordinary opportunity to decide again after a quick attempt followed by local speech at home. Do not check the wording, choose the response, renew this opportunity with more talk or interrupt other work. Preserve a genuine decision to wait. Check the six-minute Llama seed 01 and Qwen seed 02 (ten minutes) against controls with only the payment fix. These are deliberately selected cases previously shown to contain a long tail. Inspect the first changed choice, other actors, refusals, payments, completion, new repetitions and quiet cutoffs. Earlier attention alone does not qualify. Require useful next choices and broad support from both orders of activity review without a clear conversation regression before a fresh test.

## Action choices on Llama, seed 06

The two full activity readings and two additional readings with the receipt of speech marked preferred V83 at moderate confidence. The speech readers split, both choosing the first file. All 43 cited excerpts matched their time and source. All readers used the same model family. The more popular recording exposed a serious problem with the menu.

| Observation over ten minutes | V82 | V83 |
| --- | ---: | ---: |
| Body commands / completed reflections | 196 / 4 | 187 / 2 |
| Decisions / empty / wait | 146 / 0 / 9 | 144 / 0 / 14 |
| Refusals / identical repeat refusals | 16 / 5 | 1 / 0 |
| Open offers repeated / unchanged balance checks | 5 / 7 | 0 / 0 |
| Activity completions / interruptions / cutoffs | 40 / 5 / 5 | 37 / 8 / 5 |
| Local lines / up to three words | 16 / 1 | 8 / 1 |
| Personal transfers posted / exact same-decision repeats | 2 / 1 | 4 / 1 |

All 389 calls reconcile. Neither run had a blank response or empty speech command. Both fail the listener check. Both had one normal-volume line with no recorded listener. V83 offered no opportunity to check for a repeated six-word phrase by the same speaker. Its zero cannot be counted as improvement. The recorded actors and their actions show why the numbers need review.

- **09:20** Both start with Tomás at the window, then boiling water. Julián boils water and Alma starts mate.
- **09:21** Inés checks her balance at 09:21:10. The second phone action is a recheck in V82 and a transfer to Alma in V83. In both versions Tomás interrupts his boil to check the fridge. Lucía starts drawing in V83 after Alma puts down the pencils.
- **09:22** In V82 Tomás starts a snack and in V83 he starts boiling again. Inés lies down in V83. Mara and Diego start cooking in both.
- **09:23** Nico greets the shop in both. No listener is recorded. Rosa starts boiling. The rest of the minute has no more spoken starts.
- **09:24** Alma starts a pour and coffee in V82. Inés takes Tomás's phone in V83. No local speech starts in either.
- **09:25** In V82 Tomás arrives at the shop, asks Nico about bread and Nico replies two seconds later. In V83 he takes a book and starts a pour. Inés transfers money to Mara, then starts cooking.
- **09:26** Both have Bruno addressing his mother Valeria as Mom. She responds by calling him Mom at 09:26:28. Both people have a clear receipt. The reciprocal title check flags the pair. The supplied design lists her as his parent. At 09:26:49 V82 posts the same transfer from Nico to Lucía twice.
- **09:27** In V82 Vale speaks a message for Mara aloud. The nearby listeners receive parts but Mara does not. In V83 Martín returns to reading and Bruno closes the window.
- **09:28** In V82 Tomás twice says he forgot his phone at home, even checking his balance on a phone in the second of the repeat. In V83 Rosa checks her balance at 09:28:53 and sends the same amount to Alma twice.
- **09:29** Martín says he needs to call Nico in V82. In V83 Inés asks Tomás about his day. He gets the words two seconds later and starts pouring. No spoken answer is recorded.

### Keep the read-only choice

On seed 01 the first changed choice came after Lucía checked her balance, command 78. On seed 06 it followed Inés's check, command 27. Offline reconstruction through 166 and 71 seconds respectively reproduced both original worlds and body frames. At each of those commands the two requests were identical after removing exactly one `check balance` entry from the old schema. Messages, sampling, seed, device and all other options were unchanged. The new answer each time sent 50 instead of checking again. We cannot infer the actor's motive.

Withdraw the lookup restriction. V86 (`6fb88303f`) leaves the read-only choice available and keeps the exact duplicate transfer guard. Offline, the seed 06 prefix with the new code matches the original V82 request at that decision. On seed 01 V82 also made a second refused bathroom attempt in the same second at 09:22:39. That option is no longer available. The new code could not reconstruct the full old prefix on that seed. Do not fill in a substitute response.

For a direct check on Llama, run V85 then V86 on 01 for six minutes and reverse the order on 06 for ten. Use the [local observer](interaction-replay.md#observe-choices-during-a-local-run) for these and the previously specified V84 and V85 controls. Locate the first changed choice and check repeat lookups, delays, transfers, different recipients or amounts, refusals and unrelated effects. A transfer in another decision can be appropriate. Do not trade a read-only choice for an unexplained transfer to improve a count. Use the earlier V82 and V83 pair on 07 only for the original test.

## Action choices on Llama, seed 07

All six readers preferred V83 at moderate confidence. The two readers in each of three conditions saw opposite orders. The activity and speech panels reproduced the planned test. The extra activity panel marked the first known receipt in a decision. All 41 excerpts matched. The judges share a model family and the recordings cover one morning.

| Observation over ten minutes | V82 | V83 |
| --- | ---: | ---: |
| Recorded body commands / completed reflections | 235 / 3 | 209 / 2 |
| Empty speech attempts / blank model responses | 1 / 0 | 1 / 0 |
| Decisions / empty / wait | 182 / 0 / 10 | 167 / 0 / 7 |
| Refusals / identical repeat refusals | 11 / 5 | 3 / 1 |
| Open offers repeated / unchanged balance checks | 3 / 4 | 0 / 0 |
| Activity completions / interruptions / cutoffs | 47 / 9 / 6 | 44 / 8 / 6 |
| Local lines / up to three words | 26 / 1 | 23 / 1 |
| Personal transfers posted / exact same-decision repeats | 3 / 2 | 0 / 0 |

The 451 calls include 444 recorded commands, five completed reflections and two additional body responses. Each run has a one-round gap and one empty speech attempt in aggregate. Neither has an empty decision. Check the [separate reproduction](interaction-replay.md#empty-speech-on-llama) before inferring the source. The listener check fails in both runs.

- **09:20** Inés and Tomás ask each other the identical question three seconds apart. She answers three seconds later.
- **09:21** Inés repeats the same rest line after 22 seconds. Tomás asks about breakfast, she suggests pancakes. Nico's greeting addressed to Tomás has no recorded listener.
- **09:22** V82 Inés says money is tight and offers her phone. In V83 she suggests eating together, talks about resting, then offers mate two seconds after Tomás starts cooking.
- **09:23** V82 Tomás posts 50 to Inés three times at 09:23:05. Each has a command and a posting. Her words were available to him. V83 Inés starts boiling water. Both have Nico greet Lucía by name.
- **09:24** Both have Alma ask Diego about lunch, hear about bread and offer to help. Diego gets the words. No reply is recorded. V83 Lucía mentions Rosa waiting.
- **09:25** In V82 Lucía asks for milk and bread. Only gist reaches Nico. No one begins speaking in V83. Inés starts mate and Tomás finishes cooking.
- **09:26** Both have Julián briefly acknowledge Mara. V82 Inés repeats the rest line a third time. In V83 she continues preparing mate.
- **09:27** V83 Inés finishes mate. No shared meal is recorded. Both have Martín offer his book and Vale take it two seconds later. She addresses Lucía, who does not hear it. Neither recording shows Vale getting another decision in the remaining 141 seconds after her line ends.
- **09:27 at the shop** In V82 Lucía orders noodles and yerba. Three seconds later Nico offers his phone, makes a refused repeat attempt and announces yerba. No pickup follows. V83 Nico appears to exclude Lucía from her own milk reservation. Only gist reaches her.
- **09:28** No spoken start in V82. In V83 Lucía returns yerba to the shelf and asks for milk. Nico receives only gist. Treating this as a reply to his earlier words would be speculative.
- **09:29** V82 Inés repeats the rest line a fourth time. In V83 people read, boil water and pour in silence.

The activity preference repeats on both reserved seeds. A preference on speech alone holds on only one. The unexplained transfers on 06 are sufficient to reject the combined menu change as a general fix. Keep the duplicate protection and test the restored balance option separately. Both versions here predate that protection.
