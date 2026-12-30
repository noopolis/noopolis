# Repeating the breakfast and grocery scenes

Use the [comparison specified before sampling](interaction-validation.md#plan-before-collecting-repeats). Keep the original check results alongside any newer findings. Each pair uses the same 13-person scene, seed and clock. Repeating a seed holds the starting conditions fixed. Model calls can still produce different events. The four readers per pair see different orderings or views of the same sample and use the same model family.

See [what readers caught next](interaction-audit.md) for longer grocery runs, doorway observations and the laptop check.

## First breakfast, 07:17–07:42

| Evidence | Original | V33 |
|---|---:|---:|
| One-second body frames | 1,500 | 1,500 |
| Body contradictions / affected minutes | 1 / 1 | 0 / 0 |
| Spoken starts | 43 | 35 |
| Seconds at least two people ate together, summed over rooms | 184 | 749 |
| Seconds all three Vegas ate together | 79 | 598 |
| Checks with coverage at registration | 4 of 11 | 9 of 11 |
| Readers choosing the recording, activity / speech only | 0 / 0 | 2 / 2 |

At 07:30:14 the original recording put Lucía's laptop down at the doorway while she was in the kitchen. Recorded bodies and actions conflict. At 07:34:55 Alma said she was done after 180 seconds eating. At 07:41:20 she asked what was for breakfast and started again. The first version has no verified task endings. The evidence for the first meal comes from her speech and body. All four readers flagged the apparent reset. The earlier family plan to make pizza was a point in its favor.

In V33, at 07:35:56 Alma asked for her drawing book, Diego guessed Mum had taken it and at 07:36:11 Lucía explained she'd moved it away from the crumbs. The missing pencils still matter. The fixed scene predates the added supplies. A coherent exchange cannot make an absent prop available.

The original records 162 inferred decisions and 68 unverified task starts. V33 has 174 explicit decisions, 33 of 33 directed lines presented and no unresolved prompts. The frozen evaluator counted 149 acts and 25 waits. The revised classifier counted 148 acts and 26 waits. Both readings refer to the same recording. A displayed message does not establish comprehension.

## Investigating the starts of meals

V33's three Vegas began at 07:23:26, 07:23:27 and 07:23:29. Before making a rule about synchronization we checked [two ARAS households](interaction-trials.md#additional-control-for-eating-together) using `pnpm --silent eval:meals --reserved`. Both have already been used to check the instruments. Neither constitutes a new independent test population. The labels have no room information. In the control only, put both people in one room for the intersection and separate them for the negative control.

| Overlapping pairs with known starts, 1 s sampling | Pairs | Same second | Within 3 s | Within 15 s | Over 60 s |
|---|---:|---:|---:|---:|---:|
| ARAS development household | 13 | 0 | 0 | 12 | 1 |
| ARAS check household | 24 | 0 | 7 | 20 | 1 |
| First 49 simulations through the first breakfast pair | 95 | 0 | 21 | 53 | 24 |

Count pairs, so a trio has three comparisons. These thresholds overlap. At five-second sampling, six apparent ties emerge in the second household. A short separation alone is weak evidence for a fault. In 59 of the simulated overlapping pairs, neither person started a spoken line strictly inside that overlap. In 22 of these cases at least one of them got a prompt. Lack of a decision opportunity and choosing quiet are different observations.

The [routine check](../packages/model/src/measure/task-repetition.ts) follows completed eating until the next fresh start or 20 minutes, retaining shorter recordings. Linked resumptions do not count as new starts. The corresponding control joins uninterrupted breakfast, lunch and dinner labels for one person. Four of 86 labeled segments in the first household and one of 65 in the second had another segment within 20 minutes. These can include breaks in one meal. The control also ran 516 and 390 checks on the reconstructed events. The recordings cannot establish portion size, intention or an appropriate interval for a snack.

Of 131 verified simulated completions, 42 had 20 minutes available. Five of those 42 had another start. Across the five, the second serving finished four times and was still unresolved once. None of the five prompts initiating the second serving showed an explicit reminder of the first. The recordings cover many simulator versions and scenarios. A higher frequency alone does not establish that any particular choice was mistaken.

## Remembering a finished meal

In [the V33 long run](interaction-trials.md), Bruno ate from 09:22:14 to 09:32:44 and announced he was done. At 09:40:43 Vale asked if he had eaten. The prompt a second later included her question. He answered “Not yet” and started again at 09:41:23. Only the first of 14 prompts from completion through the repeated start contained the explicit completion cue. Earlier turns may still be available to the model.

- **Exposure.** Across the same 49 recordings, all 131 completions had an immediate notice. None of 1,440 subsequent prompts through the new start or observation limit carried an explicit reminder. We check the actor's latest decision text for the completion notice or the timestamped line in recent actions. This is a text measure. It does not inspect private reasoning or attribute a cause to the reply.
- **V58** (`296ea27f6`) retains the diner's last completed serving for up to 60 clock minutes, including across room changes. A pause and another person's meal provide no such cue. The hour is the existing short memory window for physical activity. No rule forces a reply or blocks eating.
- **Replay.** In an isolated household, apply each recorded completion time to one diner. Keep each following prompt time and the original presence of a completion notice. The [memory function](../packages/builder/scripts/society-continuity.ts) supplied the missing reminder at all 1,440 later opportunities, including the five second starts. No cue reached the comparison resident. A [separate test](../packages/builder/scripts/society-routine.test.ts) exercises a late question, deliberation and both prompt formats. The replay fixes timing and does not generate new decisions.

**Follow-up specified before sampling.** Compare V57 and V58 with the [pantry follow-up](interaction-followup.md#packages-and-contents) conditions, 09:20–11:05, seed `almagro-recording-07`. Keep the first sealed recording per version. Inspect explicit feedback, actual questions, replies, interrupted portions and fresh starts. Check other failures even if no one asks about a meal. Obtain two activity and two speech readings, with orders reversed. Treat this as returning to a known scene. No question means no direct replication of the denial.

## First grocery, 09:21–09:46

| Evidence | Original | V33 |
|---|---:|---:|
| One-second body frames | 1,500 | 1,500 |
| Body contradictions / affected minutes | 1 / 1 | 0 / 0 |
| Spoken starts / up to three words | 117 / 0 | 113 / 34 |
| Recorded refusals of attempted actions | 7 | 1 |
| Transfers with identified receipt / offers | 1 / 3 | 9 / 15 |
| Checks with coverage at registration | 5 of 11 | 11 of 11 |
| Readers choosing the recording, activity / speech only | 0 / 0 | 2 / 2 |

The original has good moments. Vale finds the flour around 09:34 and follows up about school by phone at 09:40:20. At 09:41:58 Inés catches the word “supposedly”. But Lucía sets out for Inés and Tomás's home at 09:37:42, switches to her own at 09:38:10 and again at 09:39:32, then arrives at Inés's at 09:40:40. She sets out again at 09:40:45, arriving home at 09:41:47. The old decision outcomes and task boundaries are incomplete.

The revision has Alma quoting “She said in a minute” with some uncertainty at 09:24:40. Bruno's request for scissors at 09:30:50 pays off with tabs for the garage at 09:41:22–09:43:43. Of 361 explicit decisions, none lacked outcomes. All 147 verifiable listener prompts matched. All three shoppers who paid set out 24, 18 and 27 seconds later.

Rosa asks for eggs at 09:24:33. Lucía leaves eggs, bread and milk at her door at 09:41:39. Rosa's question at 09:41:41 preceded delivery of the whole line. Lucía states the correct 257 pesos at 09:41:44 (110 + 85 + 62). Rosa sees the amount at 09:41:48 and immediately offers that sum. Lucía collects at 09:41:50. The recording does not time cash preparation. Rosa has four prompts with groceries available and explicitly waits at 09:41:52. No pickup by Rosa is recorded before cutoff.

**Disagreement with the frozen evaluator.** V33 passed all 11 registered checks. The [package check](interaction-followup.md#packages-and-contents) catches a different transaction at 09:37:37. Tomás puts away one half-dozen and gets one egg. One of two unpackings failed, with four of nine expected units credited overall. Keep the old pass and the new failure visible.

Readers also noticed two “Here” / “Thanks” exchanges within five seconds. At 09:24:30–32 Tomás passed tea to Inés, at 09:24:34–35 Mara passed mate to Julián. Both exchanges accompany actual transfers. Across the first 52 recordings through the second V33 breakfast, take consecutive same-room lines by different speakers up to 15 seconds apart. For 3,152 comparisons with another such pair starting within 30 seconds in a different building, with four different people, three matched both lines after normalization. Two were morning greetings and one was this case. Do not treat a stock phrase as a contradiction.

## When did the listener have the words?

All four readers flagged Tomás's reply at 09:37:49 in the original. Lucía had started a 23-word line one second earlier. The question came last. The [access check](../packages/model/src/measure/word-access.ts) now inspects the first prompt containing the words even without an explicit reply link. It accepts verified line IDs or a unique exact older quotation, including partial hearing. It excludes ambiguous repeats and invalid masks. Count to the earliest possible position of the last delivered word. Allow an extra tick in the elapsed time, including for ties. This bounds the required pace from below. It does not establish comprehension.

| Sample | Available / eligible | Over 240 words/min | Over 300 | Over 360 |
|---|---:|---:|---:|---:|
| CHiME-6 development, 10 sessions | 41,245 / 41,245 | 931 | 103 | 5 |
| CHiME-6 check, 10 sessions | 46,367 / 46,367 | 1,141 | 155 | 16 |
| First original grocery, unique quotes | 154 / 174 | 30 | 21 | 9 |
| First V33 grocery, IDs | 147 / 157 | 0 | 0 | 0 |

Run `pnpm --silent eval:access --reserved` on the [existing speech controls](interaction-calibration.md). These are reused sessions. For positive-duration segments assume the whole line is available at its annotated end, sampled at one second. Moving the grid by half a second gives 911 / 122 / 11 and 1,140 / 141 / 16 flags respectively. Of 22,626 initially unflagged check segments with over one second of delay, compressing access to one second raises 6,566 flags above 300. Adding two seconds raises none. Use 300 for review only.

In the original, Tomás gets a partial quotation including word 23 after one second. Even allowing two seconds this requires 690 words/min. The original ID-only test had zero opportunities. In the 52 recordings, 694 of 767 older listener cases had usable quotations. Of these, 51 exceeded 300 across five of six runs, covering 48 distinct lines. Among 6,805 of 7,267 usable ID cases all 18 flags were in the V13 errand. Timed delivery affects this measure by construction. A low count does not prove the dialogue makes sense.

## Second breakfast, 07:17–07:42

**All four readers preferred the original.** This reverses the first comparison. No violation of body location was found in either 1,500-frame recording.

| Evidence | Original | V33 |
|---|---:|---:|
| Spoken starts / up to three words | 46 / 8 | 19 / 11 |
| Lines including “morning” / only “morning” | 10 / 4 | 8 / 5 |
| Shared eating, summed room-seconds | 180 | 672 |
| All three Vegas eating together, seconds | 174 | 401 |
| Receipts / offers | 0 / 0 | 2 / 2 |
| Checks with coverage at registration | 4 of 11 | 8 of 11 |
| Readers choosing the recording, activity / speech only | 2 / 2 | 0 / 0 |

Alma sustains a wish across the original. She corrects crayons to pencils at 07:33:47. Diego follows at 07:37:49. At 07:39:51 she wants to draw for Mara. At 07:40:27 she says “No ruler. Just sit next to me.” The tin at 07:39:24 has no recorded pickup. Alma says nobody answered at 07:26:21 even though Diego's “Not yet. Yeah, last scoop” at 07:18:38 reached her prompt a second later. That line responded to two questions, so the addressee can be misunderstood. A further sign of awkward timing is Vale's “Already said morning” 52 seconds after Martín's greeting at 07:39:10.

V33 handles routines better. Diego takes coffee at 07:23:00 and drinks it after cooking at 07:23:54. Bruno asks about his father at 07:41:16 and finds him at 07:41:38. But eight of only 19 lines involve greetings. Lucía defers the pencils at 07:21:24 until after breakfast. Alma's 750-second serving starts at 07:30:48. At 07:34:38 and 07:38:33 she chooses to wait while eating. Her scheduled finish is 07:43:18, 78 seconds beyond the end. Calling this a forgotten promise or forcing an interruption would be unwarranted.

The original has 167 inferred decisions and six refused actions. The first three eating spans all last 180 seconds, without verified endings. V33 has 123 acts, 28 waits, four refusals and 30 of 30 checked listener prompts. Seventeen lines had a named addressee and six were questions. More physical detail does not settle the readers' preference.

## Visitor left at the door

At 09:41:50 of the first revised grocery recording, Lucía collects the money, thanks Rosa and offers to help later by text. Her next decision is to leave at 09:45:54. A [visitor check](../packages/model/src/measure/visitor-pauses.ts) uses a resident list including people who live alone. A door conversation in your own home does not qualify.

Using the six households shared by the first 53 recordings, 175 spoken starts at someone else's front door include 38 same-tick moves. Of the 137 observable pauses, 120 were at most 20 seconds, nine lasted 230–256 seconds. During those nine, nobody else spoke at the home and no visitor chose to wait. At the next prompt all nine visitors initiated departure. Only one case records the scheduler source, a routine interval of 237 seconds in V41. Keep it unknown in the other eight.

V59 (`0fcf12cbb`) gives an idle visitor one decision 12–20 seconds after the expected end of speech. This is a trial setting. A stimulus can arrive sooner. Movement, an ongoing task or a chosen wait take priority. It does not choose an action or repeat the timer on its own. Replaying the nine actual line IDs, durations and times in the isolated [clock](../packages/builder/scripts/society-decision-clock.ts) schedules a decision 14–23 seconds after onset, 174 seconds combined against 2,165 recorded. All nine controls with an explicit wait kept the original times. This replay tests availability only.

**Follow-up specified before sampling.** With the same household fixture, 13 people, one-second beats and model as the other household comparisons, take the first sealed V58 and V59 recording from 09:20 to 09:59, seed `almagro-visitors-35`. Check every doorway conversation including immediate movement, explicit waits, truncation, other voices, decisions after a visitor timer, departures before exchanges finish and extra lines. Use two blind activity readers and two speech readers, reversing order. A scene with no relevant visit leaves the new behavior untested.

## When to look for a return

The [meal follow-up check](../packages/model/src/measure/after-meals.ts) searches narrow spoken cues including “after breakfast” and “finish eating first”. For the speaker and any explicit addressee, link the first subsequent recorded eating completion, allowing for interrupted attempts. A named listener can miss the words. The report shows delivery evidence, later decisions, speech and fresh work separately. It does not classify lines as commitments or presume that a person's next activity fulfills one.

Through the second original grocery recording, 19 of 54 recordings contained 23 cues. Seventeen had an explicit addressee, 16 with verified prompt wording. Among 40 participant references, 19 linked to a completion, three hit cutoff, six lacked reliable task boundaries and 12 had no observed meal. Two pairs of references linked to the same person finishing the same meal. For the 17 distinct completions across ten recordings, all had another prompt, 11 had later speech (nine on the completion tick) and 12 had another recorded task.

In V22, Alma asks about the pencils at 07:31:53 just as she finishes. In the two long recordings, Martín's “Finish eating first” at 09:25:41 and 09:26:06 is followed by Bruno returning to the lift at 09:32:28 and 09:32:44. The second V33 breakfast ends during both relevant meals. It cannot tell us whether either person returned to the pencils.

## Which rooms can be verified?

At 09:37:21 in the second original grocery run, Lucía sets down the milk and bread at Rosa's door. The frames locate Lucía in Rosa's flat but give no room. At 09:38:45, she deposits three items at her own doorway, says something and moves to the bathroom in the same tick. The settled frame shows her in the bathroom. The previous frame shows the kitchen. Neither frame establishes where her hand was when she put down the bags.

With `--scene`, [compare the recorded rooms](../packages/model/src/measure/household-locations.ts) for speech, placement or pickup and direct handoffs at known homes. For handoffs compare both actors. Keep previous frames separate, with mismatches as context for review only. No interpolation across missing frames. Frames with an unidentified area in a studio do not settle a claim about a particular part of that room.

| First 54 recordings by evidence type | Events | Current frame comparable (different) | Prior frame only (different) | Unknown |
|---|---:|---:|---:|---:|
| 8 with inferred decisions, speech | 568 | 500 (4) | 57 (5) | 11 |
| Inferred, placement or pickup | 13 | 8 (4) | 3 (3) | 2 |
| Inferred, direct handoff | 2 | 2 (2) | 0 | 0 |
| 46 with explicit decisions, speech | 3,846 | 3,462 (0) | 380 (0) | 4 |
| Explicit, placement or pickup | 355 | 240 (0) | 114 (0) | 1 |
| Explicit, direct handoff | 359 | 352 (0) | 5 (0) | 2 |

These are event counts across different versions and settings. A handoff can produce an offer and an acceptance. Some disagreements also occur in the body checks. Do not add them or interpret the difference as a treatment effect.

## Testing the combined changes

**Plan before either reference household is sampled.** Keep the [V52 comparisons](interaction-followup.md#new-observations-to-collect) intact. Also run V59 (`0fcf12cbb`) on the two seeds `almagro-household-32` and `almagro-basket-33`, in the same exported V33 homes as the original and V52. Use the same comparison settings and retain the first sealed sample on each side. Read these with evaluator `4ed277dfc`. Preserve the readings if a later check changes a conclusion. Use the same original recording in both comparisons, with separate fresh readers. These are two sampled scenes, with one original per scene. They do not provide four independent tests.

Check complete minutes, body contradictions and coverage, prior frames, speech delivery, receipts, checkout, exact pantry contents, failed actions and missed decisions. Inspect the couple's shared or separate activities and attention, whether a last line has consequences beyond the exchange, and whether anybody gets stranded, rushed or left without a chance to respond. Give two readers the action and dialogue record and two the dialogue alone in each comparison, reversing order within view. Retain splits, ties and objections in either direction. Use the observed counts alongside the readings. A missing shopper, task or conversation does not count as success.

## Second grocery, 09:21–09:46

**Both views favored V33 again.** All four readers admired Diego carrying a greeting home. They also identified two searches that appear to go nowhere. The original's strongest exchange was Martín and Bruno solving a design problem together.

| Evidence | Original | V33 |
|---|---:|---:|
| One-second body frames | 1,500 | 1,500 |
| Body contradictions / affected minutes | 0 / 0 | 0 / 0 |
| Spoken starts / up to three words | 117 / 6 | 133 / 46 |
| First listener prompts above 300 words/min / readable | 19 / 145 | 0 / 174 |
| Recorded refusals | 3 | 1 |
| Transfers with identified receipt / offers | 0 / 5 | 11 / 18 |
| Checks with coverage at registration | 5 of 11 | 11 of 11 |
| Readers choosing the recording, activity / speech only | 0 / 0 | 2 / 2 |

**Original.** At 09:37:15–36 the father and son negotiate the width of a car, the risk that a wall will fold and who gets to cut it. Earlier, Tomás answers a question about Inés two seconds into Rosa's 26-word line at 09:26:52. At 09:33:48 Nico answers about trucks a second into Tomás's 25-word turn. Both listeners already had the final word in a prompt. The minimum rates are 520 and 750 words/min. The run has 244 inferred decisions and 63 unverified tasks. Of 79 spoken starts at homes, 61 had comparable settled rooms, nine had prior frames only and nine lacked room evidence. None of the five deposits at homes had a comparable settled room.

**The wrong carrier.** Rosa asks Tomás for eggs, milk and bread at 09:26:50. He relays the list to Lucía at 09:28:06. At 09:34:46 she says it was just milk and bread, although she did get eggs. Lucía deposits the bread and milk at 09:37:21, then eggs at her own home at 09:38:45. At 09:39:48 Tomás says he dropped the bread at Rosa's. The speaker and recorded carrier differ. The absence of a pickup cannot tell us what happened after cutoff.

The [account check](../packages/model/src/measure/errand-evidence.ts) now links narrow first-person reports of leaving groceries by a door to every earlier doorway deposit of each named staple. Report carrier, site and any later pickup independently. Ignore future offers, questions and direct handoffs. Keep multiple carriers and missing evidence visible. In the first 55 recordings it selected five lines with nine staples, six with just the speaker as carrier, two with several possible carriers and one with just another carrier, Tomás's claim. This is a small development sample. Unobserved history, ambiguous pronouns and other deliveries prevent a hard rule.

**V33.** Diego incorrectly tells Alma her mother has left. She finds Lucía and gets a correction at 09:22:19–47. Rosa leaves $400 at 09:24:33. Lucía picks it up three seconds later and hands off milk, eggs, bread and $143 change to Diego at 09:39:32–38. He places all four at Rosa's at 09:40:42. No pickup by Rosa is recorded. She asks him to say hello at 09:40:52. At 09:43:26 Alma asks about a fragment of conversation. He passes on the greeting two seconds later. All three payments reconcile ($500, $519, $309). The three subsequent departures begin after 44, four and four seconds. Both unpackings reconcile, with no carton unpacked. None of the 373 decisions lacked an outcome.

## What repeated

Across the eight recordings, 12,000 body frames and all eight world logs passed integrity verification. The original had two identified contradictions affecting two minutes out of 100, both in the first repetition. V33 had zero in 100. The [room evidence](#which-rooms-can-be-verified) explains why zero cannot establish perfect coverage. Of 1,059 explicit V33 decisions none were unresolved. The 839 original decisions were inferred. The registered checks passed in all four revisions. The later pantry check changes one to a failure. Early access above 300 words/min appeared in 41 of 427 readable original listener prompts and zero of 401 in V33. The older unique-quote measure and newer verified IDs differ.

- **Groceries** received eight of eight preferences for V33 across two pairs. Its advantage survives order reversal and the removal of activity, within these samples.
- **Breakfast** split by recording. All four readers in each pair agreed, yet they chose opposite versions. Stronger physical routines did not consistently produce a more convincing exchange.
- **Uncertainty** remains substantial. There are two samples per setting. Readers of different views of one scene are not new replications. No preference here estimates how a human population would vote.

## Do the things people search for exist?

At 09:24:50 in the second revised grocery scene, Alma asks for pencils. At 09:24:53 Diego tries to pick them up and fails. At 09:28:23 he rules out the fridge. The family is still looking at 09:45:03. The recording uses the older export with no set of colored pencils to pick up. The newer home export already places one set on the fridge and a second in another home.

Martín asks Bruno to bring cardboard at 09:31:31. Bruno cannot find it at 09:32:43. They ask Vale by text, discuss using cereal boxes at 09:35:55 and post a request for supplies at 09:37:46. At 09:40:43 Vale again mentions finding the tape. Asking someone else and proposing alternatives are changes in strategy. Repetition alone would miss them.

**Why it matters.** Neither of the two earlier designs includes a portable box or roll of tape. The simulator enabled cutting if a person held scissors and the room description contained “cardboard”. A sign about garage sketches satisfied this condition. The actor could cut material nobody could pick up. The [earlier evidence](interaction-validation.md#what-happened-after-the-delivery) about exchanges between households remains useful, but a successful text or cutting action cannot establish that there was a physical box.

- **Earlier record.** Nine of the first 55 recordings have 31 cutting starts (23 by Bruno, eight by Martín), 30 with recorded completions. Twenty-five starts identified scissors, six lacked an opening inventory and none identified the material. [The revised evaluator](../packages/model/src/measure/portable-evidence.ts) records the identity gap. A declared supply has to be the right item, within reach and available throughout use. Removing it and immediately returning it cannot validate uninterrupted work.
- **V60** (`50ca7fd07`) adds a large cardboard box and a roll of tape at the table. These are the only changes to the exported scene compared with the V33 homes. A person can see, take, offer, receive or set down each item. Cutting requires scissors in hand and a real piece of cardboard held or on a reachable work surface. Only one person may cut the same piece at a time. An interruption preserves remaining work only with the same material and scissors. An older saved design needs a real supply via `household-items` to enable this action. The box represents reusable project material. The simulation does not model its dimensions, consume tape or verify that the garage works.
- **Isolated replay.** For each of the 31 starts create a fresh copy of the kitchen, restore the actor, clock and room, supply the recorded scissors or a generic pair if missing and attempt the recorded action. All 31 started and completed with consistent material and tool records in the new kitchen. None started with just the old contents. None started in the new kitchen without scissors. [Tests](../packages/builder/scripts/society-cardboard.test.ts) cover interference, substitutions and resumption. These controls leave out the rest of the household.

**Combined trial planned before sampling.** Run V60 with the new export for `almagro-basket-33`, 09:20–09:58. Compare the first sealed run with the same-seed V59 household recording. The scene changes intentionally, so this cannot attribute differences to code alone. The new scene fingerprint with all minds on is `659ecb93bd6e9a4f944ea57a8b82eb7a239e9b5c5ea56da336daefe5ebf15b3a`. The background for reviewers is unchanged. Verify the export difference and the remaining settings separately. Use four blind, order-reversed readings. Inspect searches, new information, actual transfers, ongoing work and abandoned tasks, including the option of never starting this project. Count a missing opportunity separately from a successful test.

## Repeating the reading for Mara and Julián

These additional reviews were chosen **after** the whole-cast readings. Both partners stayed asleep for all 1,500 seconds of the four breakfast samples. Inspect the two grocery windows instead. Use two fresh readers per view and reverse the order of the pair for the second reader in each view.

| Shared home observations in seconds | Original 1 | V33 1 | Original 2 | V33 2 |
|---|---:|---:|---:|---:|
| Awake in the same room | 955 | 1,353 | 1,357 | 1,445 |
| Both have activity shown | 0 | 694 | 0 | 196 |
| One has activity shown | 89 | 552 | 360 | 768 |
| Neither has activity shown | 866 | 107 | 997 | 481 |
| Readers choosing it, activity / speech | 0 / 2 | 2 / 0 | 0 / 0 | 2 / 2 |

The original traces have less detailed task records. A recorded activity does not measure attentiveness or closeness, and two people in the open room can be at different ends of it.

- **First repeat.** Both speech readers liked Mara telling Julián he was closer to the kettle and his offer to shop around her classes. The two activity readers preferred the V33 handoffs at 09:24:34–35 and 09:45:07–10, with a shared quiet meal between them. Both questioned his “another mate” at 09:43:12. The recording shows two drinks for him and no prior drink for her. It starts at 09:21, so an earlier drink is possible.
- **Second repeat.** All four readers preferred V33. They singled out the pour, short “Here”, pickup and drink at 09:23:09–10 and Mara's later concern that he hadn't had one. In the original Mara says “Pass one over” at 09:32:25. Julián is the only clear listener. His next prompt comes 285 seconds later. He checks his balance and waits. His “Here” comes 745 seconds after the request. The recording ends 70 seconds later without a verified receipt. A gap in historical records cannot prove he failed to give her the cup.
- **Checking the observers.** Both activity readers noted simultaneous use of the fridge in V33. Mara gets a snack at 09:31:01–46. Julián checks the fridge at 09:31:15–35. Neither action requires exclusive access. A second concern came from a handoff showing “kitchen” and the next observed position showing “open room”. The [observer](../packages/model/src/measure/behavior-screenplay.ts) now displays both the shared room and the recorded area when available. A change of area generates a body row even when the activity is unchanged.

### More ways the judges could be wrong

**Fix the dialogue before changing the evidence.** The two original review modes can show different utterances. The action view can also reveal bystanders, message content and hearing labels. A preference reversal alone cannot say which of these mattered. Use the first repeated grocery pair and the [evening pair](interaction-followup.md) where the views split. Both were chosen because of their earlier votes. In order, prepare speech by or to the partners with local context, the identical lines with physical activity, then add local exchanges the partners could have heard, then listener labels. Leave messages out of all four. Count the added lines. Skip comparisons that would repeat identical files. Keep two fresh readers per pair per distinct view, in opposite orders. Ask for concrete evidence of familiarity or a change of plan. Disagreement stays visible.

**Using the same speech estimator.** Take the A–B–A sequences with a middle turn of one to three words or four or more. Work one recording at a time. Keep the original start-defined set fixed, preserve earlier voices, and test how eligibility for the non-overlap subset changes with floored seconds and modeled ends. On both human and simulated speech, use one-second minimum intervals with word counts divided by 2.65, 3.30 or 3.94 words per second, rounded to the nearest second. These are sensitivity settings within the simulation's range, not estimates of any individual speaker. Report losses and gains separately for both lengths. Keep pooled locations separate and do not filter either side by prompt links for this comparison.

**Earlier history.** Before seeing choices, freeze a speaker's actual reply and the immediately preceding cue. Pair the earlier history with a different recording of the same two people on the same topic in the same location. Match length without reading the reply. Use only earlier lines spoken by the respondent or verified in that person's prompts. Hide all later turns. Include indistinguishable controls. Ask for a specific earlier fact and allow ties or insufficient evidence. Count recordings without a comparable alternative separately.

### What changed when the words stayed the same

For each recording both orders contained identical words, clocks and speaker labels in every view. No extra local utterances qualified. The activity and local exchange files were byte-identical, so we skipped the latter. Removing the hearing rows also reproduced the activity files. The [view generator](../packages/noopolis/server/blind-review.ts) omits messages here. Each cell reports the number of two fresh readers preferring the newer version.

| Selected pair | Spoken starts, old / new | Added physical events, old / new | Speech | With actions | With actions and hearing |
|---|---:|---:|---:|---:|---:|
| Evening with V39 | 26 / 35 | 78 / 91 | 1 | 2 | 2 |
| First grocery with V33 | 22 / 6 | 52 / 79 | 0 | 1 | 2 |

- **Evening.** Both speech readers picked the second file. Adding physical evidence made the two portions of food at 21:13 and the meal starts six seconds apart at 21:15 easier to follow. Readers also liked the original scene where Mara catches a change of subject from the landlord's envelope to the salt. She asks whether April will be tight.
- **Groceries.** The two speech readers liked Mara's joke about teaching at 09:21:24 in the original. The two activity readers picked the second file. One followed the milk through checkout at 09:43:56. The other followed the two reciprocal drinks. Both with access to hearing labels mentioned the drinks, neither cited a hearing label as decisive.
- **Interpretation.** The original speech and activity preferences do not reproduce exactly. The added evidence changes what readers can check. With two readers per view we cannot distinguish a presentation effect from reader variation or order preference. Keep both views and specific objections. Never average the votes into a realism score.

### New transfer checks

On the first 55 recordings, [handoff context](../packages/model/src/measure/handoff-context.ts) identified 92 possible cues in 5,560 spoken starts. There were 76 uses of “here”, 15 other presentation phrases and one request. Thirty had no matching direct offer within five seconds and one was ambiguous. Of 208 direct offers, 205 had a verified receipt. Twenty-five had no nearby spoken start by either participant. All 63 offers near a matching cue had a receipt. These counts are at different levels. One line can go with several transfers.

Using `pnpm --silent eval:requests --reserved` with the [CHiME-6](https://huggingface.co/datasets/chimechallenge/chime6) dinner transcripts gives 53 “here” and 39 other presentation cues across 41,245 development segments. Across 46,367 check segments there were 80 and 30 respectively, plus two requests. Removing punctuation changed the combined total from 204 to 104. This is a retrieval aid. These transcripts have no ground truth for who received a cup.

The [listener audit](../packages/model/src/measure/behavior-audit.ts) now includes bystanders even on addressed lines. Among 24 additional observations, 15 were supported as clear and eight as partial. One early call in an older run was unsupported. A second question closes the response window for the earlier one only on verified presentation. We also corrected two cases where a request to wait for a companion was classified as going somewhere. V62 records waiting directly.

**Conflicts with ongoing work.** In eight recordings 26 transfers at 14 distinct seconds overlapped nine two-handed tasks. Twenty-five transfers involved Rosa sewing and one involved Inés practicing cello. There were 14 pickups, six deposits, three offers and three releases. [V61](../packages/builder/scripts/society-handoff.ts) interrupts the task only after a valid reach and keeps the remaining seconds. Picking up a two-handed task withdraws outstanding offers. An item already left somewhere stays there.

In isolated replays we reconstructed each task at its first conflicting transfer, supplied the other person and item, then instructed the actor to resume seven seconds later. All nine paused, retained their balance and completed once. Nine missing-item controls left the original work running. Whether a person chooses to return remains an open question. Across these 55 recordings the revised gates caught 1,751 out of 1,751 injected faults with clean, available comparisons. Another 809 lacked a clean comparison and 465 lacked a suitable event. All 235 applicable neutral changes preserved the checks, with 150 unavailable.

**Plan before sampling V61.** Compare V60 (`50ca7fd07`) with V61 (`069cb5f6c`) using the box and tape fixture for both, 09:20–09:58, `almagro-basket-33`. Keep the first sealed recording on each side. Run two fresh readers in each of the activity and spoken views in opposite orders. Inspect offers, receipts, tasks interrupted for them, time remaining and actual resumptions. If the scene produces no such opportunity, leave the natural return question open.

### Were they actually standing there?

[Recorded body spans](../packages/model/src/measure/fixture-overlap.ts) confirmed both activities throughout 177 overlaps at a fixture, 34,401 seconds summed across pairs. There were 102 at tables, 25 at sofas, 23 at windows, ten at pencils, five each at the bed, fridge and book, and two at desks. All five pairs of readers used distinct book IDs. Overlap of a label alone cannot establish competition. Now we count joint frames only within the overlap. A missing frame earlier in a long meal cannot invalidate a later sighting.

**Indoor travel.** A person appears at the destination in the first frame of a timed move. In the first 55 recordings 2,644 moves had an explicit duration. The frame stream captured 26,355 of 26,440 planned seconds, with 16 moves cut off at the end. Another 990 changes of spot had no duration. No direct offers to a moving recipient or verified early physical actions occurred during these timers. A constructed tea handoff tests both an on-time pickup and an early one. The [new check](../packages/model/src/measure/indoor-approaches.ts) records the prior frame and the frame at the timer end independently. Neither the timer nor the reported room establishes a position along the route.

Using the common household roster, 14,842 of 454,725 seconds with an awake pair shown together at home included one or both approaching. For Mara and Julián that was 2,051 of 67,763. The room totals remain comparable to the [earlier table](#repeating-the-reading-for-mara-and-julián). The revised minute view separates the following time from that table's activity columns. It leaves empty frames missing and counts simultaneous approaches once per pair.

| Recorded together, seconds | Original 1 | V33 1 | Original 2 | V33 2 |
|---|---:|---:|---:|---:|
| At least one approaching | 10 | 72 | 20 | 45 |
| Both otherwise active | 0 | 694 | 0 | 196 |
| One otherwise active | 79 | 532 | 360 | 748 |
| Neither shown active or approaching | 866 | 55 | 977 | 456 |

The original two versions may have unrecorded movement. Keep long gaps in measured activity visible even when part of a gap is planned travel. Twelve of the 591 longest gaps of at least two minutes per actor and recording contained such travel. In all 217 instances of a speech-only decision soon after a change of spot, none was identified as starting during a declared crossing. A new test separates the remaining timer from observed inactivity if a reply occurs mid-walk.

### Using identical speech clocks

Run `pnpm --silent eval:middle --reserved` and `pnpm --silent eval:timeline RUN ... --timing --pair mara,julian`. The [common calculation](../packages/model/src/measure/middle-sensitivity.ts) keeps all voices in the room, including a third person who began talking much earlier. It selects consecutive A–B–A starts at most 30 seconds apart **before** flooring any times. There are no joins or prompt filters. A brief B contribution has one to three words. We check that B begins after or at the last end and finishes by the next start. Earlier [joined results](interaction-followup.md#when-b-has-time-to-speak-alone) answer a different question.

Each cell gives **brief / longer** contributions meeting the non-overlap condition. The first column uses measured ends for CHiME-6 and the simulation's own duration estimates where available. The second floors human starts and ends to seconds. The final three replace endings in both sources with one shared rule, duration rounded from words divided by the indicated pace, minimum one second. This estimates duration only.

| Recordings | Source | Seconds | 2.65 words/s | 3.30 words/s | 3.94 words/s |
|---|---:|---:|---:|---:|---:|
| Development, two with rooms | 34 / 23 | 87 / 83 | 96 / 35 | 147 / 111 | 186 / 216 |
| Check, two with rooms | 188 / 197 | 349 / 485 | 318 / 143 | 425 / 356 | 512 / 511 |
| Development, eight pooled | 1,037 / 1,250 | 1,396 / 2,500 | 1,100 / 698 | 1,576 / 1,579 | 1,876 / 2,375 |
| Check, eight pooled | 1,248 / 1,256 | 1,382 / 2,400 | 1,135 / 630 | 1,630 / 1,407 | 1,940 / 2,082 |
| First 55 simulations | 211 / 955 | 211 / 955 | 144 / 366 | 203 / 963 | 220 / 1,143 |
| Of these, Mara and Julián | 11 / 22 | 11 / 22 | 7 / 22 | 11 / 41 | 12 / 48 |

**Who changed groups.** In order of increasing speed, the two room-labelled check dinners lost 63, 40 and 24 brief turns from the measured subset and gained 193, 277 and 348. Longer turns lost 119, 72 and 37 and gained 65, 231 and 351. Flooring alone left 208 brief and six longer middle annotations with no resolvable duration. The two development dinners lost 9, 3 and 2 brief and 15, 6 and 3 longer turns. They gained 71, 116 and 154 brief and 27, 94 and 196 longer turns. No additional triples crossed the 30-second threshold in these recordings.

**How stable was the simulation?** Of 5,560 spoken starts, none had measured ends. There were 4,691 estimated ends. Across the three speeds, among triples with estimates the simulations lost 73, 14 and 0 brief and 704, 132 and 0 longer turns. They gained 0, 0 and 2 brief and 0, 2 and 10 longer turns. In ten older recordings timing was initially unknown for seven brief and 284 longer triples. Imputing durations admitted another 6, 6 and 7 brief and 115, 138 and 178 longer contributions. They stay separate from gains among known cases.

**Finding.** Brief turns are less common in the combined simulations at all three speeds. At 3.30 words/s the two room-labelled check dinners give 425 brief in 781, compared with 203 in 1,166 for the simulations. The latter includes 6 in 144 with no original estimate, 10 in 281 from the 12 Sonnet recordings with estimates and 187 in 741 from the 33 Gemini recordings with estimates. Mara and Julián alone give 10 in 21 in that last group. Speakers, scenes, tasks, versions, date and model all differ. Two noisy dinners and this small couple sample cannot justify a target percentage for a particular couple.

### Earlier history test design

Use the first 55 recordings as a development pool. Require the immediately preceding local cue to reach the responding person's verified prompt within 30 seconds, with a reply directed back to that speaker. The earlier context is the last one to four consecutive local utterances of those two people within two minutes of the cue. Each must be the respondent's own words or a line verified in the respondent's prompts by the time of the reply. Stop on another speaker, uncertain access or speech directed elsewhere. No hidden thoughts or later actions are shown.

Find a different recording with the same model, room, pair, speaker order, number of earlier lines and a shared topic in those lines. Keep word counts within the larger of three words or 25% of the longer context. Require some difference beyond capitalization or punctuation. Select matches without the reply's wording, length or topic. Use each recording at most once. Record the number without usable context, with no match and with a match lost to another pairing. Downstream judgments never select the sample.

Add a few identical alternatives as controls. Read the two possible histories with just the cue first, then with the actual reply added, using independent readers in both orders per view. Keep the same target, cue and pair of histories. Distinguish both plausible, neither plausible and insufficient evidence. Look for concrete earlier facts that fit the reply, check how much a reader could tell from the cue alone, and count unsupported confidence on identical alternatives. A recognizable history need not have caused a decision. A good local reply might fit both.

### What the earlier histories actually showed

The [first draw](../packages/noopolis/scripts/reply-history.ts) found 1,257 candidates. Nine recordings had no usable earlier context, 11 had no comparable partner, and one with a possible match was unused. Seventeen pairs consumed 34 recordings. Four unused sources supplied controls. `pnpm --silent eval:history RUN RUN ... --out DIR` produces two opposite orders in each of the cue-only and cue-plus-reply views. Keep the adjacent key private and score each view separately with `--score DIR.key.json --first VOTES --second VOTES`, in ascending item number. The draw is randomized. Retain the exact sheets for replication.

| Agreed verdict in original order or reverse | Cue alone | Cue and reply |
|---|---:|---:|
| Recorded history | 8 | 9 |
| Other history | 1 | 0 |
| Both plausible | 7 | 7 |
| Neither plausible | 1 | 0 |
| Disagreement | 0 | 1 |

- **One reversal.** Alma spots a dog and a man in pajamas. Both cue readers preferred the version with earlier mention of the dog. Diego's reply “Right on time” turned both reply readers toward the actual history where Alma said it was nine and called him over for the applause. The donor was a morning scene and the target an evening scene. Even without clocks this could make the choice easier. It tests dependence on a preceding detail, without establishing how Diego recalled it.
- **One disagreement.** Lucía asks for two. Cue readers thought neither proposal to bake made sense of “Get two”. One reply reader favored the earlier plan to bake one loaf after seeing Diego switch to two. The other pointed out that Lucía supplies the number either way.
- **Controls.** No directional choices across the identical alternatives. Two control items turned out to duplicate the entire exchange about a drawing for Mara, recorded in V29 and V30 at different times using the same seed. That leaves three distinct control texts. Keep these results. Future draws exclude a repeated control even if only the cue and history match. The match uses topic vocabulary, so it does not establish that every alternative is equally plausible.
