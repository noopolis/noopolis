# Testing everyday behavior in Almagro

This experiment asks whether we can trust the records of what people did, whether events make sense together and where a person watching might still find something odd. The instruments answer different questions. See the [follow-up experiments and plans](interaction-trials.md) for the later simulations. A correct receipt cannot compensate for an implausible conversation.

See [methods, source credits, limitations and commands](interaction-calibration.md). Keep the recordings local. The tables below use aggregate observations and brief examples from the simulation.

### Why the old score can mislead

On the original and V22 Sonnet shopping recordings, `noopolis grade` gave the same 95 dialogue points. The [interaction checks](interaction-calibration.md) now find seven body conflicts in the original and zero in V22. Both missed the scene convention requiring someone to catch words at normal volume. Three lines in the original and two in V22 reached listeners only as a voice. In V22 these were Nico's greetings at 09:21:03 and 09:31:36. They may be plausible unsuccessful attempts.

A two-line monologue also earned the full 100 legacy points in a test. The formula penalizes long gaps, repetition and other transcript patterns. A missing opportunity can incur no penalty. For compatibility, the numeric fields remain in JSON with the scope and number of speaker changes. The command line labels the heuristic and withholds the transcript score without a same-place speaker change. Use `noopolis eval <run-dir>` to inspect event and frame evidence. The [follow-up trials](interaction-trials.md) include examples where all applicable checks passed and the judges still found problems.

## How we tested the evaluator

- **Known timing changes.** In the reserved Buenos Aires conversations and English dinner parties, the seven original recordings were closer to the development timing distributions than all five distortions in each recording. That gives 35 paired comparisons, also 35 when restricted to the first 12 minutes. These share recordings. Short development excerpts missed two changes in one party. The simulation records speech starts, so the signed human gaps cannot be applied to it directly.
- **Short contributions.** Across eight additional reserved dinner parties, 33.2–45.6% of transcript segments contained one to three words. Joining nearby fragments from one speaker reduced that range to 29.6–40.6%. These are useful sanity checks on long, polished dialogue. They are poor targets for any individual, errand or breakfast.
- **Activity controls.** Six constructed variants at each of 170 real household activity durations all gave the expected classification. The Aruba records validate duration handling only. They cannot tell us which response to a partner is reasonable.
- **Fault injection.** On the 12 newer development runs the harness detected 216 of 216 applicable alterations. Another 40 had no clean comparison and 20 lacked the event to alter. With 23 possible changes per run, these 60 cases are outside the denominator. A stock-count mutation had no opportunity in this group. This tests sensitivity to specific constructed faults. It leaves the false-alarm rate on natural behavior open.
- **Dialogue controls.** Word matching favored mindless repetition. With contextual lines, each of two blind judges chose 20 recorded responses over same-speaker alternatives in 22 probes, and rated both plausible twice. This does not measure their agreement with human preferences.

Two further checks tested the reviewers. Both judges preferred the recorded timing when only the starts of interior utterances were clustered within each minute. Two other judges called a tie on a pair of scripted runs differing only in the room detail of a single observation. Neither test used version labels or judge grades.

## Development runs

The scene has 13 minds in Buenos Aires, March 2020. English dialogue is intentional. The main development windows were 07:12–07:34 and 09:20–09:38. The model label was `claude-sonnet-5-5-low`, with all agents enabled, the deep preset, Jungian psyche, adaptive deliberation and a decision beat every simulated second. One simulation tick was one second. Seeds fix the world, while model output can vary across calls.

The table covers the shopping window. These runs informed changes. The schedule, inventory and observability also changed during development. Treat each row as a case study. V16 had an incomplete account roster and is excluded. “Fast” asks whether the first of two reciprocal lines would need over 240 words per minute to finish before the other began. The denominator counts consecutive mutual addresses within 30 seconds at the same place. An overlap can be intentional. “Refused” counts unsuccessful actions. A refusal may be appropriate.

