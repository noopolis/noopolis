# Repeating the breakfast and grocery scenes

Use the [comparison specified before sampling](interaction-validation.md#plan-before-collecting-repeats). Keep the original check results alongside any newer findings. Each pair uses the same 13-person scene, seed and clock. Repeating a seed holds the starting conditions fixed. Model calls can still produce different events. The four readers per pair see different orderings or views of the same sample and use the same model family.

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
