# Repeating the Almagro trials

The [earlier trials](interaction-trials.md) include examples where observers preferred the scene with more impossible actions. The [calibration guide](interaction-calibration.md) describes the controls and what the instruments can establish. Here the question is how much the results depend on the particular conversation sampled.

## Plan before collecting repeats

Freeze the original simulator at `75cf9f59c` and V33 at `ca4526cd3`. Use evaluator `b00a1760e` on both. Preserve both readings if a later check changes a conclusion. The scene is the expanded V22 export with the additional entry items and corrected itinerary. This holds the authored setting fixed. In particular, this design lacks the additional pencils and sewn masks from the later household trials. Report problems with the setting even if both versions encounter them.

| Repetitions per version | Local time | Seed | Main questions |
|---:|---|---|---|
| 2 | 07:17–07:42 | `almagro-repeat-08` | Does the breakfast make sense as a sequence of actions and talk? When do the Vegas actually eat together? |
| 2 | 09:21–09:46 | `almagro-repeat-09` | Do the locations, offers and pickups agree? Do speakers adjust after corrections? Is checkout followed by a plausible departure? |

Use all 13 people with `gemini-4-hydrogen-low` on the same local endpoint. Set adaptive deliberation, deep preset, Jungian psyche, selective council, 16 history wakes, no simulated latency, 1,500 one-second ticks, one tick per beat. Use the first two sealed recordings in each cell, including failures of the behavior checks. Keep unsuccessful attempts in the log. Pair in order of sampling within a cell. A retry for a provider or recording error does not replace a sealed outcome.

- **Primary checks.** Count body conflicts and minutes containing them with complete frames, alongside observed speech and transfer opportunities. Inspect the evidence at each flagged time. Separate checks without coverage. An unobserved purchase, quote or task ending cannot count as correct.
- **Secondary comparisons.** Report physically linked speech timing, meal overlap, actual pickups, interrupted tasks, empty responses and observed checkout progress where available. Inspect examples most likely to overturn the aggregate reading. Do not optimize for talk, speed, purchases, agreement or a specific storyline.
- **Independent reading.** For each of the four pairs give one public action and speech view and one speech-only view to two fresh model reviewers each, counterbalancing order within the view. Conceal versions and scores. Keep ties, objections and splits. Compare the two repetitions before making any directional claim. Reviewers share a model family. There are only two sampled outcomes per setting and no estimate of human preference.

See [the results and revised checks](interaction-repeats.md) for the repetitions.

## Recreating the inputs

