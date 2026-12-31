# Local interaction study

## What is being tested

Can a small model follow the people and work in one household without losing track of its own role? A valid action says little about whether the action made sense. Check the attempt, what actually happened, what was heard and what the person did next.

The default endpoint protocol stays unchanged. The opt-in `--structured-actions` mode constrains each decision to one JSON action with fields selected from the available tools. The model may wait, act or speak. A malformed decision has no substitute. The ordinary world checks access. A person can make another attempt if the first failed. The manifest includes `model.actionFormat` and the matched reader checks it. A schema run and an ordinary tool run do not form a matched pair.

## Plan recorded before the local comparison

- Use the box and tape scene, all thirteen agents, 09:20 local time, one simulated second per tick, a decision beat every tick, four wakes of history, deep mind, Jungian preset and adaptive deliberation. Use local Qwen2.5 3B, the same weights and endpoint, a 16,384 token context, one slot, temperature 0.55 and the existing seeded request sequence. The model may still vary between runs.
- Development uses `almagro-local-check-01`, 360 seconds. V70 is `4571976aa`. Use its first sealed recording and two independent blind readings to identify missing checks and guide changes. Log unsuccessful attempts and keep protocol prototypes separate.
- Reserve `almagro-local-check-02` and `almagro-local-check-03` for comparisons, each 600 seconds, same start time and fixture. Keep the first sealed run of each build and seed. Do not read the reserved baseline behavior until the candidate is fixed. If budgets allow, reverse which build runs first on the second seed.
- Use the same final evaluator on both sides. For each seed, get two independent readings with activity and two with speech only, in opposite orders. Ask for evidence before revealing build identity. Readers use the same model family. Votes are judgments on these clips, not independent samples of people.
- Report exposure alongside errors. Count decisions, unresolved outcomes, rejected attempts, lines, word reception, repeated speech, self-address and spoken handles, support for claims and nearby competing actions. Count active work that continues during a new decision. Explain censoring, missing evidence and ordinary alternatives. Check the rest of each household during quiet periods.
- More silence, fewer opportunities, or better agreement with a single corpus cannot establish an improvement. Keep mixed results. Do not tune an aggregate score to the votes or make a claim about the hosted models from local runs.

## Reproduce the clips

