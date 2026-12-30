# What the readers caught next

Keep the [repeated scenes](interaction-repeats.md) and the [original comparisons](interaction-results.md) as separate evidence. A new check can change an assessment of an older recording. It cannot make that recording better.

## Following the groceries for 45 minutes

Both runs follow the [allocation plan](interaction-followup.md#new-observations-to-collect) from 09:17 to 10:02, seed `almagro-allocation-31`. The recordings have 2,700 one-second frames each. The world records and frames passed the integrity checks. Both have complete decision outcomes.

| Observation | V51 | V52 |
|---|---:|---:|
| Decisions with an explicit result | 622 | 573 |
| Spoken starts | 247 | 213 |
| Product mentions linked to purchases | 3 | 4 |
| Purchase paths | 4 | 5 |
| Linked mentions where a buyer echoed the product | 0 | 3 |
| Paths with the relevant words at both payment and release | 1 | 2 |
| Task boundary errors | 5 | 8 |
| Normal speech with no word-level listener | 1 | 2 |

The task errors comprise four and seven conflicts while Rosa sewed, and one carton accounting error on each side. Each scene failed both applicable checks. The later fixes for [contents of packages](interaction-followup.md#packages-and-contents) and [two-handed work](interaction-repeats.md#new-transfer-checks) are absent from both.

- **V51.** Rosa received milk and bread from Lucía and flour from Julián. Nico's errand involved a mask, a payment and an exchange of jokes. A buyer can carry out a request even without repeating it.
- **V52.** Diego asked Lucía for flour, yeast and bread at 09:18:22. She repeated the list 14 seconds later. The new memory cue surfaced this exchange at 09:38:13. This was its only appearance. She kept flour and bread at home and reported the missing yeast. Rosa also asked Lucía for flour. Tomás brought flour to Rosa, and Lucía delivered milk and bread. Matching by product alone would confuse the two requests.

**Judges.** Two fresh readers saw the activity records, two saw the spoken exchanges. The order reversed within each view. Each chose the second file. Each version therefore got one preference in each view. We cannot attribute the choices to the new reminder. Four more readers, each seeing just one scene after the doorway clarification, highlighted the same episodes within each version. These are reviewers from one model family looking at the same two recordings.

## Where a visitor stood

In V52, Martín and Bruno reached Nico's home at 09:51:01 and 09:51:04 while he was away. The display showed the shared room and the living area, making their visits look like entry into an empty apartment. The underlying record puts them at the doorway. Neither moved inside.

Across the first 57 recordings with the available household information, [arrival checks](../packages/model/src/measure/home-arrivals.ts) counted 110 visits. Of these, 104 had a recorded doorway and 105 had someone home. Five visitors arrived with nobody home. None of those five moved inside. Five visits included a move inside, all with someone home. The [observable record](../packages/model/src/measure/behavior-screenplay.ts) now separates an arrival spot from the area used for hearing. Missing movement evidence cannot prove that an occupant invited someone in.

## A desk without a laptop

Both single-scene readers of V51 noticed Bruno working at a computer at 09:33:12–09:36:12. Vale had the household's laptop out shopping. She set it down on the desk at 09:36:37. The interaction had passed the old transfer checks. The executable desk action could create laptop use independently of the inventory.

**Scope.** We matched starting scenes by their complete comparison digest after opening the design, hydrating its side files and enabling the language-model bodies. Thirty-two of 57 recordings matched. Twenty-seven of those contained 134 starts. Leave another 72 starts in 25 recordings outside this inference. In these particular designs Mara, Lucía and Vale each start with one laptop.

For each matched start, reconstruct possession from the opening stock and every preceding laptop offer, take and deposit in event order. An offer leaves ownership with the giver. In 26 cases no device was available to the worker (Inés 22, Alma two, Julián one and Bruno one). In two others Lucía had left a laptop in the living room without picking it up or putting it on a work surface. These 28 starts occurred in 17 recordings. Access here means access under the simulation's physical rules. The recordings cannot establish what a real household would own.

**Isolated replay.** Rebuild each of the 134 starting situations independently. Apply the earlier laptop transfers through the actual handoff code, using the recorded people and locations for each transfer. This reuses 21 distinct transfers 107 times. Ask for a default work session in the recorded area. All 106 reachable starts completed with verified identities. All 28 other attempts were refused. No other person acted during these short tests. The replay cannot say what the workers would have chosen instead.

**Change and controls.** V63 (`1eca69448`) restricts the option and execution to the [specific devices in reach](../packages/builder/scripts/society-portable.ts). A second worker can use another device. Writing remains possible without one. Handing out the current device stops that work. Starting work withdraws a pending offer of that laptop. [Regression cases](../packages/builder/scripts/society-laptop.test.ts) include unsuccessful reaches and attempts to resume on a substitute. [The evaluator](../packages/model/src/measure/portable-evidence.ts) checks availability through completion. Old runs without device identities have missing evidence even when the replay found a possible laptop.

**Plan before collecting V63.** Reuse the [box and tape scene](interaction-repeats.md#new-transfer-checks) with seed `almagro-basket-33`, 09:20–09:58 and the same settings. Compare the first sealed V63 run with V61. Check every laptop start, who uses the desk without a device, what else the people with previously unsupported attempts do, mistakes in the rest of the household, and whether a conversation or task resumes. Have two fresh readers see activity and two see speech, reversing order in each pair. V63 also includes the intervening decision recording fix. One comparison cannot isolate its effects.

## Was it strange to speak?

Across 57 recordings, the strongest hearing at normal volume was clear on 5,748 lines, partial on 212 and voice only on 13. All 13 failed the original scene convention. None of the 13 was wholly unheard. No scene rule has changed. The ten addressed lines had a nearby move, arrival or encounter. Three had no explicit addressee.

[Review context](../packages/model/src/measure/audience-context.ts) looks back five seconds for movements and encounters involving the named pair. It also marks movement recorded after onset in the same second or during the line. Where a verified prompt gave the speaker a direct line from the same addressee in this place in the last 12 seconds, it instead checks intervening movements from that line. These are short review windows, chosen after seeing cases. In two cases this identified a direct earlier turn. In V51 at 09:30:10, Vale replied three seconds after Julián greeted her and changed aisles. In V52 Nico moved to the checkout **after** the onset of his line at 09:43:23, within the same tick. Event order matters.

**Plan for the readers.** Keep all 13 voice-only cases. Match up to one clear and one partial-only case to each using speaker, place and model. Avoid reusing a control. Prefer the same run, then the same presence of an addressee, then similar word count. Show local activity and spoken lines within 15 seconds either side, concealing the hearing record. Then have two different readers see the same windows with that record. Use two opposite orders per view. Ask whether making the *attempt* was plausible, strange or unclear. Look for concrete cases where the recipient uses words they could not have heard. Do not use the readers to certify hearing or change the original rule. Overlapping excerpts, the same speakers and the same model family limit generalization.

**Results.** Run `pnpm --silent eval:audience RUN RUN ... --out NEW_DIRECTORY`. Use the two local sheets first and a new pair of readers on the hearing sheets. Score in ascending case number via `--score KEY.json --first VOTES --second VOTES`. Keep response codes P (plausible), S (strange) and U (unclear).

The 5,973 normal-volume lines yielded 13 voice-only cases with 13 clear and ten partial-only controls. Both local readers found the attempt plausible in 12 of 13 voice-only cases and all 23 controls. Both readers who could see receipts also found 12 of 13 plausible, agreed on 22 plausible controls and split over Nico's request for two people in separate aisles to step back. Neither Lucía moving to the first aisle after a faint call nor a familiar reminder about distancing establishes that she received hidden words.

All four marked Nico's 09:43:23 stock answer unclear. The 15-second cut hid Elena asking about water at 09:42:15 and 09:42:38, and Nico checking the cold case. Two readers also noticed a different line in V13. At 09:24:09 Nico answers a question about sickness at the end of 23 words that Tomás started three seconds earlier. The verified prompt already contained all 23, implying at least 345 words/minute even allowing the full extra second of uncertainty. The [word-access check](../packages/model/src/measure/word-access.ts) catches this timing issue. The apparent agreement on the target lines is weak evidence for reviewer sensitivity. There were no designed negative cases in this set.

**Follow-up.** On the same 36 attempts, increase the preceding window to 90 seconds, leaving 15 seconds after the start. Keep all matched controls. Use two new readers in reverse orders with hearing hidden. Check the one unclear case and report any other changes without counting the rereading as a new scene.

**Longer context.** With `--lookback-sec 90`, all 36 targets and matches were identical by recording and line ID. We shuffled their order again. Both new local readers found Nico's answer about water plausible. They agreed on all 13 voice-only and ten partial-only attempts. Of the 13 clear controls they both accepted 11, disagreed about the timing of one reply about news and both questioned the spacing request. The full record puts Nico at checkout, Tomás at the entrance and Lucía in aisle 2 at 09:31:56 in V22. Both names had their matching positions in Nico's input. An announcement to the shop is possible. A small step within any one section is unobservable. Calling this a proven body error would exceed the evidence.

**Interpretation.** Retain the failed scene convention next to the review evidence. Reviewers cannot establish hearing by how natural an utterance sounds. One delayed stock answer disappeared behind a short window and reappeared with enough context. In the longer view the readers sometimes saw the same exchange several times. These repeated readings are neither independent events nor proof that a more agreeable evaluation is more accurate.

## Speaking about a text while it is still a draft

In V52 Martín starts typing to Diego at 09:59:16. Bruno asks him to pass something along. At 09:59:42 Martín replies “Told him.” The related text goes out at 09:59:53. The recipient could not read the draft. The sender had the countdown in all three of his intervening inputs.

Across the 57 recordings, [the timing review](../packages/model/src/measure/text-timing.ts) found 66 drafts. Four overlapped six spoken lines from the author. Five lines had a preceding recorded prompt during the draft, all five showing a typing reminder. The other line had none between the start of typing and that utterance. A small English screen for past-tense claims at the beginning of a statement identified Martín's line. The screen distinguishes “I texted” from “Diego texted” but cannot tell which message the speaker meant or whether they were mistaken. It can miss paraphrases. Review all six lines. No spoken claim changes the message ledger.

The [author's cue](../packages/builder/scripts/society-phone.ts) now marks the draft as unsent, distinguishes transmission in progress and gives no confirmation of reading. It does not show the words to anyone else or force a particular response. [Tests](../packages/builder/scripts/society-phone.test.ts) cover delayed transport, composing at three clock resolutions and cancellations. A change in spontaneous claims needs new observations.

## The drawing Diego had seen

At 09:48:21 in V51, Diego asked Alma if the drawing was for Mara. At 09:52:14 he asked about the flags. She said she had finished, showed him the dog and passed him the drawing book. At 09:53:55 he offered it back, asking “All set for Mara?” Alma took it and said yes. Her reply reached his prompt at 09:53:59. At 10:01:41 he asked about *starting* Mara's drawing. Alma corrected him five seconds later. He might mean a different drawing. Her correction makes this worth reviewing.

The old prompt at 10:01:41 mentioned the book, without the words of that exchange. [The new review](../packages/model/src/measure/returned-items.ts) looks for two accepted handoffs in opposite directions within 30 minutes, a direct question around the return (±15 seconds), a reply within 30 seconds and verified prompt evidence in both directions. It follows further speech to the same person two to 30 minutes after the handoff. The screen for starts and possible corrections uses English wording, independent of the simulation. No inference of project status is made.

There were 221 accepted offers in the first 57 recordings. Twenty pairs matched participants, place, quantity and label. Nineteen involved a drawing book and one a cup of mate. None had individual copy identifiers. Five had qualifying exchanges. Four led to 12 later lines. None of the 12 prompts reproduced both earlier utterances in full. Only Diego's case had a start followed by a possible correction. This is a discovery sample concentrated on drawings.

**V64 (`312ef88ab`).** After a five to thirty minute pause, seeing the partner at home can bring back one literal [question and reply](../packages/builder/scripts/society-handoff-recall.ts). The cue uses the speaker's own question and a clearly heard answer that actually reached a previous prompt. It supplies no conclusion, and requires no new action. A superseding direct exchange or new incoming text suppresses it.

An isolated replay reconstructed the two people's public speech, direct receipts, handoffs and recorded prompts, holding the partners visible. It checked 96 later prompt opportunities across the five exchanges, including turns when the person would not actually have seen the partner. One reminder appeared, at 10:01:41 in Diego's exchange. It contained both earlier lines. Marking the answer unread and checking a bystander produced no cue. [Tests](../packages/builder/scripts/society-handoff-recall.test.ts) also cover two prompt formats, lost receipts, elapsed time and changes in the conversation. Reproducing a cue in the motivating case does not establish behavioral improvement.

**Plan before the next sample.** Use the exact V52 home design, 09:17–10:02, `almagro-allocation-31`, the same model and comparison settings and first sealed V64 recording. This returns to a known setting. Compare with V52 and inspect the rest of the scene, including interrupted work, device custody, draft claims, returns, subsequent behavior and any new failure. Ask two blind readers per view in opposite orders. Report whether each opportunity recurred. V64 includes several changes since V52. This is a comparison of the combined behavior, with no single change identifiable.

## Interruptions, V60 and V61

We used [the prespecified comparison](interaction-repeats.md#new-transfer-checks) from 09:20 to 09:58 with the box and tape fixture, seed `almagro-basket-33`. Both world records and all 2,280 frames per run passed verification. All 11 original checks passed on both recordings. The new device identity requirement makes both results incomplete.

| Observation | V60 | V61 |
|---|---:|---:|
| Decisions, all resolved | 479 | 515 |
| Spoken starts | 183 | 182 |
| Completed tasks | 90 | 95 |
| Interrupted tasks | 3 | 5 |
| Resumed from an interrupted balance | 2 | 5 |
| Still underway at the boundary | 7 | 6 |
| Invalid work while handling objects | 0 | 0 |
| Real interruptions for handling an object | 0 | 1 |
| Cardboard cuts | 4 | 0 |
| Laptop starts | 7 | 4 |
| Starts unavailable in isolated inventory replay | 3 | 1 |

**One relevant opportunity.** Inés chose 30 minutes of practice in V61 at 09:48:59. At 09:49:56 she put down her phone. The simulation interrupted the task after 57 seconds. She tuned for a minute, then chose practice again at 09:50:56. It resumed with 1,743 seconds remaining. The scene ended before completion. Alma also finished reading after two interruptions and Tomás completed a delayed meal. In V60 Rosa resumed sewing after texting, with 1,078 seconds left, and finished at 09:46:50. No matched problem occurred on the V60 side. These events show the mechanism works in live use. They cannot estimate a change in frequency.

Reconstructing the two opening designs and applying all relevant laptop transfers gave seven verified completions. In V60, Alma, Inés and Julián had no device in reach. In V61, Vale's laptop lay in the living room without a pickup. V61 also had one line during a draft, without an apparent claim of sending.

**All four comparison readers preferred V60.** Both readers in the activity view highlighted the late grocery text. Lucía went back inside for produce, Tomás noticed her absence, and they changed who would wait. Both speech readers cited the practical search for string, ending in a rubber band substitution. Martín and Bruno coordinating their garage while Vale needed the table stood out in both views. In V61 Bruno substituted a drawing book for a truck and passed the tape. The observed actions do not establish that the garage was finished.

**What else four single-record readers found.** Both V60 readers questioned Inés losing the context of her own bistro question. One flagged Lucía responding about Tomás when Alma asked what Valeria had said. At 09:45:11 Lucía had been talking to Diego about a link. Alma heard only part, then asked Diego at 09:46:37 and Lucía at 09:50:28. There was another conversation with Valeria about Tomás. A plausible misunderstanding survives both records. In V61 Diego told Alma that Lucía went to Rosa's 18 seconds after her return. He was in the kitchen, heard only a voice on her return, and had earlier caught the fragment about running Rosa's things up. A false report can be consistent with the person's observations. Other leads include an apparent second drawing of the same man, a report omitting masks from shortages, and extended waits at Elena's workplace. These do not prove an inaccessible thought or an impossible act.

**Interpretation.** The preferred scene had more unsupported laptop sessions. An unsent photo is an open intention, and this text channel cannot carry attachments. These are concrete reasons to retain physical checks, access to information, the rated interaction and the unresolved intentions separately.

## The answer lost its question

In V60 Inés asked Tomás about the bistro at 09:44:52. He responded “Still nothing. Not a word.” Three seconds after her question began, he had been shown the question. She got his answer at 09:44:57. At 09:50:30 she asked what “still nothing” was about. The answer was in that input. Her own question was absent. Across the next hour or until the end of the clip, seven prompts at least one minute after his answer repeated the words without that question.

**Measurement.** The [answer context audit](../packages/model/src/measure/answer-context.ts) requires a short direct question and return within 30 seconds, with full word access in both directions verified in the prompts. The selected answer must be at most 145 characters, the question at most 160. Look for a full, attributed answer in reminders one to sixty minutes later. Stop counting at a repetition of the same answer from the same person. Exclude ambiguous later copies. Check for the literal quoted question. Excluding paraphrases and other memory means this can measure a prompt omission but cannot establish forgetting.

Of 1,184 qualifying pairs in the first 59 recordings, 11 were later copies. We found 292 answer pairs with reminders in 32 recordings. These include 143 answers of at most six words. Across 4,331 prompt occurrences, 70 quoted both utterances. Of the 292 pairs, 287 never had the literal question in these prompts. For 244 pairs at least one reminder came five minutes or more after the answer. The most repeated appeared in 61 prompts. Occurrences share utterances and cannot be treated as independent conversations.

**V65 (`56c4a650e`).** The [simulator](../packages/builder/scripts/society-earlier-exchange.ts) preserves the asker's question beside a direct answer that was already being selected for recall, using the speaker's own history. It does not consult the partner's private state or claim what they understood. It skips an intervening direct answer and will not fill in a fragment. The two-reminder limit remains. [Tests](../packages/builder/scripts/society-earlier-exchange.test.ts) exercise both prompt formats and wrong participants.

**Isolated replay.** Supply the timing, identity and read status of each verified answer, the previous 120 utterances of the asker and all public speech up to the current input. Hold reminder selection fixed. The memory function returned the correct question for 4,291 occurrences covering 289 of the 292 pairs. This includes the 70 already present. The other 4,221 would add an average of 71 characters to the selected reminder, before separators. For 40 an intervening reply prevented a match. For each match separately changing the hearing to partial, marking the reply unread or changing the speaker prevented the cue. This tests assembly. It does not demonstrate that people then remember better.

**Plan before observing V65.** Return to the V64 allocation setting as a matched comparison with V65, changing only the memory pairing. Compare reminders with the questions quoted in full, absolute opportunities and omissions, and whether reminders about different topics are displaced. Check timing, physical failures, changes of plan and follow-through independently. Keep the first sealed recording on each side. Use two new activity readers and two speech readers with reversed orders. This is one sampled pair with a known starting scene. Preserve a preference against V65 or lack of opportunities if observed.

## Two homes following the same sequence

At 09:38:12 in V52, Bruno asked about biscuits and Alma about cookies in different apartments. Both mothers had arrived within seconds. Each answered at 09:38:13, mentioning bread. At 09:38:14 both children started drawing for five minutes. Both replies were partially heard. In this case the verified prompts included the partial lines. The three wakes in each home were triggered by signals, without recorded lateness. A common arrival time, similar routines or a constrained action list can explain some similarity. There is no evidence of a private message crossing between the homes.

**Plan for retrospective screening.** Use the first 59 recordings. Count tasks initiated at home by residents within one second of the same label and duration starting in a different household. Separately identify a resident addressing another, a direct return in one to five seconds, then the first speaker starting a timed task within five seconds of the return. Compare these sequences across homes, requiring aligned starts and equal delays, task labels and durations. Keep word access, movement, arrival, clock source and child status as observations. No lexical matching or assumption that an action was caused by the reply.

For a time-shift comparison, order each pair of homes by identifier. Keep the first home's clock fixed. Shift the other home's whole sequence by each integer offset of 5 to 60 seconds in either direction. For the comparison, allow an anchor in the first home only if its full search range is observable. Show edge cases separately. The clocks share calendar events and schedules. The 112 offsets are sensitivity checks on the same recordings. They cannot supply independent trials or a calibrated significance level. The original example was selected after inspection.

**Findings.** [Household timing](../packages/model/src/measure/household-timing.ts) uses the allocation scene's roster as a common reference across these recordings. Earlier variants need not match that exact scene. There were 3,806 resident starts, 165,975 cross-home pairs and 248 starts within a second of each other. Of those 248, 39 matched on label and duration, in 21 recordings. Seventeen coincided to the second. Excluding edge anchors leaves 32 matches across 19 recordings. The 112 clock shifts gave 6 to 30, averaging 17.24.

| Retrospective sensitivity check | Starts | Matches away from edges | Range after shifts | Average after shifts |
| --- | ---: | ---: | ---: | ---: |
| Each person's duration explicitly chosen | 640 | 2 | 0–2 | 0.21 |
| Both durations supplied by default | 2,237 | 28 | 5–25 | 13.94 |
| Omit pouring | 3,341 | 19 | 3–22 | 9.21 |
| Omit window actions | 3,403 | 21 | 4–28 | 14.84 |
| Omit first five minutes, reset edge calculation | 2,773 | 14 | 0–13 | 6.16 |
| Omit both first five minutes and windows | 2,416 | 3 | 0–10 | 4.01 |
| Retain first recording per seed in the study list | 1,672 | 17 | 2–16 | 8.13 |

Thirteen of the 32 interior matches were pours, 12 within five minutes of the start on the anchor clock. In nine pairs both people began pouring the second another task ended. Twelve pairs had at least one such start. The two pairs with explicitly chosen durations were the children's drawings and public applause. There were 23 distinct seeds. Settings, models and recording lengths differ.

Of 2,053 direct exchanges, 317 were followed by the first speaker starting a timed activity. Four of 1,407 cross-home pairs began within a second of each other. Only the selected children's sequence matched both delays, the task and its duration. Of 1,336 pairs with interior anchors, no shifted comparison produced a match. Verify the exact speaker, receipt and room before inferring any shared behavior. The measure tests timing, not equivalent meaning. The schedule, communal cues and default durations explain much of the clustering. There is no general penalty or added random delay.

**Handling in the same recordings.** Among 753 pickups and deposits there were 126 actor-seconds with several records. Twenty-one mixed both directions and ten included the same label. All eight groups with the same tracked object moving both ways involved Rosa's masks. Her sewing table and the doorway share the modeled living room. In V60 at 09:44:50 Lucía took three groceries at the doorway and put two labels back. The quantity and intended recipient are recorded, but the items have no individual copy identifiers. Log order within a second cannot establish hand motion or distance. The [handling control](interaction-validation.md#several-pickups-in-one-second) explains why these remain visible for review.

## Who said the remembered words

A question can be repeated in someone else's speech, an incoming message or the answer itself. The new [attribution check](../packages/model/src/measure/answer-context.ts) uses the recorded recent-history section, the minute, the speaker name and the entire direct quotation. Count a question separately when introduced as the person's own words at the correct minute, including an explicit question to the respondent. Distinguish this from the words appearing anywhere in the prompt and from the question immediately preceding the answer. Ignore unstamped quotations in other fields. These are text observations. A missing section in a different client format is not evidence of forgetting.

The same 4,331 occurrences and 70 literal questions survived the stricter check in the first 59 recordings. Forty questions were immediately before the corresponding answer and 3,406 answer occurrences shared a prompt with a second answer. An occurrence counts once per focal answer, so a prompt can contribute twice. A second answer does not necessarily concern a different topic. The [controlled two-topic test](../packages/builder/scripts/society-earlier-exchange.test.ts) checks recall, the current situation and the compact prompt. Two separate questions and their answers survive together. When a third exchange qualifies, the oldest pair leaves the two-answer list.

For V64 and V65 keep these counts along with the earlier literal measurement. Compare two-answer retention only where two selected reminders can be established. The number of spontaneous eligible questions can vary even at the same seed.

## Controls before opening the next recordings

**Two-answer retention.** For V64 and V65, reconstruct the recent reply list in receipt order. Use the last 120 timed receipts per listener, the previous 60 clock minutes and the simulator's existing agreement, correction and request expressions. Require two distinct dated reply entries with a clear call, speaker name and verified earlier presentation of both. Check both entries in the current prompt in order, including when the current prompt shows no replies. Retain the number of distinct pairs. Exclude ambiguous repetitions and unverified inputs. This can detect one reply disappearing when another gains context. It cannot prove other memories survived model context compression.

**Changing the test without changing the story.** In the first 59 recordings one negative control initially failed. Changing every inventory ID in V60 renamed the scissors and box but left the old box ID in the task. This correctly triggered a custody error in the altered copy. [Correcting the control](../packages/noopolis/scripts/interaction-equivalents.test.ts) preserved all 259 eligible neutral results. The 1,947 eligible injected faults were all caught, including a workpiece replaced at completion. There were 847 instances without a clean comparison, 569 without a suitable event and 154 unavailable neutral edits. Of 57 attempted error types only the missing laptop had no eligible live example before V63.

**Checking the readers.** The [ballot checker](interaction-study.md#compare-a-change) requires an exact timestamped excerpt from each file for a directional choice or a tie. A synthetic control marked B twice on the earlier grocery pair. This identified two different runs. Moving one timestamp one second later rejected the ballot. The guides were tested against both complete and speech-only files. The check does not decide whether a claim is justified. Retain the original vote separately if an excerpt needs correction.

**Reference check.** The [two-answer check](../packages/model/src/measure/answer-context.ts) identified 3,233 eligible prompts, 326 distinct listener and answer pairs within recordings, and 20 exclusions due to absent prior verification in the first 59 recordings. Twenty-six recordings had an eligible prompt. All eligible prompts retained both answers in order. Changing their order, removing one and removing both each produced an observation in [controlled tests](../packages/model/src/measure/answer-context.test.ts). The other recordings do not count as successes. This is a check of a specific reminder policy. The labels do not imply that either line was a fitting reply.

## What changed when the laptop was required

**V61 and V63, 09:20–09:58.** The V63 log and 2,280 frames passed the recording checks and all 11 behavioral checks. All 499 decisions resolved, with 410 actions and 89 waits. We saw 189 spoken turns and verified 251 prompts against incoming speech. Ninety timed activities ended normally, four were interrupted and five were open at cutoff. Two interrupted activities resumed. Three lines occurred during 21 draft periods. None appeared to claim a message had already gone out.

V61 has four laptop starts without recorded device IDs. In V63 all three starts were on devices in reach. Vale used hers from 09:25:15 to 09:31:15 and put it down. She picked it up again at 09:41:10 and 09:57:28, putting it down in between. Mara used hers twice for three minutes each. Alma chose desk writing and finished two ten-minute sessions. A third was interrupted. Tomás ate for 208 of 312 seconds, then resumed and finished the remaining 104. Inés played cello for 823 of 1,200 seconds and resumed with 377 seconds left at 09:57:57. We saw only the first three seconds of that return.

**Four readers.** The activity readers split. Both marked the second recording, which represented opposite versions. Both speech readers preferred V63. All 16 supporting excerpts were checked against the files. Bruno objected to a ramp at 09:33:26 and returned to the garage after homework at 09:53:17. Readers also liked Alma's mirror proposal. In V61 the figure in pajamas may have been a later revision. One reader preferred the search for the truck and the book used in its place. Preferences describe these excerpts, with no estimate of population frequency.

## Bread that could only be eaten

Both activity readers questioned the second trip. At 09:45:22 in V63 Lucía said the rest of the shopping was Rosa's. Diego put the bread in the pantry at 09:53:50 and told Lucía at 09:54:27. She checked the fridge for 20 seconds and left at 09:55:03. She picked the same bread at 09:57:30. The run ended before any second payment. She never tried to retrieve a loaf. Inspection showed the simulator had converted the first loaf to a portion with no way to get a package back.

The [review cue](../packages/model/src/measure/pantry-retrieval.ts) looks for a pick of the same label by the original buyer within 30 minutes of storage. In the first 60 recordings, 24 had storage with 254 unpacked product entries, 41 put away by someone else. Only 86 had a full 30 minutes of follow-up. The buyer checked the fridge before the pick or end of the window in 108 cases. Three picks qualified. In [V25](interaction-validation.md) Lucía paid again for milk and bread. In V63 she picked bread. All three followed Diego putting groceries away. Quantities, beneficiaries and intent can differ. This is a reason to read the surrounding actions. It is never a failed gate.

**V66 (`9db44640f`).** An [intact package](../packages/builder/scripts/society-pantry.ts) can now be taken in the kitchen. Someone who has access to that kitchen can retrieve a package someone else put away. The model can still leave it there, make a mistake or buy another. We assume the household uses loose portions before opening the oldest stored packages. The recorded recipient survives. A portion claimed for a meal is unavailable until cancellation. Using part of a carton cannot create another whole one. There is no reconstruction of wrapped goods from the anonymous starting stock.

**First check the mechanism.** Isolate each of 94 recorded unpacking tasks across the first 61 recordings with purchases stored, including a synthetic source task ID for older rows. In a test home, replay the 266 product entries with their labels, counts and any recorded recipient. Use the real inventory, cognition, decision targets, handoff and evaluation code. A second actor in the kitchen retrieved 278 packages accounting for 373 pantry units. All 266 attempts in a different room and 266 attempts to take more after the last package failed. [Separate tests](../packages/builder/scripts/society-pantry.test.ts) exercise competition with meals, opening cartons and re-storage. This was a controlled choice by the test, with no chance of forgetting.

**Plan before V66.** Repeat the V63 project scene and seed from 09:20 to 09:58. Use the first sealed run, the same simulation settings and the same comparator checks on both. Count opportunities, displayed packages, spontaneous retrieval, delivery, repeat picking and payment separately. Check the fridge, cooking and ordinary use of those labels. Review any repeated deposits or storage loops, long gaps at checkout, interrupted work, remembered questions and two-answer retention, device use and failures anywhere. Use independent readers with both presentation orders and both views. The comparison includes intervening memory changes. A run without a relevant opportunity cannot test whether the behavior changed.

## What changed in the home allocation recording

The V52 and V64 recordings matched on scene, clock, model, settings and seed. Each covered 2,700 seconds. V52 had seven conflicts between actions and tasks, two lines with no visible listener and missing laptop identities. V64 passed all 11 checks. It had 634 resolved decisions including 120 waits, 236 spoken lines, 327 verified deliveries into prompts and four of four recorded laptop identities. Of 114 completed tasks, four resumed earlier work. Five tasks were interrupted and five were still open at the end. None of 14 drafts coincided with a line by its author. Alma handed Lucía a drawing book at 09:55:32 and Lucía handed it back eight seconds later. At 09:55:57 the earlier exchange was shown. There was no later line to that partner before the cutoff. A returned book alone says little about memory.

Both activity readers chose B. Both speech readers chose B too. Reversing the order therefore gave **one vote each per view**. Excerpts were verified. In V52 they liked interruptions, the wait for bread and the school assignment resurfacing through the parents' texts. Two families asking about snacks at the same second looked staged. V64 had Bruno using his shoe to estimate the lift width at 09:32:17, then checking his drawing against it at 09:48:40. Alma corrected her mother about the pencils. Two additional readers who saw V52 alone noticed the premature claim about the text. Both readers who saw V64 alone questioned the checkout pause, missing coffee and an offer to help with dough.

## Shopping requests that disappeared before the receipt

At 09:22:15 in V64 Lucía offered to pick up flour and coffee. Diego's “Yeah, both.” at 09:22:20 reached her input at 09:22:22. Ground coffee appeared in the aisle at 09:34:48 and in her input one second later. At 09:41:35 she bought flour and Rosa's milk. All eleven literal reminders of Diego's reply through payment, and seven more later, omitted her question. He did not need to repeat either product. An omitted item could be a deliberate decision. There is no ground truth about her intent.

**Why the earlier check missed it.** V64 showed neither the question with any of 257 selected direct-answer reminders nor a displaced answer in any of the 288 two-answer prompts (22 distinct pairs). The quote from Diego appeared in a different list of visits. Looking backward from purchases also missed items that never reached the receipt. The [question check](../packages/model/src/measure/answer-context.ts) now separates the lists. The shopping review also follows short, verified affirmations of two named items and records subsequent corrections, opportunity and cutoff separately. It never counts an omitted purchase as an error.

**Testing the screening rule.** Use `pnpm eval:groceries "$RUN" --before-checkout --out "$OUT/requests"` with a private output directory. Sample verified product mentions from incoming speech or opened texts in the three hours before an itemized checkout, including products absent from the purchase. A single utterance can supply multiple products. Instead of judging the outcome, ask two new model readers per set to label the specified product using earlier context, with the case order reversed. Use request, decline, other and unclear. Compare against agreed requests and agreed nonrequests only. The older [purchase-selected cases](interaction-followup.md) answer a different question.

| Cases | Agreed requests and others | Narrow rule caught / false alarms | Any cue word caught / false alarms | Revised rule caught / false alarms |
| --- | --- | --- | --- | --- |
| Development, first 45 runs | 77 and 89 | 28 / 3 | 68 / 18 | 74 / 0 |
| Discovery, six familiar runs | 35 and 58 | 18 / 2 | 27 / 9 | 32 / 3 |
| Reserved, ten intervening runs | 23 and 21 | 11 / 0 | 21 / 0 | 22 / 0 |

Two development cases split and three were ambiguous. All three false alarms in discovery were someone repeating Rosa's list. “Yerba too” escaped the revised rule in the reserved set. We froze the revision at `4ca6ce4bf` before reading those labels. These are 308 correlated examples with same-model judgments. The reserved set was held back from this revision only. Use the identical rule and new judges on V65 and V66. Keep the separate affirmation control because “both” itself names no products.

## The next two matched recordings

Four readers per pair saw the same complete interval. Two saw actions as well as speech. Two saw only speech. The order was reversed within each view. All 32 quoted excerpts matched the files and times supplied. These readers used the same model. Their preferences describe two performances, with one sample per version in each setting.

| Observation | V64 | V65 | V63 | V66 |
| --- | ---: | ---: | ---: | ---: |
| Minutes, same setting within pair | 45 | 45 | 38 | 38 |
| Resolved decisions | 634 | 562 | 499 | 506 |
| Including waits | 120 | 99 | 89 | 98 |
| Spoken lines | 236 | 186 | 189 | 207 |
| Verified speech presentations | 327 | 228 | 251 | 281 |
| Completed / interrupted / cut off tasks | 114 / 5 / 5 | 110 / 6 / 9 | 90 / 4 / 5 | 85 / 2 / 5 |
| Direct reply reminders with the question | 0/257 | 167/194 | 0/154 | 237/246 |
| Two selected answers still shown in order | 288/288 | 199/199 | 140/140 | 169/169 |
| Blind choices with activity | 2 | 0 | 1 | 1 |
| Blind choices from speech | 2 | 0 | 0 | 2 |

All four recordings passed the 11 checks. All decisions had explicit outcomes. The prompt check found no conflicts with the recorded receipts. The independent distance check below shows why a consistent receipt can still be implausible.

**Allocation, V64 and V65.** In V65, 159 of the 167 recovered questions immediately preceded the answer. The 27 missing instances were a single exchange. At 09:29:15 Lucía asked about heading down to Día. At 09:29:16 Tomás asked a question too. A reply at 09:29:18 might refer to something else. Keeping these reminders unpaired was defensible. Two other prompts had insufficient evidence to check both answers. Quotes from earlier visits still lacked the question in 95 of 106 reminders.

The readers preferred V64's return to the shoe measurement and the pencils. They questioned repeated greetings and people talking past one another in V65. Separate readers who saw only V65 liked the reimbursement of $48. A complaint about who handed over an item needs caution. At 09:28:38 the pickup preceded an offer at 09:28:43. The order warrants inspection without settling the meaning of a later remark.

**Projects, V63 and V66.** In V66 all 237 included questions were adjacent to the answer. Two more prompts lacked sufficient evidence to verify two-answer retention. None of 77 earlier-visit reminders included its question. Five laptop starts had five verified device IDs. There were 11 outgoing drafts, one line during a draft and no early claim of sending. Both activity readers chose the second file, so their choices canceled. Both speech readers preferred V66. They liked the scissors warning that reappeared ten minutes later, the slippers drawing and the return to sewing. They questioned Tomás asking a similar question twice in V63. The activity readers also liked the change of plan in V63 after an objection to using the lift.

**Did anyone use the pantry?** Five V66 tasks stored 13 entries. Nine residents saw the retrieval option in 27 prompts. One used it. At 09:30:59 Rosa changed her order to milk and yerba without bread. Lucía repeated it at 09:31:07. At 09:42:58 she took an intact pack of yerba back out. She left the two items at the door by 09:44:18 and collected $227 at 09:44:31. Rosa picked up the yerba at 09:44:51 and stored it at 09:45:53. No repeat pickup was observed. None of these purchases had a full 30 minutes of follow-up. This demonstrates one successful handoff, with too little observation to estimate a change in duplicate shopping.

## What the shopping screening rule missed

Before tuning on V65 and V66, the frozen rule found 11 of 16 agreed requests, raised one false alarm in 16 agreed nonrequests and left seven cases split between readers. The false alarm was a report about what was on a shelf. Requiring evidence of an earlier offer before interpreting a short list, and separating someone else's list from one's own request, helped on the familiar clips. After revision the screen found 146 of 151 requests with no false alarms in 184 agreed nonrequests across the 347 earlier and fresh cases. Twelve cases were uncertain or disputed. This is a fit to inspected material.

In a separate 32-case writing exercise the first version caught seven of 14 requests and made three false alarms. The tuned version got all 28 agreed cases right. On 32 new examples with two new readers, the same version caught 11 of 14 requests and flagged four of 14 nonrequests. Four cases were unclear. Quantity corrections, indirect requests and questions about price still cause trouble. These written controls are challenges to the rule, with no claim about the frequency of such utterances. **Keep request detection as a prompt for review.**

**Product details.** At 09:21:45 in V66 Lucía checked the kind of flour Diego wanted. His 09:21:47 reply specified 000. She saw it at 09:21:50, explicitly selected 0000 at 09:34:58 and paid at 09:37:05. It was the only flour available. The [variant check](../packages/model/src/measure/shopping-variants.ts) found two matching milk descriptions and this discrepancy in 63 runs. Deliberate substitution is possible. Independently, three tests reproduced a mechanical error. The resolver lost numeric grades and could return a different product for a specific request. [The fix](../packages/builder/scripts/society-shop-labels.test.ts) requires all specified details when selecting, reserving, returning or releasing a product. Repeating 516 recorded shelf choices against fresh stock gave the original selection each time. Checkout collections were outside that test.

## Pausing after payment

The [review](../packages/model/src/measure/checkout-windows.ts) follows the buyer after a sale. Of 130 verified payments, 121 had a recorded departure. Eleven buyers' visits included at least two minutes at the counter after payment. In 22 visits there were 35 complete inactive waits. Of those waits, 26 had no given reason, 15 started beside another customer and six coincided with another sale. Eight ended without known timing evidence, 24 with a signal and three on the normal schedule. The last three were all Vale. The waits lasted 259 seconds in V61, 254 in V64 and 227 in V65. Someone nearby does not prove obstruction.

**V68.** The [decision clock](../packages/builder/scripts/society-decision-clock.ts) offers one earlier opportunity to reconsider after an unspecified wait at a shared counter following payment. The buyer decides whether to leave. Another signal can still arrive first. Replaying the 35 recorded waits and the people present in isolation yielded 11 eligible opportunities. Seven would come sooner, including Vale's three after 18, 19 and 20 seconds respectively. Five negative controls per eligible wait gave no extra decision. This measures new opportunities, with no evidence yet that Vale would move sooner.

## Replaying the missing question

**V67 (`559e4922b`).** In both prompt formats the simulator can now put a person's own question beside a full quote from an earlier visit. It retains the earlier selection and its order. A passing greeting, location without words, incomplete quote, unread answer, overheard exchange, intervening direct remark or a new session cannot supply this pairing.

In 61 recordings, 2,007 such reminders covered 140 distinct exchanges. Only 27 occurrences across two exchanges had the question. Holding selection fixed, 1,952 occurrences across 138 exchanges recovered it, including all 18 coffee reminders. Four negative tests per match rejected 7,808 changes to audibility, read status, identity or direction. Adding the question would extend 1,534 prompts by about 112 characters on average and at most 343. For the 55 remaining omissions the partner said something else while the question was still being spoken. We kept those unpaired.

**With competing answers.** Reconstruct the last 120 received lines using receipt order and verified earlier prompt reads, the asker's own prior utterances and the public speech record. Run the old and new memory builders with the same shop context. All 10,655 prior entries in 1,608 reconstructed histories survived in order. This reproduced 1,944 of the 2,007 travel quotes. With the old builder 29 carried the question, with the new one 1,889 did. All 2,240 additions, including questions for other replies, matched the asker's own recorded words. This is a controlled replay with a fixed setting and without concurrent tasks or new incoming words. It cannot tell us what Lucía will decide next.

## Hearing while walking

The [headless reader](../packages/noopolis/server/recorded-observations.ts) now retains the distance between a speaker and a recorded listener at each frame of a passing line. It uses the headless engine’s metre scale and keeps no route coordinates in this table. The [review](../packages/model/src/measure/passing-hearing.ts) asks whether a clear receipt is compatible with an ordinary human voice and listener, the widest encounter (6.5 m horizontally and 2.6 m vertically), and the recorded volume. A normal voice under the simulator's street conditions is clear to 4.25 m before rounding. Samples at or after the estimated end do not count. These are simulator assumptions. They cannot establish what a real walker could hear.

Across 63 recordings there were 344 passing receipts, including 83 partial and two voice only. Of 259 clear receipts, 39 lacked the required evidence in four early recordings. Of the other 220, 18 in 13 runs warranted review. Twelve were outside at the first sample. Six left range during the line. Four of the 18 crossed only the voice threshold. Eleven of the 18 had distinct listening and receipt events. In V66 Lucía's thanks to Tomás started at a separation of 7.4 m, yet he received all of it.

**Test before changing the simulator.** Reuse those 220 recorded movements, their original line, volume, speaker and seed in an isolated two-person walk. Give every pair a shared destination and an expressed plan to walk together, making the companion shortcut available in every case. Use the measured horizontal and vertical separation each tick. Keep the old and new outputs, including lost or shortened words. Count duration disagreements separately. Preserve full receipts in the 202 in-range controls. Also test people passing without a shared plan, no measurements, arrivals, partial speech and multiple listeners. This will test the implementation against the simulator's own physics, not independent validation of its hearing distances.

**Replay result.** On the previous implementation all 220 were received clearly. The shared walking plan could put a companion back into earshot even after two live observations placed them apart. During a line the old check only asked whether both bodies were still walking and awake. The [revised path](../packages/builder/scripts/society-encounters.ts) uses the current pair and the initial hearing threshold at every intermediate observation. The [plan](../packages/builder/scripts/society-walking-party.ts) is a fallback when observations are missing. All 202 in-range controls kept the full words. The 12 outside at onset could no longer address that passerby. The other six delivered only the prefix. Where speech started, every duration agreed. Of 175 cases addressed to the listener, 165 still started. All 165 retained the name in the speaker's own history. The old path retained none. [Tests](../packages/builder/scripts/society-passing-voice.test.ts) cover a second listener, a doorway, masked words, missing positions and an exchange preserved across a short walk.

## The order of a pickup and someone else's advice

In V52 Lucía picked flour at 09:33:22 and bread at 09:34:38. Tomás described both at 09:34:56. At 09:36:26 she said “Good thing you spotted it”. Her remark might refer to either product. In V66 she suggested aisle two at 09:34:41, picked flour there at 09:34:58, then heard Tomás mention the flour at 09:35:02. Her thanks at 09:37:46 named flour. In both recordings she got the comment and her receipt in the prompt. Neither included a dated shelf pick next to the quote. We cannot rule out unrecorded help, courtesy or a different referent.

[Order review](../packages/model/src/measure/shelf-sequence.ts) now starts from a verified, clearly received location remark after the listener picked the same product in that shop. It excludes reserved collection and intervening arrivals. It reports earlier mentions and groups possible references by later acknowledgment. Across the first 63 recordings there were 13 product links in ten remarks, followed by two distinct acknowledgments. This is a review cue, with no effect on a score.

**V69 (`799b25a87`).** The [reminder](../packages/builder/scripts/society-shelf-recall.ts) can supply a shopper's own dated pickup beside an already selected complete remark from the shop. Check up to two products within ten minutes on each side of the remark. Compare only exact words shared by the label and the received line. Reconstruct just the events preceding the input and hold quote selection fixed. Of 194 product and prompt pairs, 13 were the first presentation. The remaining 181 were dated reminders in 144 prompts, covering ten product links in eight remarks. All 181 recovered the earlier pick, including both acknowledgment prompts. For each test, varying the voice identity, place, read state, hearing or address rejected all 905 changes. The extra context averaged 85 characters per affected prompt, maximum 135. This does not show whether the buyer uses it.

**Next live test, fixed before sampling.** Use V69 with the box and tape fixture, `almagro-basket-33`, Gemini 4 Hydrogen Low and V66's settings. Keep the first sealed run. The remaining provider allowance limits this comparison to 20 minutes, 09:20 through 09:39:59. Compare to the identical first 1,200 seconds of V66. Verify the source recordings before restricting observations and rebuild the first interval without later receipts, prompts or task endings. Check every incident of passing speech, visible picks, quotation order, payment pauses, incomplete interactions, timings and the full set of gates. Use fresh speech and activity readers in both orders. Count opportunities explicitly. Changes from V66 include the intervening memory and decision timing fixes. This is one comparison in a familiar setting.

**Sampling log.** The Gemini V69 attempt reached tick 183 and failed with HTTP 429. The requested retry delay exceeded three days. There was no sealed run. No conclusion about behavior follows. The verified interval reader passed the cutoff and tail integrity tests on earlier recordings.

**Separate Sonnet plan.** Try the same 20 minutes on the existing Sonnet 5.5 Low endpoint, V69 first, then V66 from its pinned source if service is available. Use the same fixture, settings, seed, review and evidence rules on both sides. Never pair across providers. If only V69 seals, use the single-run readings with no preference vote. Keep failed starts. The matched replays of measured movement and recorded prompts remain independent of this test.

**Sonnet and local pilots.** The second endpoint returned HTTP 429 at tick 7 with a retry delay of more than four days. No run sealed. Before considering an independent local comparison, check the first 120 seconds of the same fixture with seed `almagro-local-check-01`, four wakes of history and the unchanged endpoint tool interface. Require complete decisions and evidence of an exchange before using a local model in a behavioral comparison. The first pilot with Qwen 2.5 3B resolved one action out of 14 decisions. Eleven produced no action, one read was empty and one action was refused. Only one person spoke. Keep these provider checks separate from the 63 earlier observations.

The second pilot with Llama 3.2 3B resolved six actions and one wait in 14 decisions. Five returned no action, one read was empty and one action was refused. Its only spoken line, Diego at 09:21:07, consisted of “Can” and a stray backslash. This was already in the parameters of the successful verb, before any listener or screen processed it. The stored evidence does not locate the fault any earlier.

[Visible text](../packages/model/src/measure/visible-text.ts) now screens the public output for a stranded backslash, damaged characters, empty display text and serialized action or model delimiters. It keeps normal fragments and pauses. Of 7,715 lines across the original 63 recordings, none triggered this review. Of the first three local pilots, only Diego’s line triggered it. A test on 41,245 CHiME-6 lines and then 46,367 more caught every injected stray final backslash and left both the originals and controls with an added ellipsis alone. These are checks for particular defects in a transcript. They do not determine whether a line makes sense.

## When a question really was repeated

The [question review](../packages/model/src/measure/repeated-openings.ts) follows a speaker and an addressee between locations for one hour. It looks for short repeated questions and greetings, then distinguishes a recorded reply from evidence that a listener was shown it. Inspect missing words in the question and the identity presented to the listener separately. A new visit, uncertainty about the reply or a fresh reason to ask can make repetition appropriate.

Using the [exchange controls](../packages/model/scripts/interaction-controls/exchanges.ts), the first ten CHiME-6 dinners had 173 repeated questions out of 5,783 eligible instances and two repeated greetings out of 15. In the next ten these counts were 229 of 7,447 and 19 of 35. The human control follows the speaker alone. There are no reliable addressees for this purpose. Repeating each of the 13,280 eligible openings in isolation was detected every time. Changing the second speaker prevented every match. In 4,716 and 6,201 terminal questions, hide a word in the question or hide a word in an added two-word prefix. Both renderings carry the same number of words. All 10,917 pairs were separated correctly. The masks were constructed. These sessions have been used in development.

In the 63 recorded simulations there were seven repeated questions among 1,958 eligible questions and 18 repeated greetings among 713. Six of the questions were Bruno’s. All seven had evidence of an intact first question and a response. Six of the replies were clear. Six of the repeated questions were intact. At 09:29:19 in V65 Lucía asked Tomás about Inés. At 09:42:01 she asked again. The second receipt omitted the name. The first reply appeared to her as an unidentified voice with only nine of 13 words. Someone watching the complete transcript sees a different exchange. Neither the missing words nor a repeated question can establish her motive.

## What the requester could have heard

For the grocery review, `--as-received` limits the preceding dialogue to the target speaker's own turns and earlier verified inputs in the last three directed exchanges within two minutes. For a composed text the interval ends at the start of typing. An absent or ambiguous draft leaves no context. A masked word stays masked. An unidentified voice stays unidentified. Use the default view to reproduce the original study.

All 347 original clips reproduced exactly. This view changed 65 clips from 36 statements, including two product cases for a draft. Two fresh readers labeled those 65 clips in opposite orders. All 22 previously agreed requests and 41 agreed nonrequests kept their labels. Both previously split cases were read as nonrequests. No agreement here establishes the speaker's actual intentions.

At first we dropped the words as well as the name of an unidentified voice from the automatic screen. This lost a request for yerba and raised three alarms for a single report about Rosa's list. With the original words restored and the identity still hidden, all 347 automatic classifications remained as before. The screen found 21 of the 22 requests in the changed clips and flagged none of the other 43 cases. It missed a request for a second bag of flour for Rosa. These clips were already inspected during development. Retain the result on the separate unseen writing exercise.