| Run | Spoken lines | 1–3 words | Fast | Refused | Recorded physical receipts / offers and deposits | Finding |
|---|---:|---:|---:|---:|---:|---|
| V12.1 | 88 | 1 | 9/16 | 8 | 1/3 | Four body inconsistencies. Legacy decision, task and prompt records incomplete. |
| V13 | 153 | 2 | 22/64 | 12 | 1/8 | More activity exposed rapid exchanges and four normal-volume lines heard only as voices. |
| V14 | 129 | 4 | 0/55 | 4 | 3/4 | Spacing improved after respecting the time a line takes to utter. |
| V15 | 144 | 4 | 0/86 | 18 | 3/3 | One travel inconsistency and many failed actions despite the timing result. |
| V17 | 100 | 4 | 1/62 | 6 | 2/4 | A deposit of milk and bread had no recorded pickup in the window. |
| V18 | 130 | 10 | 0/66 | 4 | 6/6 | Six successful transfers still did not establish the promised delivery to Rosa. |
| V19 | 83 | 7 | 0/48 | 3 | 4/5 | Tomás stalled near the end of a walk for 590 seconds. |
| V20 | 94 | 4 | 0/49 | 0 | 5/5 | Tomás returned in 156 seconds. One normal-volume line reached people without intelligible words. |

The [cognitive pack](../packages/registry/evals/cognitive-realism.eval.yaml) keeps the scene convention that a normal-volume line must reach at least one listener as words. V20 failed that rule. Both listeners caught only a faint voice at 09:22:47. That is weak evidence about natural behavior on its own. Treat a closed task, a payment and an actual handoff as separate facts. A cutoff leaves later outcomes open.

### What changed after watching

- **Mind and body.** A person can hear and answer during a sustained task. An interruption has an explicit consequence for the task. Empty decisions, explicit waits, refusals and failures before a prompt are distinct. Check quoted speech against what the listener actually detected. A prompt records an opportunity, with no obligation to answer.
- **Space and time.** The old path could stop just before a crowded destination. Varying the return time in two-second steps over one minute reproduced arrival within the 245-second observation in 9 of 31 cases. With the lane change in Simfile `4d71b177` and its Builder integration, all 31 arrived within 163 seconds. A scripted test over 950 seconds also exposed a separate playback problem. A mind had four ordinary decision opportunities headlessly and none at 30×. The repaired test sees the same four headlessly and at 1×, 30× and 60×.
- **Presence.** A judge flagged 74 seconds from Nico's question at 09:25:42 to Tomás speaking to him again. Six seconds preceded presentation and Tomás spent 48 in the aisle. Nico's room was absent from the old frames, so continuous co-presence remained unknown. Publishing the starting post changed only Nico's room in a matched 960-tick scripted replay. The world event log stayed byte-identical.
- **Silences.** In 12 development recordings the evaluator located 299 clearly heard question windows. Of 35 lasting over 30 seconds, 14 ended at a new address back, five at a new question and 16 at the recording boundary. A text or successful physical action occurred in 27. At 09:33:59 in V18, Alma asked Lucía to contact a neighbor. Lucía texted the neighbor five seconds later. Measuring only the next direct address to Alma gives 75 seconds. These links are for inspection. They do not establish intent.
- **Judgment.** Individual full-view judges preferred V17 over V15 on the errand and V15 over V17 at breakfast. Later judges preferred V18 to V15 at breakfast, but V17 to both V18 and V19 on the errand. A full-view judge and two fresh speech-only judges with reversed order favored V20 over V17 on the errand. Both speech-only judges caught an awkward assumption about a phone call at 09:35:24. Tomás's background supports comforting the owner. It does not establish a phone call, and the exchange never clarified that detail. This remains a useful counterexample even in the preferred run.

## Evaluation fixed before opening the new scenes

Use the first sealed valid recording per setting and retain any failed attempts separately. The candidate for these comparisons is Noopolis `c556b337a` against `75cf9f59c`. Later changes to playback or reporting do not rewrite either recording. Each pair shares an input export and model settings. The two unseen fixtures use Lucía’s 09:30, 10:15, 10:35 and 10:55 itinerary. The long run adds the physical entry items. The earlier development fixture uses 09:30, 09:40, 09:45 and 09:55. For the long run, distinguish a purchase, deposit, actual receipt by Rosa and any payment. Check at the planned 10:35 visit, the 10:55 return time and the 11:05 boundary. A schedule shows intent. Both versions predate the stricter recording fingerprints. The frozen rule file has SHA-256 `369ffd241a46e8b9fffec5439a4ae58d01d0c915070cf72fb0eb6782e36d5892`. Compare evidence available on each side and identify any coverage differences. The two observers in each panel receive opposite orders. They see public activity or speech alone, never the answer key, internal prompt, private reasoning or grades. A split is reported as mixed.