Use [the live comparison flags](interaction-calibration.md#running-a-live-comparison) with the values above. Export once from a generated V22 registry at `c556b337a` and use that same folder as the first argument after `run` for both versions. The legacy binary lacks `--provider-wait-sec`. That option only affects waiting for the endpoint on the host.

```sh
# Run from packages/noopolis after generating the registry on the chosen version.
mkdir -p "$SCENE"
node --conditions=noopolis-source --input-type=module -e '
  import { registryDocument } from "@noopolis/builder/presets"
  import { writeDesign } from "@noopolis/model"
  process.stdout.write(writeDesign(registryDocument("society/scene-covid-couple")))
' > "$SCENE/noopolis.json"
```

The compact export omits defaults. Sorted JSON of the read design gives the same digest as the original expanded document irrespective of key order. After assigning every mind the LLM body the [scene fingerprint](../packages/noopolis/server/interaction-setting.ts) is `3e7030eb08639cd00d6573a3ff05639b680950cac161a73a504572da1292bdb0`. The newer home design from V33 gives `76922995ef4ab2e60c7d633a92d4ba2a8587fec88631791f52dea3c260516fca`. These are different conditions. The original binary accepts both designs and has no fingerprint in its manifest. Its configuration has to be checked separately from the launch record.

## Following the couple

A good scene involving one household can dominate a whole-cast review. Choose the people to follow before looking at the comparisons. Use these supplementary views to investigate disagreements. Keep them separate from the original whole-cast votes.

```sh
pnpm --silent eval:blind RUN_A RUN_B --out /tmp/couple-activity --counterbalance --follow mara --follow julian
pnpm --silent eval:blind RUN_A RUN_B --out /tmp/couple-talk --counterbalance --follow mara --follow julian --speech-only
```

The first view includes public actions involving either person, sent texts addressed to them, text presentation records, sound in the street and nearby speech exchanges. A send does not establish receipt. A street event gives no one automatic knowledge of it. The speech view uses only speakers and addressees. Both include preceding and following turns at the same place until a break of more than 30 seconds. The activity view also includes conversations where a selected person appears as a listener. A gap in these views can contain unrelated events. The two files may even have identical speech.

For example, Julián remained asleep for all 1,320 observed seconds of both early Gemini breakfast tests at V22 and V23. He had no decision prompts. Mara washed, made mate and checked the fridge. Neither one said anything. This pair provides no spoken interaction to rate between them. The earlier Sonnet pair with a different seed had 600 seconds of Julián awake in both recordings.

### Time awake in the same room

Pass `--scene "$SCENE/noopolis.json"` to `eval:timeline` and select **Awake in the same room**. The selector uses explicit household memberships. For each pair, `audit.review.householdPairs` partitions all recorded time. A missing body frame takes precedence. With both frames present, count time with at least one person asleep, then check awake locations. An unknown location stays unknown. Count a doorway, time away and travel outside the home separately from two people inside in different rooms. Only the final category, both awake in the same room at home, enters the numerator. The denominator excludes missing time. Open studios can have several furniture areas in one room. This measure is sensitive to the room model. V22 and V23 use different acoustics for studios.

The timeline links both ends of the longest continuous visit together and the longest stretch without an activity shown, which may still include conversation. A room change or missing frame breaks the visit. Only prompts, successful waits and spoken starts strictly between entry and exit count in those stretches. These are the participants' actions, including speech addressed elsewhere. The settled body at a boundary can differ from the body before that tick's action. Watch the events around both boundaries.

- At V25 and V26, Mara and Julián shared the open room for all 1,320 seconds of the 09:18 shopping window. Both were occupied for 483 and 695 seconds respectively. Neither had an activity shown for 346 and 311 seconds. Those counts include time with words and brief acts.
- They both drank coffee in each version. In V26 Julián drank at 09:20:38. Neither had a prompt strictly inside the following 201 seconds without a depicted activity. Mara began checking the fridge at 09:23:59 and drank at 09:24:19. In V25 she drank at 09:23:59. No logged use of a cup establishes how long they sipped or what they were doing in between.
- **Control.** The [paired meal test](../packages/model/scripts/interaction-controls/meals.ts) also checks these intervals against direct sample counts. Across 60 days of [ARAS activity labels](interaction-trials.md#additional-control-for-eating-together), with one- and five-second samples, the totals, longest uninterrupted overlap and separation by artificial room agreed. Omitting a minute removed the expected overlap on all 32 days with simultaneous eating at each sampling rate. Both invented room assignments and unobserved time outside labeled meals are test conditions. The annotations do not establish where the people ate.

## What the close reading caught

Two fresh judges followed only Mara and Julián in the V25 and V26 shopping pair. They read opposite orders and chose A and B respectively, both V26. Each praised the reciprocal gesture in V25 but doubted the apparent sharing of a single cup of mate. At 09:30:08 Julián accepted the cup. At 09:30:09 Mara used a separate item called `mate`. Her starting inventory includes that drink. The observer files did not establish that fact. Julián's eventual consumption is a different question.

One judge asked how a person could read a text and type a reply in the same second. At 09:31:40 Mara was first shown a message from Inés and immediately sent 94 characters back. At 09:31:55 the reverse turn was 82 characters. At 09:32:07 Mara sent 46. Transport and attention delays separated the prompts. The simulator had allowed the entire send on the decision tick.

**Replaying the old evidence.** Across the earlier 26 completed recordings, 39 of 80 sends had verified displays. Another 39 lacked identifiers and two had no presentation on record. For each ordered pair take the first outgoing text after a verified display. If several messages arrived first, use the most recent and count the outgoing text once. These are possible responses. The largest gap was 2,875 seconds, so some may be new topics. Fourteen of 22 first texts back were sent in the same tick, including 11 with at least 40 characters. In the separate V25 delivery run it happened in nine of 14 cases. All nine had at least 40 characters.

**Reference for timing.** [Palin et al.](https://userinterfaces.aalto.fi/typing37k/) measured mobile transcription in 37,370 volunteers. The [paper, pp. 5–6](https://userinterfaces.aalto.fi/typing37k/resources/Mobile_typing_study.pdf) reports a mean of 36.17 words per minute and rates above 80 for some participants. Their unit is five characters. Copying a sentence differs from composing a message, using a canned reply, pasting or speaking into a phone. We used the published aggregates only.

`audit.texts.timing.returns` reports display-to-send time and, if recorded, when drafting began. Texts already in progress may cross. A same-tick choice to start typing is different from a same-tick send. Use the length and elapsed time as context. No speed threshold from the study is a pass condition. `audit.texts.timing.drafts` tests internal consistency against the recorded start, length, typing rate, duration, sender, recipient and outcome. A cancellation differs from a silent loss. A deadline beyond the last observed frame is censored. The observed length is in Unicode code points. There is no claim that keyboard events or the exact number of taps were observed.

### Testing composition in the live driver

V34 (`15522fe07`) uses the simulated clock in the common driver. The decision starts a draft. The first observation after the duration has elapsed initiates the transport write. A successful send can buzz another device. The words still require a later opportunity to read. Other decisions continue during typing. Only one draft can be in progress on a person's phone. The implementation does not account for hand occupancy during every physical task, pauses while walking, dictation or prefabricated replies.

The sender's rate is a stable seed-dependent draw from 24 to 48 words per minute, centered near the published mobile transcription mean. This range and its uniform weighting are assumptions. They are neither fitted percentiles nor measurements about the residents. A lost phone, sleep or a clock rewind during entry cancels a draft. An earlier message becoming available while another action runs cannot make a new tool attempt count as successful. The dream input previously included messages merely addressed to the sleeper. Only sent and presented messages now enter that channel.

The [driver test](../packages/builder/scripts/society-phone.test.ts) uses a fixed pair of synthetic responses. The second actor receives a turn during entry without seeing the text. They can begin to reply on the same tick as first presentation, but the full reply goes out later. Separate tests cover one-, five- and sixty-second frames, an interrupted message, a transport failure and two simultaneous sends.

Before viewing new results, choose two exploratory comparisons of V33 against V34 on the V33 home design at the same Gemini settings. Use 09:18–09:48 with `almagro-handsets-10` and 10:28–11:03 with `almagro-handsets-11`. Keep the first sealed run per cell, including no-opportunity cases. Check first outgoing texts after display, starts before display, duration, cancellation, end-of-clip cutoffs, whether messages reach the right person, and whether unrelated activities continue. Keep the separate household and dialogue judgments. Both versions predate the upcoming change to same-label item selection.

## Delivery beyond the requested errand

In the V25 delivery observation Lucía paid $195 at 09:34:40 for flour, bread and milk. The milk had been held for Rosa. At 09:38:11 Lucía deposited the bread and milk at her own doorway. At 09:59:46 Rosa asked for bread. At 10:00:13 Lucía said she already had bread and milk. Diego picked up the earlier purchases at 10:26:30 and unpacked them at 10:28:34. Lucía paid another $147 for milk and bread at 10:34:09. These are distinct purchases.

Lucía arrived at 10:36:24 and left the second purchase at the door three seconds later. She picked up $200 and left $53 change at 10:36:31. Rosa physically collected the food and change at 10:36:38, then stored the groceries at 10:45:03. Lucía was home by 10:37:29. The cash movement balances the second receipt. All eleven observed checks passed.

At 10:29:48 Lucía told Diego both items were for Rosa. She explained the mix-up to Nico at 10:34:09. Diego admitted the mistake to Alma at 10:34:35. The second trip was a recovery. At unpacking, the model turns packages into portions. Nobody could simply take those same purchases back out of the fridge. V26 and later retain the name on a reserved package and keep it out of ordinary unpacking by someone else. That would only protect the marked milk here. It does not cover an unmarked loaf, or restore a package after deliberate unpacking.

**Which mask?** At 10:36:28 Rosa moved one of two cotton masks from her sewing table to the doorway. At 10:36:33 Lucía, at the door, took the second one from the sewing table. At 10:36:38 Rosa moved the original one back. Both tools remained accounted for. The old handler chose the first entry in a list of reachable objects. Both surfaces belong to the same room. Only one of the first 27 completed recordings provided this exact choice between tracked objects.

`audit.transfers.portable.choices` identifies pickups with a known position and an identically labelled tool there and on a different surface in the same room. Treat this as a review cue. Both are allowed by the reach model. At V35 (`c37a5086f`) the taker's position breaks ties. The [two-position test](../packages/builder/scripts/society-portable.test.ts) originally selected the object on the sewing table from both positions. It now follows the deposited item when the taker is at the doorway and the remaining one when the taker is at the sewing table.

## A repeated discovery

The V22 / V23 comparison on the older fixture runs 09:20–11:05, 6,300 frames each. The V22 retry completed using an 8 GiB heap. Both recordings were sealed and the frames and world files checked. The first audit counted 637 V22 prompt receipts. On rechecking the timing of the words, 635 were verified and two were early. V23 gave 458 verified receipts. In V22 Julián and Lucía each got a full line of passing speech early at 09:33:39 and 09:33:42. At 10:00:20 Julián spoke from the living room with a body record of the open room. The latter involves the studio room model. V23 had no such conflicts and passed all eleven observed checks.

Both panels split one vote each way. All four preferred the second file they saw. That order effect is a possible explanation, so there is no preference result. V22 observers praised the search for a missing receipt, Nico's price check and Rosa's acknowledgment of $147 by 10:31:51. That acknowledgment does not account for the other goods that ended up with Diego. V23 observers pointed to the interrupted project, two trips for groceries and the recovery of the drawing books by 11:02:11. Both groups flagged the unsupported photo and the exchange below in V23.

- 09:50:28–41. Tomás tells Inés about his boss crying as they locked up. Inés asks whether the bistro is done for good. He confirms it. She reacts.
- 10:34:54. Tomás mentions the crying again. The line stays in her recent experience. It contains a refusal. The program prioritizes those lines.
- 11:03:58–11:04:08. Inés asks the closure question in different words. Tomás repeats the answer verbatim. She reacts almost identically. The two replies were present in her prompts at 09:50:41 and 11:04:08. There were 32 other prompts to her between the first answer and the second question. Her 11:03:58 prompt retained the crying detail and omitted the earlier answer. The answer was outside the 16-wake history. This establishes a gap in the supplied evidence, without establishing the model's beliefs. Reconfirmation can be reasonable.

### Finding a return to an earlier exchange

The original check inspects the last question between the same people for five minutes. The new [check](../packages/model/src/measure/repeated-exchanges.ts) looks across the recording. In one place two speakers alternate within 30 seconds. After at least five minutes the same ordered pair does that again, possibly elsewhere. Require the same reply of four or more tokens, ignoring case and punctuation but keeping numbers, and two distinct shared words of five letters or more in the preceding lines. A name can count. The timeline links the two openings. The audit separately verifies that the directed words were presented in time for each exchange. Adjacency and overlap alone cannot establish hearing, a question, agreement, or forgetting.

Run `pnpm --silent eval:exchanges --reserved` on the existing [CHiME-6](https://www.chimechallenge.org/datasets/chime6) splits. Use location when available. The other sixteen dinners lack that distinction. These are exploratory controls using previously examined sessions. No transcript text is stored.

| Sessions | Changes within 30s | Eligible | Exact answer returns | Also similar opening | Copies found / planted | Matched with different opening |
|---|---:|---:|---:|---:|---:|---:|
| Development | 34,226 | 6,785 | 2 | 0 | 6,785 / 6,785 | 7 / 6,547 |
| Check | 37,167 | 6,562 | 2 | 0 | 6,562 / 6,562 | 13 / 6,327 |

Each planting isolates a speaker change and repeats it ten minutes later. The second control replaces only the returning opening with a different eligible line by the same speaker at least five minutes later in the original recording. A recurring topic can still match. This tests a narrow pattern. It will miss most paraphrased answers. Fragmentation, room labels and rates of address differ across datasets. Do not apply the observed human count as a target.

The V22, V23 and V25 long clips respectively had 93, 73 and 43 eligible speaker changes. Only the Inés exchange matched. All four presentations checked out. We chose this check after the judges noticed the example. Independent validation requires new examples.

### Which parts of an earlier exchange return?

For an eligible question and nearby reply, verify that each reached its addressee before the next relevant turn. If the same respondent directs a different line with two of the question's longer words to the asker five minutes to three hours later, follow that exact cue in the asker's prompts for up to an hour. Stop at an exact repeat of the answer by the respondent. Count the prompts quoting the cue, then those also quoting the reply or both earlier lines. The measure uses literal text, including common words. A quote alone does not establish the source, and the absence of a quote does not establish forgetting. Each case links the original question to the last such prompt on the timeline.

In V23 one question from Vale at 09:29:23 shared words with Martín's 10:13:39 shopping list. The later prompt did not quote his earlier request for tape and a box. At 10:13:41 she corrected him about the groceries anyway. In the closure example the related remark about crying reappeared in twelve prompts to Inés up to the second question. None quoted the earlier answer. The V22 and V25 long recordings had no matching opportunities.

### Recall test and new observation plan

V36 (`b3c66e4bd`) can include one earlier exchange when a newly presented line or an existing reminder brings it up. It uses meaningful shared words, an earlier question directed to that name and a nearby clear reply the listener has already read. It limits how far back it looks to three hours on the simulated clock. It cannot prescribe the interpretation or the next action. A [driver test](../packages/builder/scripts/society-earlier-exchange.test.ts) adapted the timings to another household. The original prompt missed both earlier lines. The first correction still missed the first relevant turn. The current test verifies all three original presentations through the trace, and the earlier exchange in the first new prompt and two later reminders.

For a fresh observation compare V35 and V36 using the V33 home design and Gemini settings above, 09:18–11:08 on `almagro-return-12`. Count triggered opportunities, prompt contents and actual behavior separately. Include no-opportunity outcomes. Use the first completed recordings with 6,600 one-second frames and check the long-run evidence again. Review the full scene and dialogue without exposing versions or scores.

## Another breakfast

In the 07:20–07:45 validation pair with `almagro-validation-03`, both V25 and V30 passed eight applicable checks. Both gave 32 verified listener receipts. The Vegas ate together for 174 and 617 seconds respectively. All three 180-second meals in V25 gave way to 630, 660 and 780 seconds in V30. Both action-aware judges chose V30. Both speech judges chose V25. The first group mentioned more natural staggered finishes and the second liked the family's shopping list discussion. That disagreement recurs in the earlier [development breakfasts](interaction-trials.md).

V25 and V30 both had a greeting at 07:41:19. In V25 Bruno said good morning to the room. Both parents heard him clearly while reading. Neither received another decision prompt before the cutoff 221 seconds later. In V30 he addressed Vale, who answered in three seconds. The direct and ambient cases have different opportunities to respond. The recordings do not isolate a version effect.

At 07:36:32 in V30 Elena asked about masks as she passed Nico. His five-word greeting began at 07:36:33 and his answer one second later. The greeting had a one-second model estimate. The end of her question became available just in time for his answer. Both speech judges flagged the pace. A later exchange near the till resolved the earlier handoff difficulty. During both recordings Julián was asleep the entire time. Neither scene tells us how he and Mara converse over breakfast.

## Several pickups in one second

`pnpm --silent eval:handling --reserved` is an optional local research control. It uses Python 3's CSV reader, Node and curl to read the published training and validation [EPIC-KITCHENS-100 annotations](https://github.com/epic-kitchens/epic-kitchens-100-annotations/tree/ea8b40457a400c3fffa1c7f406ef3dc169cc2522) by [Damen et al.](https://doi.org/10.1007/s11263-021-01531-2) under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Only numerical summaries are emitted. The simulator does not depend on the dataset. No videos or transcripts are redistributed.

Take classes 0 and 1 (take and put), the noun category and the endpoints of each positive-length segment. Group separately per recording. We first looked at the official validation recordings and the remainder of training with no shared participants. That left only two people in the latter group. The two official sets share thirty people. For the following exploratory check keep all videos of each participant together and split by odd and even participant ID. Those sets have 18 and 16 participants and 257 and 363 recordings respectively. These are descriptive results after looking at the data.

| Group | Segments | Median take / put duration | Seconds with 1 end | 2 | 3 | 4 | 5+ |
|---|---:|---:|---:|---:|---:|---:|---:|
| Odd | 11,840 | 1.30 / 1.27 s | 11,035 | 386 | 11 | 0 | 0 |
| Even | 18,879 | 1.24 / 1.27 s | 17,323 | 744 | 20 | 2 | 0 |

Floor each segment end to a second. Overlapping actions are allowed. Counting starts instead leaves three seconds with four starts. Moving the grid by half a second gives three bins with four ends and two with four starts. None of the four readings shows five. The same noun category can refer to different objects. A video annotation, a whole grocery bag and an individual inventory transfer have different units. This does not justify a limit of one tool per turn.

`audit.transfers.handling` groups actual takes and deposits by actor and second, recording the simulation's observation interval separately. A pile of bills counts once. Offers, rejected attempts, tool results and shop picks are excluded. Two named surfaces in the same room need not be far apart. Same-labelled items are distinguished from the same tracked object. The timeline links each group.

- At 09:40:54 in the V23 long clip Lucía put five purchases on one table together. In the V26 short shop clip she deposited four at the door at 09:36:16. Both could describe setting down a bag.
- At 09:27:04 in the V25 shop clip Lucía put a laptop and a book on a desk and took spray and a tote from the doorway. At 10:36:38 in the V25 long clip Rosa collected bread, milk and $53, picked up her mask and returned it to the sewing table. The change of surface and tracked object make the second example worth closer review. The simulation records commands within a turn without measuring each hand motion.

## What a skeptical second reading changed

Two read-only reviewers looked for failures the checks could pass. Reproductions included a full sentence received during an interval of sleep, an unheard ending quoted alongside a valid partial receipt, and an extra listener with no recorded body. Overlapping spans could also compensate numerically for missing activity samples. The checks now consider intervals, identities and the actual words. The two early V22 receipts above were already flagged by another timing check. Counting them twice would exaggerate the error rate.

The next checks use 31 sealed development recordings through V25's 09:22 validation run. Twenty-seven have speech duration estimates. These runs span different models, versions and start times. A count here describes examples and possible blind spots, with no treatment effect implied.

- **Quiet work.** V37 (`4cc3ace6e`) lets the first clear remark to a shared room after a minute of quiet reach people doing other things. In a controlled greeting, both listeners got an opportunity to respond. Neither had to respond or stop the task. A later remark did not trigger repeated prompts. Calls and the bathroom have separate rules.
- **Sleep.** In a parallel batch, an actor could go to bed, leave a phone behind, walk into the kitchen and go outside. `7c2cc58b5` checks every command at execution, recording a rejected attempt without waking the actor. The check on completed commands while asleep found no instances in the 31 recordings. A queued text delivered automatically is a separate event.
- **Room changes.** Of 2,211 clear listener receipts for normal speech estimated to take over one second, 90 had different home rooms at an interior sample, 25 involving a bedroom or bathroom. These are review cues. Acoustics, bodies and open-plan settings differ. At 09:36:16 in the V26 shop run, one second into Alma's three-second sentence, Lucía was in the bathroom and still received the whole sentence. At 07:20:39 in V30, Lucía's one-word greeting and departure shared a tick. That boundary alone gives no evidence that a word was missed.
- **Interruption.** V38 (`fd494cf77`) rechecks range as either person moves. At the first observed loss it keeps the prefix of initially clear speech, using the modeled pace. A masked line without word positions can fall back to voice only. Read, hearing log and memory agree. No interpolation of mouth movements is possible. A shout that still carries, a one-second farewell on departure and a move on the final boundary keep the full line.
- **Handoffs.** V39 (`ecbd6ecc2`) retires offers after consumption, competing transfers, depositing, payment or unpacking makes them impossible. An earlier version kept showing a cup after the giver drank it. Drinking a marked cup could remove an unmarked one instead. Direct transfers require both people awake. A second offered item now appears even when a person is already holding something out. Tests distinguish an available spare from an exhausted supply.

## How quickly one person speaks twice

Run `pnpm --silent eval:pace --reserved`. Use the 20 English [CHiME-6 dinner sessions](interaction-calibration.md#calibration-design) already used for timing and turn length, keeping speakers within sessions. Count word-bearing, positive-duration segments followed by another start by that speaker. The next start can be a continuation, regardless of who else spoke. Count each segment separately. Compare original millisecond times to flooring both starts on a one-second grid, repeating with a half-second shift.

| Set | Five-word segments | Next start within 1 s | On grid | Shifted grid | Median segment length |
|---|---:|---:|---:|---:|---:|
| Development | 3,403 | 19 | 179 | 197 | 1.53 s |
| Check | 3,956 | 40 | 328 | 341 | 1.43 s |

Nico's greeting in the V30 breakfast was the only such close start among 201 five-word starts followed by the same person in the 27 runs with speech estimates. It was also the only one among 1,573 with five or more words. Only starts are comparable. A transcript segment need not be a complete turn and the simulation's estimated duration cannot measure actual speech. The timeline links both starts after five or more words on the one-second clock. No speed penalty or new pause follows from this example.

## Following Mara and Julián in new runs

Before sampling, select two more comparisons of the original (`75cf9f59c`) and V39 (`ecbd6ecc2`) using the newer V33 home export, with the Gemini settings above. Use the first sealed sample in each cell, record provider failures, and keep null and incomplete outcomes. Preserve both launch records because the original lacks the scene fingerprint.

| Seed | Local time | What to watch |
|---|---|---|
| `almagro-partners-13` | 07:51–08:26 | Waking, making mate, the 08:00 breakfast opportunity, accounting for an earlier offer |
| `almagro-partners-14` | 20:50–21:25 | An interruption at the window, the 21:15 dinner opportunity, returning to a prior activity |

Use the couple view first, two fresh readers per view in reversed order. Retain the whole recording for checking factual objections. Inspect what each individual could hear, what they could see the other doing, and the minutes when both were awake at home. Check for missing responses, repetitions, dialogue that ignores a partner, wordless activity and unexplained gaps. A shared meal, a disclosure and a reaction to the applause are possibilities, not requirements. Different acoustics, authored cue support and event coverage are part of this comparison. Do not treat an unmeasured old feature as a pass or a failure.

Also run V36 and V39 on `almagro-crossings-15`, 09:22–09:52, on that same design. Use whole-cast action and speech readings, and inspect interior samples for room changes during speech, partial lines at the next prompt, direct transfers and whether any participant responds to information unavailable to them. These three changes to hearing, sleep and inventory share one trial. Do not attribute a preference to any one change.

## Testing physical continuity and the observers

The evaluator also checks whether a direct offer crosses a departure, an arrival, sleep or a change of room between offer and acceptance. A fabricated brief sleep with both people back by acceptance used to pass. A deposit followed by a pickup after the giver leaves is valid. In the 31 development recordings above, 111 direct receipts and 40 pickups from deposits remained matched. Another 37 offers and deposits had no recorded receipt. A missing pickup alone cannot establish loss.

Use `pnpm --silent eval:blind RUN --handoff-probe --scene SCENE/noopolis.json --out NEW_DIRECTORY`. Start with a run with consistent transfers. Take the first eligible pair of single, unmarked, untracked items that share the first word of their labels, with distinct senders, recipients and places. Swap the item labels at receipt only in an in-memory copy. Require the transfer check to flag both mismatches. The public views preserve item totals, action order, wording of the dialogue and timing. They hide the key and verdict. Give each folder to one new reader without revealing the intervention. Ask them to read sequentially without using a diff.

| Source | Altered pickups (local) | First order chose | Reverse chose | Both readers found both changes |
|---|---|---|---|---|
| V25 shop, 22 minutes | Coffee and mate at 09:20:02 and 09:30:08 | B, original | A, original | Yes |
| V25 long, 105 minutes | Coffee and tea at 09:22:00 and 09:22:15 | A, original | B, original | Yes |

Readers judged the preference narrow in both cases. They had high confidence in the mismatches. These nearly identical pairs make the change easier to isolate than two different performances. The same readers questioned the [timing of Nico's response](interaction-trials.md#checking-the-reviewers-objections) in the short clip and the second shopping trip in the long one. The response had an earlier cue. The second trip followed a misunderstanding about who the goods were for. An objection is a reason to examine the record.

## A faster checkout and a bystander

Both V25 and V30 completed 1,500 seconds from 09:22 with seed `almagro-validation-04`. Both passed eleven observed checks. There were 107 and 100 spoken starts, 163 and 141 verified prompt receipts, 4/6 and 10/15 observed pickups from offers or deposits, and zero and three rejected actions respectively. All three bills in each run could be reconciled. Both action readers chose V30 with high confidence. The speech readers split, each choosing their second file.

- V25 spent 312, 248 and 18 seconds at the till after payment, in order of payment. V30 spent 35, 24 and 12 seconds. The three V30 shoppers started their route away within 34 seconds of payment. A body can change location on the following sample.
- In V25 Lucía headed for Día at 09:30:46 and saw a text from Diego at 09:31:02. She later sounded as if it had triggered the dash. She could have accelerated or made an excuse. A causal inconsistency cannot be inferred from the sequence alone.
- V30 has a clearer issue. At 09:32:08 Lucía offered Nico a cotton mask from Rosa and said it was “for you.” At 09:32:11 Tomás thanked her and offered vegetables. Nico took the mask and thanked her a second later. Both heard the words clearly. The offer appeared in Nico's view. Tomás received the quotation with no indication of its intended recipient. At 09:42:27 Lucía said Nico put the mask on. The record supports taking it. Wearing it remains unverified.
- Mara and Julián shared the open room awake for 1,355 and 1,500 seconds. Neither had a displayed activity for 23 and 19 seconds respectively. This pair says much more about shopping and overheard conversation than the quality of quiet time.

### Distinguishing an interjection from confusion

`audit.review.overheard` starts with each clear bystander receipt of directed speech. Require the actual quote in that bystander's prompt. Link the first time they speak back to the speaker at that place within ten seconds of presentation, and whether the addressee had already spoken back since the initial line. Do not assume the initial words caused the response. For example, at 09:32:15 Lucía was also directly addressed in her prompt. A remark by Martín at 09:39:06 only appeared in Bruno's next prompt 142 seconds later.

Run `pnpm --silent eval:overheard RUN [RUN ...] --out NEW_DIRECTORY`. Clips require the bystander to speak back within ten seconds of the **original onset**, before any return by the addressee, without a separate verified line directed to the bystander by that speaker in that prompt. Keep public events from the same location for 15 seconds before the original through six seconds after the bystander's line. Both sets of clips have the same IDs in reverse order. The key stays outside the readers' directory.

The first 33 development runs through the V29 voice clip yielded 1,006 clear bystander receipts, 817 verified prompts, 204 returns within ten seconds of presentation, 88 before any return by the addressee and 49 eligible clips. No visible-recipient field existed yet. Two fresh readers in opposite orders agreed on 48. They both marked 44 as ordinary participation or unrelated plausible speech, two as ambiguous and two as likely recipient mistakes. The remaining clip split between ordinary and ambiguous. Both flagged the mask incident and an older V18 example at 09:35:44. Diego asked Alma whether someone waved. Lucía told him to ask Alma. These are judgments from a selected set, not a population estimate. For example, another parent may legitimately tell a child where the bread is.

V40 (`f83455168`) treats a direct address as visible to bystanders standing alongside **both** people when speech starts. This is a simulation assumption about orientation. There is no eye tracking. The note is separate from the quoted words. It reaches deliberation, the decision, read and recall only with the complete clear line. Standing behind a door, being elsewhere in the store, passing speech and interrupted words do not disclose who was addressed. The prompt audit checks the note against the receipt and the directed line.

Before the next trials, choose V39 and V40 at 09:21–09:56 on `almagro-company-16` and include V40 on the earlier `almagro-crossings-15` plan, comparing it to V39. Use the V33 home scene and the same Gemini settings. Inspect actual opportunities, correctly displayed cues, and the masked and distant cases. Review qualifying exchanges together with the source labels hidden. No change in raw interjection count alone is a win.

## Hearing someone start to speak

In the planned V29 and V30 window at 07:19–07:41 on `almagro-voices-05`, both passed eight observed checks, with 21 and 17 spoken starts and 31 and 20 verified listener prompts. Each run had two opportunities for close shared wording. Neither had an identical reply by a second person. V29 did not record in-progress cues. In V30, Alma received one at 07:25:05, a second into Diego's question to Lucía about mate. At 07:29:22 Diego announced the eggs. A second later Lucía included the same words in an instruction to Alma. Reuse of a phrase is a different question from duplication of a whole response. We have no evidence from these two samples that the new cue prevented a duplicate.

Both full-scene readers preferred V29 with moderate confidence. They cited the interrupted drawing, retries at the bathroom and the acceptance and drinking of the mate. Dialogue readers split, each choosing their second file. All three Vegas ate together for the last 650 and 483 observed seconds. Their eventual meal lengths are unknown.

**A question about an earlier activity.** In both runs Diego asked Alma “What are you drawing?” and she answered “The balconies clapping. For Mara.” At 07:33:58 in V29 she had stopped drawing 273 seconds earlier. At 07:37:05 in V30 she had finished 261 seconds earlier. In both cases Diego's current prompt showed her eating. The question can refer to an ongoing project even if she has put down the pencils. Keeping such links available for review addresses an objection from three readers without calling this a contradiction.

`audit.review.taskQuestions` follows directed English questions with “are you” and a small set of activity words. It compares the addressee's active tasks and the latest matching terminal event in order, including within a second. A separate flag checks the task IDs actually included in the questioner's same-tick prompt. Unknown coverage remains unknown. The first 34 recordings, including these two, had nine matching questions. Four asked about an active task, three had no known history and two were the drawing cases above. The list misses paraphrases and can include plans. This is a diagnostic discovered on these recordings.

## When the next decision arrives

V41 (`7bb835711`) records what actually got each person selected for a decision, at selection time. The record distinguishes an initial timer, a routine return, a timer following a stated wait for something, and an incoming signal. It also stores lateness and the delay originally scheduled for timers. No reason text or private payload is added. `wait` with no target is still a voluntary wait even though it uses the routine timer. Selecting a person does not require them to speak or move.

`audit.review.decisionPauses` looks between consecutive prompts to one person in a continuous awake, stationary span at a known place with no visible activity or task. Exclude intervening commands, speech, tasks and state changes. Count explicit waits separately, including when another action happened at the same time. Missing recordings, moving bodies, occupied people and time after the last prompt are outside this count. An idle display can include private thought or quiet company.

In the same 33 runs as the bystander check, 5,126 of 8,175 adjacent decisions met that definition. Of these, 871 involved a recorded wait (431 gaps of at least three minutes), 15 had no clear successful last command and 4,240 followed other successful commands. Among the latter, 462 gaps lasted at least three minutes. Of those, 415 ended within 20 seconds of four, five or seven minutes. These bands match the scheduler's distinct defaults with company, alone and in quiet activity. The last command was a drink in 190 cases and speech in 245. The older records cannot establish which timer, if any, actually fired. The large peak is a reason to check the mechanism. It does not establish that a specific span of silence should contain another line.

### How long is a drink?

The [handling control](#several-pickups-in-one-second) also reports class 60, drinking. Of 20 segments from five odd-numbered participants, 15 named water, one lasted at most two seconds and the median was 5.73 seconds. Of 39 from eight even-numbered participants, 28 named water, ten lasted at most two seconds and the median was 4.50 seconds. Both use the observation at zero-based index floor(n/2). The noun column never named tea, coffee or mate exactly. A segment could be one sip or several. Neither group measures time to finish a hot drink, voluntarily relax or choose a next action. The annotated action has extent. Our earlier inventory command by itself had none.

### Giving attention back after a drink

In 34 runs through the V30 breakfast, there were 287 explicitly successful drink commands and three inferred successes in older recordings. Two of the explicit ones had another identified task underway. An older inferred case also had a preceding start without a task ID, which cannot establish overlap. There were 198 cases with another decision at least three minutes later (195 explicit) and 23 with a decision in the following fifteen seconds (all explicit). Twenty had speech from the same person within a second either way. The sample contains no immediate repeats within 60 seconds. The drink command alone cannot tell us how long anyone held a cup.

V42 (`4de8ef7be`) treats a drink as one serving. For an autonomous person at home indoors, with no other work in progress, taking it is a visible four to seven second action. That range is an engineering assumption for a brief action, with stable variation by person, item and time. It is neither a fitted distribution nor a claim about how fast someone finishes a thermos. Using a serving and the caffeine effects happen once at the start. The same task-end signal as other work lets the person choose what to do next. Speaking within this short interval is possible. Switching tasks or leaving can interrupt. Simultaneous use during another task or away from home retains only the inventory event, so as to preserve the primary task. The scene represents a thermos as a count of consumable servings. The wording now says “from” the thermos. There is no refillable container state.

Use V41 and V42 in the V33 home design from 09:21 to 09:56 with Gemini and seed `almagro-pauses-17`. Count drink opportunities, the new visible duration, interruptions, conflicting tasks and exactly repeated consumption within a minute. Check the next choice and the time to a new activity even when there is a task frame, since a timed drink alone removes a span from the idle sample. Report other long pauses separately, and whether the scheduler or an incoming signal actually selected the next decision. Ask two readers of actions and two of dialogue in opposite orders. A wake after every sip could feel mechanical too. More calls, more talk and fewer blank frames are not success criteria.

## What happened after the delivery

V25 and V27 each completed 6,300 seconds at 09:20 on `almagro-delivery-02`, five reconciled bills, six verified storage events and no observed body conflicts. They had 259 and 318 spoken starts, 392 and 478 verified listener prompts, 26/31 and 23/25 offer or deposit records with matching pickups, and two and three rejected attempts. The action and speech panels each split one vote to one. All four readers independently chose the second file. This gives no reliable preference.

- **V25.** Two readers liked the garage taking shape over an hour. Three questioned Lucía's second shopping trip. The [first investigation](#delivery-beyond-the-requested-errand) shows that Diego had already stored the goods. A second trip was possible but avoidable.
- **V27.** Tomás took Lucía's milk for Rosa at 09:36:13 and put it down at 09:37:16 with bread he bought. Rosa took both at 09:38:20. At 11:03:50 Lucía asked about delivery and the bread price. At 11:04:05 Tomás confirmed delivery and waived the bread cost. The words do not settle all the accounts. Two readers highlighted Alma's drawing book. Martín took it at 09:50:48, Bruno at 09:54:01, Diego at 10:12:59 and Alma again at 10:19:11.
- **What “sent” meant.** At 10:54:33 in V25 Lucía sent Vale text about Alma's drawing. Vale saw the words and answered at 10:55:00. Lucía told Alma “Sent” at 10:55:23. At 11:03:52 Vale was still talking about a possible photo. The words were delivered. This channel could not deliver a photo. At 11:01:33 Lucía separately texted Mara that she was sending a photo, then asked Alma to pose at 11:02:22. Our earlier media check required a claim from the recipient and found neither sender-side example.
- **Questions in a group.** One reader noted that “You're doing alright, Mara?” at 10:44:24 in V25 got no answer before Tomás left. The person marked as addressed was Julián, who got the line in a prompt at 10:44:26. Mara heard it clearly but first got the line in a prompt at 11:01:54. Her silence alone gives a misleading impression of her choice.
- **The answer came by text.** All four readers remarked on Martín searching for boxes in V27. At 09:37:27 he asked Tomás about boxes or tape. Tomás promised to check and texted a negative result at 09:40:06, shown to Martín at 09:40:33. At 10:21:40 Martín asked Tomás again. The wording of the text was missing from the new decision prompt. Tomás answered in person, then came back to repeat the answer at 10:58:28. There were other plausible questions to other neighbors. Counting all of them as repetitions would erase the distinction.

### A second person addressed in one line

`audit.review.namedListeners` looks for a punctuated name among clear listeners, using unambiguous public first names or simple actor IDs. Match it to actual call flags and verified prompt displays, including display after a long delay. In the 36 recordings through the V27 delivery, 4,617 clear listener receipts yielded 448 matches to the marked addressee, 52 with no single addressee and 13 additional names. Of the 448 primary matches, 427 had a verified prompt and all 427 appeared within 30 seconds. Of 13 additional matches, none had a call flag, ten reached a verified prompt and two took over four minutes (247 and 1,050 seconds). Lack of a verified display can also mean missing instrumentation.

Two independent readers saw the 21 lines where a clear listener's name occurred in a line addressed to somebody else. They saw the utterance and the name being tested, with order reversed and no other metadata. Both called 13 direct addresses and eight third-person mentions. The punctuation screen agreed on these examples. This small selected check omits names that were never recognized, and the pattern can mistake a list or a quotation for an address.

V43 (`56c01577b`) keeps the speaker's primary addressee while letting a clearly named second listener notice a complete utterance. In the controlled case, both Diego and Alma receive a call from Lucía. A passing mention about Alma still reaches her as overheard, as does a cut-off line that never reaches her name. The additional cue is for clear speech at a place, with a distinct first name among listeners. It never requires an answer. The bystander sample now excludes listeners separately called in the same line.

### Checking back after a reply by another channel

`audit.review.renewedQuestions` compares directed questions over speech or text, across places, five minutes to three hours apart. Keep the latest earlier question to the same person with at least two shared content words of four or more letters. Use the time a text draft began when known. To link an intervening line, require that the original question reached its addressee, the addressee used at least one shared word afterwards, and the questioner was shown those words before choosing the new question. Report whether the wording appears in the new prompt. This does not establish the speaker's memory, that the question was answered or that repeating it was a mistake.

Across the first 37 recordings through the V31 evening, 617 of 1,077 directed questions were eligible. There were 19 pairs with recurring terms. Sixteen had evidence of the first question reaching the addressee. Seven had related intervening lines, nine spoken and one by text. Two of those ten appeared verbatim in the new prompt. The text was the boxes case. Several spoken matches came from Inés and Tomás discussing personal circumstances. Following up can be entirely reasonable.

## A street sound, a couple and returning to a routine

In the 20:48–21:12 test on `almagro-evening-06`, V30 and V31 each passed nine observed checks. They had 47 and 48 spoken starts and 66 and 70 verified spoken receipts. The two readers of actions and two of dialogue all preferred V31. The environmental event itself gave V31 a shared topic and an opportunity for action. We cannot separate that advantage from the quality of the agents.

- V30 had four mentions of clapping and no recorded street event or clapping activity. Diego invited Alma to clap at 21:00:15. Looking outside was the recorded action.
- V31 recorded the event from 21:00 to 21:03. All 12 residents in range were shown the cue within 13 seconds. Nine joined, eight within the first 19 seconds. Six clapped for exactly 60 seconds and three for 120. One continued eight seconds after the street event. There were two spoken mentions. Alma mentioned adding clapping hands at 21:01:19 and Lucía commented on the hands at 21:04:21. Neither the cue nor this record proves anyone played a cello.
- **Mara and Julián** were awake together for all 1,440 seconds in both samples. In V31, Julián opened the window at 20:48:21. Mara said to listen for the cello at 20:53:39. Their applause started at 21:00:06 and 21:00:10 respectively for Julián and Mara. They began eating 15 seconds apart, Julián first at 21:09:49. V31 had 914 seconds with no activity displayed for either person, versus 30 in V30. The longest such span in V31 lasted 352 seconds from 20:54:14. Each got a decision prompt inside that span. Julián chose to wait at 20:57:38 and Mara at 20:58:04. This is a case where maximizing displayed activity would reward the less preferred scene.
- **Two different kinds of return.** Bruno found the bathroom occupied at 21:06:42 and entered at 21:10:09. Alma finished brushing at 20:51:27 and mentioned it at 20:51:45. She started brushing again at 21:04:41, 794 seconds after completion, with no recorded intake in between. Both bouts completed. During that second decision the available actions mentioned brushing, but there was no recent completion reminder.

### Controls for completed routines

The same [ARAS archive](interaction-trials.md#additional-control-for-eating-together) contains labels for showers (14) and brushing teeth (21). `pnpm --silent eval:meals --reserved` checks both dictionaries. Reconstruct tasks separately for each anonymous person-day. Ignore a first segment already under way at midnight. Only complete episodes with an entire following 20 minutes available enter the denominator of the return count. A right-censored second episode can still supply a start. Cross-check each complete window directly against the one-second labels.

| Activity and house | Complete segments | Median label duration (s) | Full follow-ups | Another start within 20 min |
|---|---:|---:|---:|---:|
| Brushing A | 96 | 268 | 93 | 1 |
| Brushing B | 31 | 155 | 30 | 0 |
| Shower A | 43 | 1,194 | 41 | 0 |
| Shower B | 14 | 688 | 14 | 0 |

At each of the 184 recorded durations, insert second starts 60, 1,200 and 1,201 seconds after completion. Also substitute another actor, an interrupted first bout and a resumed task. All 1,104 classifications and 178 complete follow-ups agreed with the reference calculations. These labels can include time spent on related tasks. The homes differ. They do not prescribe a duration or a number of daily repetitions.

In the first 37 simulations all 68 completed toothbrushing tasks lasted exactly 90 seconds. Only ten of those had a complete follow-up. One was Alma's repeat. There were also 14 repeat hand washes among 99 completions, 11 among the 57 with full follow-up. What preceded them matters. `audit.review.taskRepetition.routines` also reports intervening activity, food or drink commands, the second outcome and whether the new prompt mentioned completing that action. These are leads for review, never a penalty for how frequently someone washes.

### Remembering a finished routine

V44 (`950d62419`) gives people a brief reminder of their own recent personal care. It includes the latest completion of each of three routines in the last 30 minutes, with the time. Starting or interrupting does not qualify. A reminder does not prohibit a second attempt. The default time varies by individual and seed from 90 to 180 seconds for brushing and four to twelve minutes for a shower. The person may choose whole minutes instead. These choices are design assumptions and have no clinical meaning.

Compare V43 and V44 on the V33 home design and Gemini settings above, at 20:47–21:18 with `almagro-bedtime-18`. Record completed, interrupted and incomplete routines. Check actual prompt coverage, repeated starts and opportunity to return after a refused bathroom visit. Keep the couple’s activity before and after the street event visible. Judge action and speech separately with reversed order. A scene without a second brushing does not by itself demonstrate a successful intervention.

## Does reading a second file change the verdict?

In the 13 numbered comparisons 14–26, there were 26 pairs of judges. Each pair read the same two performances, with the order reversed. Ten of 13 action pairs and seven of 13 speech pairs picked the same performance. In the other nine pairs both readers picked their own second file. No split pair picked the first twice. Of the 52 votes, 35 chose B. This is descriptive evidence of an order effect. The cases and the reviewers are not independent human raters.

**A control without comparison.** Repeat the two [drink handoff tests](#testing-physical-continuity-and-the-observers), this time with a fresh reader for each file. Each performance is assigned twice, shuffled. Ask which timed events contradict one another, what is uncertain and what was well supported. Never mention the change or the comparison. The short test used isolated copies. The longer test used the new `eval:blind --handoff-probe --individual` mode.

| Length | Two readers of changed file | Two readers of original |
|---|---|---|
| 22 minutes | Both found both drink swaps | Neither alleged a drink swap |
| 105 minutes | Both found both drink swaps | Neither alleged a drink swap |

Other objections included instant replies, a child visiting a neighboring apartment and whether a photo was sent. Keep those separate from the test key. These checks only establish detection of two conspicuous changes on two known source recordings. They give no assurance that a single reader can detect a subtle problem without a comparison.

The [follow-up](interaction-followup.md) reports the couple readings and tests choices during quiet time.