The project is the [Almagro export with the cardboard box and tape](interaction-repeats.md#new-transfer-checks). At `c439f6723`, writing the registry document reproduced every byte of the original input. The SHA-256 of `noopolis.json` is `88a9bd3150b6fc8c5c268d04e83b38a4ab0efc75f769adf0b405d65fa218429b`. The matched reader also checks a canonical scene hash. It is different from the file hash. The local model digest is `357c53fb659c5076de1d65ccb0b397446227b71a42be9d1603d46168015c9e4b`, quantized Q4_K_M, Ollama 0.13.5.

Use an installed checkout of the desired revision with Node 26. Set `OUT` to a new private study directory and `LOCAL_ENDPOINT` to an OpenAI-compatible local endpoint with that model and JSON schema support. Use a new output directory per run. For the reserved seeds use 600 ticks. The source commands below keep the local endpoint separate from credentials for hosted endpoints.

```sh
umask 077
mkdir -p "$OUT/scene"
node --conditions=noopolis-source --input-type=module - "$OUT/scene/noopolis.json" <<'JS'
import { writeFileSync } from "node:fs";
import { writeDesign } from "@noopolis/model";
import { registryDocument } from "./packages/builder/src/simulation/catalog/index.ts";
const scene = registryDocument("society/scene-covid-couple");
writeFileSync(process.argv[2], writeDesign(scene), { flag: "wx" });
JS
shasum -a 256 "$OUT/scene/noopolis.json"
env -u OPENAI_API_KEY -u SUBSCRIPTIONS_PROXY_KEY \
  node --conditions=noopolis-source packages/noopolis/bin/noopolis.ts run "$OUT/scene" \
  --out "$OUT/development" --start-minute 560 --ticks 360 \
  --sim-seconds-per-tick 1 --beat-ticks 1 --llm-agents all \
  --mind-preset deep --psyche jungian --deliberation adaptive \
  --seed almagro-local-check-01 --endpoint "$LOCAL_ENDPOINT" \
  --model qwen2.5:3b --caller noopolis-eval --history-wakes 4 --structured-actions
```

Use the [same evaluation and ballot commands](interaction-study.md) on both recordings in a pair. Keep the full inspection files private. A different quantization, serving engine or context limit may change a run even when the manifest matches. Record the digest and server settings separately.

## Six minutes on V70

Both blind readers pointed out the same four repetitions of Martín's lift plan, the handoff of responsibility between Tomás and Inés without a visible boil, Diego's dough and Julián's apparent self-address. Both noted that Vale boiling water and Bruno pouring a cup formed a plausible sequence. One reader also caught a spoken handle. The comparison is with the [earlier local protocol probes](interaction-audit.md#the-order-of-a-pickup-and-someone-elses-advice) only for diagnosis. Those probes use different action formats.

- **09:20** Tomás offers to boil water at 09:20:29. He starts reading 21 seconds later. Inés repeats the same reassurance six seconds apart.
- **09:21** Martín repeats an eleven-word sentence at 09:21:12, 09:21:19 and 09:21:43. Bruno hears fragments. He can already describe the plan to Vale at 09:21:39. This does not establish what Martín knew. Rosa speaks toward a child in another household. Alma twice supplies two recipients in one address field. Both attempts fail before any listener hears them.
- **09:22** Julián reports that mate is ready. The recording shows 131 seconds before this line without a matching preparation. Someone might have prepared it earlier.
- **09:23** Martín repeats the sentence again at 09:23:10. Vale has finished boiling at 09:23:04. Bruno pours from 09:23:14 to 09:23:34 and reports that he has the cup.
- **09:24** Diego says he will start mixing dough right away at 09:24:14. He starts another writing session four seconds later and repeats the plan at 09:24:24. The stove models cooking and heating. It has no specific dough-mixing verb. Tomás says an address with a literal at sign.
- **09:25** Lucía adds eggs to the shopping conversation. At 09:25:42 Julián says his own name in a greeting with Mara. The rest of the day is unobserved.

**What the action count concealed.** Of 114 decisions, 105 were classified as acted and nine as waits, with no empty decision. There were five rejected attempts within those decisions. Of 79 normal spoken lines, 71 had at least one clear listener, four only partial reception, one voice without words and three no receipt. The recording failed the solo speech check. The 44 prompt-linked changes of speaker had a median onset interval of four seconds. That interval includes the time taken to speak. No acoustic end time was measured.

**V71** (`c042a04fd`) tests a combined change. The ordinary decision clock can run while someone reads, uses a laptop, writes, draws, practises or sews. Speaking or waiting can leave the work untouched. The current activity is omitted from restart choices at the same station. Another action there stays available. The schema accepts one contact from the existing address book or no addressee for room speech. Contacts can be elsewhere. The prompt identifies the actor and distinguishes earlier choices from results. No dialogue is replaced after generation. A comparison cannot identify which individual change caused a difference.

## What the judges changed in the harness

[Spoken forms](../packages/model/src/measure/named-listeners.ts) flag an apparent self-greeting or a spoken handle in address position. The review recovered both V70 cases and found neither in 7,203 earlier spoken lines. On 87,612 [CHiME-6 segments](interaction-calibration.md#calibration-design), the address parser caught all inserted handle and greeting prefixes and excluded all paired email and third-person variants. There were zero handle hits on the originals. This checks the planted forms only. A person can read a handle aloud or talk to themselves.

[Plans and next activities](../packages/model/src/measure/plan-starts.ts) record the first matching English future clause in a spoken line and the next observed task, including a different project. The window covers up to five minutes from the line. The check preserves an ongoing task, any later matching start, another person's start at that place and the next recorded decision. It keeps deferred and immediate wording separate. “For now” and “I know which one now” are negative controls. A plan can refer to an activity with no specific instrumented verb. There is no automatic failure for changing plans, a missing match or a clip that ends early.

[Repeated wording](../packages/model/src/measure/phrase-reuse.ts) finds at least six consecutive normalized words in a previous utterance from the same person within five minutes. Each later line counts at most once. An opportunity requires at least six words in both lines. The list of listeners gives receipt of the specific six words, the time a verified prompt carried the earlier cue and any intervening contribution by that listener shown to the first speaker. Such a contribution might ask for clarification. A partial receipt does not bridge a missing middle. The check misses paraphrases.

Run `pnpm --silent eval:exchanges --reserved` in the [calibration environment](interaction-calibration.md). Across 20 dinners there were 36,808 lines long enough. The control caught every planted copy with a new prefix at exactly 300 seconds. It excluded every copy attributed to another speaker or delayed to 301 seconds. Reuse occurred naturally in 169 of 17,642 development lines and 162 of 19,166 check lines long enough, including 18 and 19 whole-line repeats respectively. A newer partial match had hidden one exact repeat. A separate index for full lines recovered it and all 36,808 planted copies with an intervening near-copy.

| Six-minute observations | Clips | Spoken lines | Long enough | With opportunity | Reused | Whole line | Reused after joining fragments / opportunities |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Human development | 236 | 40,070 | 17,234 | 16,293 | 148 | 16 | 140 / 15,344 |
| Human check | 247 | 45,426 | 18,798 | 17,811 | 147 | 18 | 138 / 16,363 |
| Local development V70 | 1 | 79 | 77 | 64 | 16 | 4 | 16 / 61 |

Each dinner is divided into complete, non-overlapping windows starting at the first speech onset. The final short interval is omitted. Joining consecutive contributions from one person in the same room with onset gaps of at most six seconds tests sensitivity to segmentation. For recordings without room labels, consecutive means consecutive in the transcript. In the ten-minute check there were 143 hits in 17,925 opportunities across 146 windows and 133 in 16,498 after joining. The human windows share people and recordings. The simulation includes multiple homes and a shop. These counts contextualize review and do not define a human pass threshold.

The 63 earlier recordings gave only nine hits in 2,998 opportunities across varying lengths. They include different configurations and many revisions. A lower repeat rate can also reflect missing natural repair and acknowledgment. Inspect these moments and the judge reports together.

## Who actually heard a line

Across 63 pre-local recordings, the [name screen](../packages/model/src/measure/named-listeners.ts) found 1,271 name candidates, including 1,111 clear and 137 partial receipts, 11 cases of voice without words, and 12 with no receipt. Two new readers independently checked those last 23 alongside 23 clear and 23 partial controls in opposite orders. Both classified 20 of the 23 as direct addresses, two as mentions and one as uncertain. In 12 of the 20, somebody else received words. A single bystander receiving a line can hide a failed address. Keep the evidence visible even when the general audibility check passes.

In a preliminary local prototype, Lucía invited Alma for coffee at 09:23:54. Alma went to the kitchen three seconds later. Lucía left to shop. Alma called to her at 09:25:43 as Lucía was still walking. Diego received fragments. This establishes their positions and the receipt, leaving open whether Alma saw her mother leave.

The [drink check](../packages/model/src/measure/drink-readiness.ts) looks back at most 15 minutes, up to the start of the claim. Among 14 earlier claims, ten had matching completions, three “nearly” claims had matching work underway and one lacked sufficient evidence. In replay the check matched 360 completed examples and rejected all 720 wrong-place or premature variants. It cannot establish what happened before the recording.

## Decisions while working

[Session reconstruction](../packages/model/src/measure/work-sessions.ts) joins immediately adjoining periods with the same person, activity, location, object and equipment, after a real completion. A move, a break, a different tool or an interruption keeps them separate. The original periods are preserved. Each follow-up denominator is fixed by time remaining at onset. For a ten-minute check, the recorder must still be running just after ten minutes, even if the activity ended earlier.

Run `pnpm --silent eval:meals --reserved` to reproduce the [paired activity controls](../packages/model/scripts/interaction-controls/work-periods.ts) using [ARAS](https://eudl.eu/doi/10.4108/icst.pervasivehealth.2013.252120). Cutting 425 closed reading and television intervals into 4,015 synthetic periods recovered all 425 intervals. A one-second gap or room change split all 400 multi-period examples in each negative control. The reading and television data are labels from two households. They cannot establish what happened in someone's mind.

| Periods continuing past the observation time | 3 minutes | 10 minutes | 15 minutes |
| --- | ---: | ---: | ---: |
| ARAS reading, home A | 48/52 | 37/51 | 31/50 |
| ARAS reading, home B | 31/32 | 25/32 | 20/32 |
| Earlier simulated reading | 158/198 | 62/158 | 26/126 |
| ARAS television, home A | 286/298 | 229/295 | 194/292 |
| ARAS television, home B | 76/81 | 68/79 | 66/79 |
| Earlier simulated television | 15/20 | 4/16 | 2/13 |

Across 63 earlier recordings there were 1,128 starts, 104 excluded for incomplete or inconsistent evidence, and 98 adjoining periods merged into 926 sessions. Among eligible laptop sessions, 48 of 50 starting with the default ended exactly at three minutes. Only two of 94 with an explicit duration ended then. The groups differ in who chose a duration and when. The observation identifies a mechanical boundary worth inspecting. It does not estimate a human laptop duration.

There were 333 individual periods lasting longer than 440 seconds, the upper end of the ordinary seven-minute rhythm including its offset. Of these, 97 had no further wake, 168 had at least one missing wake source and none had a recorded routine wake during the period. An outside call could get through. A reproduction demonstrated the scheduler excluding ordinary attention. V71 removed that exclusion for open-ended work. A deliberate timed wait still suppresses routine decisions. The change does not give a person words to say or force a task to end.

**Selection check.** Counting only periods that lasted 440 seconds can discard precisely the cases where a person decided to stop. The timeline now starts with a valid plan longer than 440 seconds and recording time through the 440th second. The 63 recordings contained 362 eligible plans, including 29 early stops. Another 109 lacked time. No ordinary wake was verified during the window, with 145 uncertain cases due to missing timing evidence. A wake on the same tick as an interruption counts only if the wake came first. A second measure still reports wakes strictly inside actual periods. For immediate plans the same endpoint rule requires a complete observation through second 300.

**Isolated scheduler test.** Replayed the length and starting minute of the 333 long periods on one silent worker using the same test world for each revision and a one-second step. Each selected ordinary turn continued the activity. V70 gave zero ordinary decisions during work. V71 gave at least one in all 333 examples, 544 in total. With one direct call at second 33, each scheduler delivered 333 calls. V71 gave a later routine opportunity in 328 examples. In the other five the remaining work ended before the next ordinary interval. Every task completed once at its deadline. The fixture controls the responses. This demonstrates a scheduling capability only.

## Development result for V71

Four readers chose V70. Two saw activities and two saw speech alone, each pair in opposite orders. All four cited the return to farewells after about four minutes and Bruno's recurring garage anecdote. Inés said goodbye at 09:20:36 and again at 09:24:37. Both activity readers credited Bruno boiling water and Vale pouring. The speech readers could hear the conversation. They could not establish that the water was ready. The original V70 has its own false starts and missed listeners.

| Six-minute observation | V70 | V71 |
| --- | ---: | ---: |
| Decisions, including intentional waits | 114 | 120 |
| Waits | 9 | 13 |
| Rejected commands / explicit results | 5 / 120 | 1 / 125 |
| Lines with clear, partial only, voice only, or no receipt | 71, 4, 1, 3 | 71, 19, 0, 2 |
| Long lines with a previous opportunity | 64 / 77 | 76 / 88 |
| Reused wording, including whole lines | 16 | 33 |
| Whole lines | 4 | 12 |
| Possible self-addresses, spoken handles | 1, 1 | 0, 0 |
| Open-ended work starts | 7 | 0 |

Both recordings failed the solo speech check. A lower refusal count concealed more repetition. The six minutes cannot test a routine opportunity after 440 seconds. V72 (`f01f09acc`) preserves attempts and outcomes in order, identifying previous choices as observations. Previously they appeared as assistant demonstrations in the same answer format as the next decision. This changes the structured endpoint's input. It cannot filter or rewrite an answer.

## Moving while working

In 63 earlier recordings there were 3,321 declared indoor crossings. Of those, 3,267 had a prior prompt and observation through 30 seconds after the walking timer. A prompt on approach can let a person reply before they can handle anything. Count the first opportunity once in reach. Retain a new activity, departure, sleep or specific wait as a competing event. The screen uses the timer, without inferring a physical arrival from it.

All 19 cases with no further prompt or competing event in the window followed an interruption of work. There were 34 such interruptions. Sixteen of the 19 had a later prompt, from 36 to 308 seconds after the timer. Three ended before another prompt. None recorded a successful command in the gap. Other stimuli can still trigger a decision. Among the other 3,233 crossings, 3,232 had a prompt and one a wait.

**Reproduction.** Used the activity, object, origin, destination, elapsed time, clock and planned duration of all 34 interruptions, replaying one actor in the test flat. Each build executed the real movement and interruption hooks. Checked each second for 42 seconds. With no external signal V70 gave zero decisions in reach, V72 gave 34, all 14 to 22 seconds from departure. With an earlier direct call and a simulated reply the same difference remained. Both gave 34 opportunities without prior work. When busy through second 30, the revised scheduler gave one decision at second 31 in all cases. This isolates a dropped cue without simulating later choices, which could include another pause.

## Materials and travel

- Of 250 reading starts, 161 lacked a recorded copy including all 146 on the sofa. This cannot establish that someone read without a book. The old world did allow this. New inventories declare coverage for sofa reading. Selecting the sofa or book needs a reachable copy, and an accepted handoff can interrupt the task. A pending offer leaves the book with the giver. The audit checks the recorded identity against the chain of custody.
- A rider who chose a named stop can answer a question and still decide while the doors are open. A new goal, changed vehicle, sleep or clock reset clears the reminder. A missed visit cannot be used on a later loop. These are controlled transit tests. None of the household results depends on a bus test.

## When both people repeat themselves

[Paired repetition](../packages/model/src/measure/paired-repetition.ts) follows two consecutive speakers in one room. Require at least four words each and at most 30 seconds between onsets. A second exchange in the same order starting within five minutes gives one opportunity. Count one hit when each speaker reuses four consecutive words from their own earlier line. Keep the timestamps, the gap since the previous local onset and whether each of the first three lines reached the other speaker's prompt clearly before the next turn. Adjacency alone does not establish a reply.

| Six minutes | Later pairs with an opportunity | Both reused words | After joining fragments |
| --- | ---: | ---: | ---: |
| Human development, 236 windows | 8,581 | 4 | 4/10,381 |
| Human check, 247 windows | 8,853 | 3 | 5/11,019 |
| Local V70 | 33 | 4 | 5/33 |
| Local V71 | 49 | 13 | 14/49 |

The time between the prior local onset and the resumed farewell was 233 seconds in V71. The first three lines each reached the other person in time. Six of 13 V71 hits have all three links verified. Four of four in V70 do. None of the six-minute human windows offered a comparable return after a minute without an onset in this screen. Dinner and household rhythms differ, and 16 of 20 dinner transcripts lack rooms. The four with locations had zero hits in 3,527 opportunities over their whole recordings. The 63 earlier simulations had zero hits in 1,035 opportunities across 7,203 lines. These observations describe wording and exposure. They do not estimate an acceptable rate.

The [exchange controls](../packages/model/scripts/interaction-controls/exchanges.ts) reproduced all 23,324 eligible human pairs in isolation at the five-minute boundary with extra words. No hits remained across 93,296 variants that changed a voice, moved the return elsewhere, delayed it by one second, or replaced one side with unrelated words. Paraphrases, speaker-role reversals and very short turns can still escape this test. Ordinary rituals or repairs can trigger it.

## V72 and V73, development only

All four readings preferred V70 in each comparison. Two readers saw activity and two saw speech, with the order reversed inside each pair. The same family of judges reviewed each clip. The repeated V70 recording is a single baseline observation.

| Six-minute observation | V72 | V73 |
| --- | ---: | ---: |
| Decisions, including waits and observations | 74 | 72 |
| Waits, observations | 8, 1 | 10, 2 |
| Rejected commands / explicit results | 2 / 79 | 2 / 78 |
| Spoken lines | 59 | 56 |
| Normal speech with clear, partial only, voice only, or no receipt | 48, 6, 2, 2 | 48, 4, 1, 2 |
| Long lines with a previous opportunity | 40 / 53 | 44 / 55 |
| Reused wording, including whole lines | 19 | 22 |
| Whole lines | 10 | 16 |
| Repeated pairs / opportunities | 6 / 26 | 9 / 29 |
| Pairs with all three earlier lines shown | 5 | 2 |
| Possible self-addresses, spoken handles | 0, 0 | 1, 0 |
| Open-ended work starts | 1 | 2 |

- In V72, Alma writes between 09:21:26 and 09:24:26. No one speaks at 09:23. After writing she again uses the adults' shopping language. The judges credited Tomás disagreeing at 09:24:53. They criticized three members of one household using nearly the same words. Martín turns off the television at 09:25:46–51. Both versions failed the solo speech check.
- In V73 (`5277ee8a5`), Lucía, Alma and Diego use the same offer to buy milk in succession. At 09:21:18 Diego repeats a line that addresses Diego. Vale writes at 09:21:31 and starts again at 09:24:31. There is no observed speech at 09:23. At 09:25:44 Alma asks for help drawing and Lucía agrees ten seconds later. Hearing of that answer is still pending at the boundary. The missing next action is censored.
- A separate transport check found that the endpoint could drop the room description before the next scheduled refresh. With four wakes of history and the same room, requests 5, 6, 11, 12, 17 and 18 of 18 lacked the description. The refresh now fits the shortest retained history. Tests cover 324 requests across histories and modes. Reconstructing four-wake windows from the recorded observations, 21 of 114 in V70, 25 of 120 in V71, 14 of 74 in V72 and zero of 72 in V73 lacked an exit list. This reconstruction excludes transport overhead. The changed room information did not resolve the repetition.

## When one person uses another person's words

The [three-second check](../packages/model/src/measure/shared-replies.ts) for identical lines of five or more words gave zero matches in 36 opportunities in V73. It includes ties. The new [shared wording check](../packages/model/src/measure/shared-wording.ts) counts each later line once. Require six consecutive normalized words from another speaker in the same channel, strictly earlier and at most 30 seconds before the current start. The opportunity count requires six words on both sides even when none match. Preserve multiple potential sources. Report simultaneous starts separately. For simulations, check that at least one matching sequence appeared together in a valid receipt and a verified cue before the later line. The cue can establish access, not motive or understanding. Quoting, confirming and asking for clarification can be perfectly ordinary.

| Six-minute windows | Matches / opportunities | Whole lines | Matches with prior cue | Joined matches / opportunities |
| --- | ---: | ---: | ---: | ---: |
| CHiME-6 development, 236 windows | 43 / 16,287 | 1 | unavailable | 45 / 15,557 |
| CHiME-6 check, 247 windows | 50 / 17,699 | 2 | unavailable | 51 / 16,572 |
| V70 | 1 / 58 | 0 | 1 | 1 / 55 |
| V71 | 16 / 64 | 4 | 12 | 16 / 63 |
| V72 | 11 / 33 | 2 | 11 | 11 / 31 |
| V73 | 17 / 41 | 8 | 16 | 15 / 38 |

In the dinner data, 16 of the 20 recordings lack room labels and use one channel per recording. Time is rounded down to whole seconds. The samples have different topics, relationships, boundaries and time of day. Do not treat this as a target rate. In the 63 earlier simulation recordings, across their full durations, there were 3 matches in 2,317 opportunities, including one whole line and two with prior cues. The local development result is specific to these clips.

Run `pnpm --silent eval:exchanges --reserved`. In isolation, every one of 36,808 eligible dinner lines was recovered both as an exact copy and with an extra word at 30 seconds. No detections in 147,232 controls changing speaker identity back to the original, moving rooms, advancing to second 31 or aligning both onsets. Tests with a lost middle, a late cue and multiple candidate sources cover evidence that transcripts alone cannot provide.

## What V74 changes

V74 (`7e45b4451`) keeps the same one-decision protocol. A buyer previously had zero of the 23 stocked fixture products available through that protocol. Each can now be chosen from its own shelf and placed in the basket. A clerk can name a product and person for a reservation. A request to go together can include a nearby companion and still requires the usual agreement. These are controlled world checks. They do not show a simulated buyer made a purchase.

The same mode previously described combining actions and gave a duration example unavailable on some objects. General instructions with the name Ada and no extra profile fields shrank from 4,826 to 828 characters. The person's role, goal, story, voice, inner tensions, contacts and cognition hint stay in place. The profile age, if supplied, is explicit. Native tool sessions use the earlier instructions.

## Development readings of V74 and V75

All four readings still preferred V70 in each comparison. V74 had more talk and V75 had more quiet. Neither recording showed a timed household task. Both failed the solo speech check. The labels below use a fresh six-minute replay of the first sealed recording for each build.

| Six-minute observation | V74 | V75 |
| --- | ---: | ---: |
| Decisions, including waits and observations | 126 | 61 |
| Waits, observations | 6, 1 | 19, 0 |
| Rejected commands / explicit results | 1 / 131 | 0 / 62 |
| Spoken lines | 106 | 40 |
| Normal speech with clear, partial only, voice only, or no receipt | 87, 14, 1, 3 | 38, 1, 0, 1 |
| Reused wording / opportunities | 41 / 85 | 12 / 29 |
| Whole lines | 23 | 6 |
| Repeated pairs / opportunities | 12 / 33 | 3 / 15 |
| Matches across speakers in one room / opportunities | 10 / 54 | 3 / 31 |
| Matches after hearing words in any room / opportunities | 14 / 78 | 3 / 29 |

In V74, Vale really got to the store. At 09:22:53 she addressed Martín, who was absent. Nico heard her across two shop zones, got the words at 09:23:03 and repeated them back verbatim at 09:23:08. Talk about milk continued past 09:24:12. Looking only for unheard speech or matching room identifiers misses this exchange. In another household Bruno brought up crayons again after nearly four minutes.

The [replay across rooms](../packages/model/src/measure/shared-wording.ts) requires a six-word sequence from a different speaker, verified as present in the later speaker's prompt. Require the two utterances to start at most 30 seconds apart, in order. Reject ambiguous line IDs. V74 had five matches across rooms. Two matches involved a line addressed to a third party, one with no recorded receipt for that addressee. In 63 earlier runs there were three matches across 1,979 opportunities, one across rooms, one directed to a third party and no missing target receipt. At 09:48:49–09:49:11 in the V60 shop clip, Bruno attributes the cutlery location to his mother. In the longer delivery clip at 11:04:03–18, Lucía reinforces Diego's plan to Alma. Both are useful reasons to repeat something.

V75 (`bd2f5b9bc`) puts the current place, visible people in speaking range, overlapping voices and identity next to the choice. At 09:20:13 Tomás greeted Lucía despite her absence. There was no explicit recipient field. Rosa's apparent self-talk seemed reasonable to the readers. They also credited Diego engaging with Alma, then noticed the same idea returning. Nobody spoke during 09:22 or 09:23. After a 141-second gap in spoken lines, Tomás and Bruno reused earlier wording. In V70, different actions around a cup and a report helped distinguish people and gave them something to come back to.

## Who is called

A [spoken name](../packages/builder/scripts/society-spoken-address.ts) can be a call, a report, a possessive or part of a quotation. The recipient field stays explicit. A title such as Dad must have a unique corresponding relationship. Both simulation drivers use the same authored family information. There is no inference from age, proximity or surname.

Two blind readers in opposite orders marked 122 distinct speaker, listener and line combinations. They agreed on all 122. The source was 1,331 clear, untargeted, non-passing line and listener combinations with known fixture actors from the 63 earlier runs and V70–V74. The sample included all 61 distinct changed cases from 67 changed classifications, and 61 controls containing names. Of the controls, 40 retained a call and 21 retained a mention. The change was selected using these cases and the readers share a model family.

| Classification on this selected sample | True calls / 60 | False calls / 62 |
| --- | ---: | ---: |
| Earlier name matching | 53 | 48 |
| V75 | 40 | 0 |
| After retaining short greetings and joint calls (`b8793f4ab`) | 53 | 0 |

The initial fix lost 13 genuine calls, including acknowledgments without a comma and greetings to both parents. Seven pet names and nicknames remained ambiguous for the rule. These are development examples, unsuitable for estimating accuracy on fresh conversations.

## Speech starts during other voices

Run `pnpm --silent eval:wording --reserved`. The [overlap check](../packages/model/src/measure/speech-overlap.ts) uses the strict interior of another person's interval in the same channel. It counts distinct speakers. A short start has at most three words. A long one has at least eight. Neither is automatically an interruption. A dinner interval may include pauses. Count the four location-annotated dinners separately from the simulated home and shop scenes.

| Source and time basis | All starts | During another voice | Short among these | Long among these | During two or more voices |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dinner development, original times | 6,644 | 5,512 | 2,679 | 1,755 | 1,831 |
| Dinner development, whole seconds | 6,644 | 4,039 | 2,077 | 1,196 | 701 |
| Dinner check, original times | 9,958 | 5,672 | 2,891 | 1,159 | 1,237 |
| Dinner check, whole seconds | 9,958 | 2,677 | 1,415 | 509 | 255 |
| Dinner check, endings estimated at 3.3 words/s | 9,958 | 2,710 | 1,424 | 543 | 141 |
| V70, simulated duration | 79 | 8 | 0 | 8 | 2 |
| V71, simulated duration | 92 | 13 | 0 | 13 | 1 |
| V72, simulated duration | 59 | 18 | 0 | 16 | 9 |
| V73, simulated duration | 56 | 25 | 0 | 25 | 11 |
| V74, simulated duration | 106 | 25 | 0 | 24 | 8 |
| V75, simulated duration | 40 | 15 | 0 | 15 | 1 |

Whole seconds round both edges down. Recomputing endings on the check recordings at 2.65 and 3.94 words per second gives 4,115 and 1,874 starts during speech respectively. The fraction of those with three words or fewer stays near half. The scripts detected an added speaker within each of 16,602 intervals, then a third speaker within both. Changing actor back to the first, switching room or moving onto either boundary gave zero matches in 66,408 controls. The simulation supplies estimated durations. A separate check counts the ongoing-voice cue visible to the mind, including nearby rooms. In V74 that gave 30 starts during speech, including 28 long ones. In V75 all 15 were long. The check can identify a tendency to give speeches over one another. It cannot tell assent from disagreement.

## The next decision after talking

[Conversation pauses](../packages/model/src/measure/conversation-pauses.ts) follow a single successful spoken command or an untimed wait with verified words from another person in the prompt. Require a unique recorded prompt, same-tick explicit result, known resident, and continuous awake body evidence with no other observed activity. Check the next 30 seconds after the end of speech or after the listener's decision. A recorded speech end takes precedence over an estimate. Count earlier returns prompted by other events. A physical choice needs an accepted movement, use, handoff or pickup command. Check completed work separately. The interval is an inspection window. Quiet can be entirely appropriate.

| Clip | Prompt after speaking / observable | Accepted physical choices | Prompt after listening / observable | Accepted physical choices | Cut short | Unverified |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| V70 | 48 / 59 | 15 | 1 / 1 | 1 | 0 | 12 |
| V71 | 72 / 84 | 13 | 5 / 11 | 2 | 2 | 2 |
| V72 | 40 / 52 | 3 | 2 / 6 | 0 | 3 | 3 |
| V73 | 43 / 53 | 1 | 4 / 8 | 0 | 2 | 0 |
| V74 | 66 / 72 | 6 | 2 / 5 | 1 | 2 | 0 |
| V75 | 30 / 39 | 1 | 7 / 16 | 0 | 0 | 0 |

In V75 nine intervals between successive prompts in a continuous awake span with no displayed work lasted 202–243 seconds. Four followed speech and five followed a wait. That tally omits people with no later prompt. The fixed window retained 18 occasions with no prompt in 30 seconds. Boundaries are covered by 100 tests across five tick sizes and four speech lengths, including recordings that stop at the deadline, missing frames and overlapping body records.

V76 (`63ccf9082`) uses the same clock in both drivers. A resident idle indoors can reconsider once, 12–20 seconds after speaking or pausing in response to heard words. A signal can win first. After the extra decision, conversation alone cannot keep renewing it. There is no compulsory action. The timing is an engineering hypothesis. The dinner corpus contains no hidden decision clock.

The controlled replay crossed three residents with four starting seconds, company or solitude, and nine kinds of turn. In V75 zero of 48 speaking and listening cases got a new decision within 45 seconds. In V76 all 48 did, 13–20 seconds after speaking or listening. Speaking again produced no second early decision. All 24 interruptions took priority in both builds. Neither build gave an extra prompt in the other 144 cases covering ordinary waits, requested waits, time reminders, walking, active work and combined physical action with speech.

## Six minutes with the return after talking

V76 used 89 model calls. There were 88 decisions, 63 with an action and 25 waits. No command was rejected. The recording failed the solo speech check. Among 57 normal-volume lines there were 50 with a clear listener, five with only partial reception and two unheard. All four readers in the V70 comparison preferred V70 with moderate confidence.

- **09:20** Bruno mentions his homework schedule at 09:20:15. There are 21 spoken lines, no moves and no timed task starts in this minute.
- **09:21** Diego moves from the living room toward the kitchen at 09:21:23. Alma asks whether Bruno is coming at 09:21:46, mentioning his green pencil. The child's detail stands out to all four readers.
- **09:22** At 09:22:14 Alma repeats the line. Diego's next utterance concerns flour and drawing. He does not establish whether Bruno is coming.
- **09:23** There is one decision, no speech, no movement and no observed work.
- **09:24** At 09:24:55 Bruno repeats his opening sentence after 148 seconds between speech starts across the scene.
- **09:25** Julián starts resting at 09:25:31 and switches to a book at 09:25:50. Inés goes to the kitchen and brings up lentils. The book session continues at cutoff.

Of 54 observed windows after speech, 46 had another decision and two led to an accepted physical choice. Of 19 after listening, 16 had a decision and none led to an accepted physical choice. Five more windows were cut short. The 13 decisions attributed to the new timer resulted in nine communication commands and four waits. Eleven contained the private pause cue. The two with newly delivered lines did not. A decision opportunity alone did not solve follow-through.

Across 58 spoken lines, 18 reused six words from the same person in 47 opportunities, including ten whole lines. Three repeated pairs in 19 opportunities, six matches across speakers in 40 opportunities. All 15 starts with an ongoing speech cue were long. V77 (`96f69f932`) tests a prompt change in the same constrained protocol. It places current household actions next to the decision, even on updates that omit an unchanged room. It retains the existing alternatives and checks the room, tools and movement before listing household choices.

## How much of the question reached the listener

The [question check](../packages/model/src/measure/question-access.ts) examines a question inside a longer line. Require a unique speech ID, a listener's valid receipt and a verified prompt. Keep bystanders separate. The unit is one marked clause per listener. Words are whitespace tokens containing letters or digits, matched verbatim. A question mark may also be a separate token. Track it separately. The clause starts after a sentence boundary or at an opening question mark. Loose punctuation, abbreviations, quotes and several clauses on one token limit interpretation.

In V76, Diego was in the kitchen. At 09:21:55 he received three of four words from Alma's 09:21:46 question. He waited. At 09:22:23 he received none of the four words from the repetition before speaking to her. Both cues included other words but omitted the question mark. Lucía got the first full line at 09:22:33. The ordinary question-window check correctly requires clear delivery. The new check exposes what remains inside partially heard lines. In 63 earlier recordings, 2,216 question clauses reached a directly addressed listener. Of the 119 inside partial lines, 36 were whole, 71 were fragments and 12 had no words from the question. The question mark was absent in 52.

Run `pnpm --silent eval:question-access --reserved`. Use a marked question followed in the test input by a separate nearby utterance from the same person's transcript. The latter is the preceding utterance in the source, within 12 seconds. These are planted masks. They do not label actual human hearing. Count a word as certain only when every valid alignment includes that occurrence. Over 4,032 exhaustive masks from short sequences with repeated names, the result agreed with enumeration.

| Dinner source | Pairs | Whole recovered | Ending removed, fragment recovered | Question removed, absent | Question removed, ambiguous | Wrong definite classification |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Development | 2,201 | 2,201 | 2,201 | 2,121 | 80 | 0 |
| Check | 3,008 | 3,008 | 3,008 | 2,895 | 113 | 0 |

An additional repeated-word control was ambiguous on all 5,209 pairs. The hearing model separately uses nearby voices from the last minute as a proxy for crowd noise. It previously measured two minute labels, retaining a voice for up to 119 seconds or even past midnight. `8e7665674` measures up to 60 seconds from the start and clears the history at a clock reset. The one-metre whisper tests change band after 60 seconds. Alma and Diego were in different rooms. No causal claim about their exchange follows from this boundary fix.

Continue with the [later local comparisons](interaction-endpoint.md) for the household menu, private texts, the state of the window and shared words across three speakers.