| Window | Seed | Purpose |
|---|---|---|
| 07:19–07:41 | `almagro-check-01` | Unseen breakfast pair with the same original fixture |
| 09:18–09:40 | `almagro-check-02` | Unseen shopping pair with the same original fixture |
| 09:20–09:38 | `v121-errand` | Development repeat against V20 on the matching earlier schedule |
| 09:20–11:05 | `almagro-heldout-01` | Unpaired test on the corrected schedule through the delivery deadline |

Two previous attempts stopped at the provider's rate limit, the V21 errand at tick 1,052 of 1,080 and an earlier long run at 10:52:11. Neither produced a sealed recording. Subsequent runs can honor a provider-requested pause without advancing simulated time. A pause in real time must never count as behavior.

## Frozen comparisons

Two new 22-minute pairs completed with Sonnet. All four recordings have 1,320 body frames. The two legacy recordings lack prompt identifiers and explicit task endings, and most of their action outcomes are inferred. The older breakfast has evidence for four of eleven checks and the shopping run for five. Treat the additional coverage as improved instrumentation. A pass applies only to what was measured.

| Run | Lines of speech | 1–3 words | Fast | Body conflicts | Confirmed takes / offers and deposits | Prompt quotes verified |
|---|---:|---:|---:|---:|---:|---:|
| Original breakfast | 48 | 6 | 1/9 | 1 | 0/2 | unknown |
| V22 breakfast | 46 | 7 | 0/20 | 0 | 2/2 | 72/72 |
| Original shopping | 90 | 2 | 18/42 | 7 | 1/2 | unknown |
| V22 shopping | 93 | 12 | 0/42 | 0 | 6/6 | 140/140 |

- **Breakfast.** Both full-view judges preferred V22. The three Vegas eat together for 98 seconds. Alma returns to the pencil promise after nine minutes. Both speech-only judges preferred the original and highlighted Diego changing his mind after Alma reminds him where Bruno lives. All four flagged V22's extended pencil search. The location was inconsistent by design accident. A sign put the pencils on the fridge, but drawing was a fixed living-room action and the pencils could not be picked up. All nine observed checks passed despite that defect.
- **Shopping.** All four judges preferred V22. Bruno and Martín remembered where to find string and worked around missing tape. The original had four cases of speech from a different room than the body, two cross-room transfer records and one out-of-reach deposit. All three V22 checkout bills matched the ledger and both unpacking operations matched inventory. The normal-volume check still failed. At 09:21:03 and 09:31:36 the customer could hear Nico's voice from aisle 1 without catching his words. Both full-view judges found another inconsistency. At 09:36:55 Alma announced her drawing was on the desk even though the attempted placement had failed.
- **What the initial audit missed.** The first count was zero body conflicts at the original breakfast and six while shopping. The surface check covered only identified household tools. In the original, Rosa put down 300 in cash at the doorway at 07:22:56 while her recorded body stayed in the kitchen from 39 seconds earlier to 268 seconds later. Lucía put down flour at the doorway at 09:26:09 with her body recorded in the kitchen from ten seconds earlier to 178 seconds later. The original handler allowed dropping an object at the door from any room. The updated counts include both deposits. Counts are conflicting records. A single moment can include more than one.
- **Interpretation.** Each panel had two new model judges with reversed A/B order. For breakfast the two orders chose B/A for full activity and A/B for dialogue. For shopping the orders chose B/A for full activity and A/B for dialogue, with the dialogue key reversed. Order agreement is a consistency check. The judges share a model and do not represent a human jury. The original and revised scenes were each sampled once. A quiet gap or an overlapping utterance alone cannot identify an error.

The next two attempts, the long run at tick 734 and the repeat at tick 177, stopped with HTTP 429 and a retry interval over five days. Neither is included. The long delivery outcome remains unknown for this model. For a distinct model comparison we selected `gemini-4-hydrogen-low` on the same router. A separate two-minute run verified 16 decisions on 120 frames. Keep the first completed trials from seeds `almagro-hyd-01` and `almagro-hyd-02` at 07:19 and 09:18, using the corrected itinerary and entry items. Review separately from Sonnet. The original held-out windows have now informed development.

## Further checks after the blind review

A controlled emergency at second zero reached Diego's first decision eight seconds later in quiet or when two people talked elsewhere. Eight consecutive unrelated lines in the same room delayed the same decision to second 55. The wake scheduler withheld every decision until all speech finished. Holding back the words instead brought the noisy case back to eight seconds. Parallel checks reject early access through the read tool, listener prompts and both memory paths, distinguish a partial departure from a missing receipt and censor a line still in progress at cutoff. Word timing within a line is estimated.
