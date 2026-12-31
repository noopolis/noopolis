# Checking choices in the shared simulation

The [reserved comparisons](interaction-holdout.md#action-choices-on-llama-seed-07) exposed three problems. A person could post the same payment several times in a decision. Losing the option to check a balance again sometimes led to a payment instead. An offer could concern a different object from the one just mentioned. None of these outcomes can be diagnosed from turn counts alone.

Keep the runs and transcripts local. Reproduce the command checks with [replay and observation](interaction-replay.md). View each simulated minute with the [timeline](interaction-study.md). Model labels identify local weights. The version numbers below identify experiments in this checkout.

## Did the offer concern the named item?

In **Review together** search for `named item`. Read the spoken line, compare each physical offer by that speaker at the same time and place, then check who took it. The [reader](../packages/model/src/measure/handoff-context.ts) accepts a small English vocabulary after “here’s”, “here is” or “here are” at the start of a line. An explicit recipient must be compatible with the offer. An unspecified recipient can leave several candidates. It records offer order, a whole-word comparison including simple plurals, and any verified pickup. It retains silent offers independently.

In 91 recordings, including related runs, 11 lines qualified. Five had direct offers at the same time. Four shared the item word and had verified pickups. At 09:27:44 on seed 07 in V82, Nico offered his phone to Lucía, then said he had the yerba. There was no matching pickup. An independent check against the transfer events verified the labels and all 11 timeline entries. This test was developed after seeing the phone example.

Six lines had no corresponding direct offer. A clerk can point to stock or sell goods with no handoff. A label can use a synonym or mention the same ingredient in a different product. This check cannot establish what somebody meant. It misses lists, pronouns, many compounds and other languages. Use it for review only.

As a check on coverage, run `pnpm --silent eval:requests --reserved`. The [CHiME-6 transcripts](interaction-calibration.md#calibration-design) had one hit among 41,245 development segments and one among 46,367 check segments. Both counts were unchanged after stripping common punctuation. The transcripts supply no labels for physical exchanges. This rare wording cannot estimate how often humans match words to objects.

## Who can receive money?

Use `--choices` with `pnpm eval:replay` or [`pnpm eval:observe`](interaction-replay.md#observe-choices-during-a-local-run). The [observer](../packages/noopolis/scripts/decision-offers.ts) compares the explicit phone message and transfer lists on the same request. Count each person once regardless of how many sums can be sent. Exclude phone menus without transfers. Treat open fields or unknown formats as unverified. No names or amounts enter these counts.

In the original five reconstructions there were 747 commands, of which 592 had transfer menus. Every one included all 12 other people in the phone message options. Only the first eight appeared as possible recipients of money. Four people at the end of the authored list never appeared. This is an ordering effect in the available choices. It says nothing about the model's preference.

To compare the controllers on the same past actions, retain 60 seconds each of the V79 and V80 pilots and V80 seed 03, 40 seconds of the V81 pilot and 210 seconds of the V82 warmer pilot. Longer old histories did not always reconstruct using the later controllers. For example, V80 diverged after 42 commands, V81 at event 121, and V82 before command 134. No missing response was supplied. The retained portions each reproduced all their recorded events and body frames on both builds.

| Same 1,596 events and 430 frames | V86 | V87 |
| --- | ---: | ---: |
| Recorded commands | 206 | 206 |
| Comparable transfer menus | 164 | 164 |
| Menus missing a contact | 164 | 0 |
| Contact appearances across menus | 1,968 | 1,968 |
| Missing / extra / unverified | 656 / 0 / 0 | 0 / 0 / 0 |

V87 (`992514906`) removes the limit in the shared choices. It also includes an earlier change to how a pending offer is described. For a live check compare Llama on seed 01 for six minutes and 06 for ten. Inspect the first different action and any difference in the options or observations before it. Check the recipients and prior exchanges of all payments, including those that failed. A longer menu can change unrelated decisions. Keep those effects separate from the test of reachability.

## Do identical settings reproduce the same morning?

The [planned check on Diego's empty speech attempt](interaction-replay.md#empty-speech-on-llama) ran V83 again for 243 seconds. The original and repeat share the first 86 world events and 52 frames. At second 52 two rooms completed in a different order. At 112 a private reflection preceded Tomás's choice. His observation differed and he went to the living room instead of getting a snack. The private call had no fixed sampling seed. These facts leave several possible sources of variation.

At 242 Diego's observation text agreed in both recordings, while some attached event identifiers differed. The live observer saw a zero-length speech argument on his sixteenth request. Round 17 spoke successfully. Across the repeat there were 100 body responses, 99 commands, one empty speech attempt and one other call. The planned full comparison before the request failed, so the alternate schema was never sent. The old gap remains unattributed. This repeat is a diagnostic, outside the paired votes.

**Check before further attribution.** Run two new 243-second trials on the same V83 scene, seed 07. In this separate diagnostic, serialize requests to the single local worker in issue order. Give each non-body call that lacks a seed a fixed draw based on the run seed and the non-body request number. Do not change structured body calls or return a recorded answer. Compare the entire world and every body frame, and verify the model digest. This is a controlled setting, separate from ordinary play.

On each new trial, inspect the sixteenth request of Diego if present. After sealing, submit that exact request unchanged, then twice with a one-character minimum on free speech text, then unchanged again. Keep the result status, choice type and length only. Never feed these responses into the simulation. Before considering a change, also test valid requests for unintended effects. A different nonempty result can still make less sense.

### Repeating an observation locally

Use `--serial-seeded` with [the local observer](interaction-replay.md) to run a separate diagnostic. The observer finishes reading each reply before starting the next request in issue order. Each auxiliary request advances a separate counter. A missing auxiliary seed is derived from that counter and the run seed. Existing seeds and body prompts are preserved. Missing body seeds fail the check. This is opt-in, with `serial-seeded-v1` in the manifest and the settings fingerprint. A checkout without that recording capability is rejected before the run. Ordinary observations still use normal scheduling.

In the [243-second test](#do-identical-settings-reproduce-the-same-morning) both trials matched on all 495 world events and all 243 frames, including 89 structured responses and one auxiliary call. Up to three calls were pending. The world and body logs were byte-identical. Both diverged from the original ordinary recording after 86 events and 52 frames. Only the two diagnostic trials can be compared on this basis. They used an instrumented V83 with the policy saved separately. A repeat is evidence for this setup, not a guarantee for other workers or scenes.

Both trials captured a zero-length `say` from Diego at round 16 followed by a successful command at round 17. After each recording closed, the original request gave empty text twice. Both submissions with a one-character minimum gave twelve characters with no leading or trailing whitespace. The check retained lengths and status only. This gives no evidence about the quality of the proposed line.

**Check on valid requests before adoption.** Use the same three Qwen development samples and offline replay checks as the [speech reminder comparison](interaction-replay.md#run-the-reminder-comparison). On Llama use V83 on 07 with controlled scheduling for the same 243 seconds. Collect the first six successful speech choices, six physical choices and six waits if present, in issue order within each group. Keep each complete request in memory only. Compare the original and the altered schema on each, alternating which goes first. Count eligible requests explicitly. If a control fails to reproduce, keep that result separate. Do not infer speech quality from different wording. Require identical successful choices for this narrow encoding fix. Keep wait available, handle whitespace separately and leave the voluntary retry intact.

**Result.** V79–81 supplied 54 successful Qwen choices. Repeating the original request reproduced 53 of them. Adding the minimum preserved all 53 exactly. On the other request the unmodified repeat varied and the altered version matched the recording. We exclude that case from the controlled comparison.

The controlled Llama run reproduced all 495 events and 243 frames. It contained 14 eligible speech choices, 70 physical choices and three waits. All 15 sampled controls reproduced and every altered request returned the same valid choice. Across models that gives 68 matched comparisons. These examples establish a narrow result about the encoding. They cannot show that a new conversation will be better.

The structured action schema now requires at least one character in a free, required `say.text`. It leaves optional fields, constrained choices and the wait action intact. Whitespace can still get through. Raw responses remain observable and the existing check for blank speech and retry still run.

## Where did two runs first differ?

Use `pnpm --silent eval:compare LEFT_RUN RIGHT_RUN` on two sealed structured runs, optionally with `--ticks N` to compare a common prefix. Both files in each recording must pass their manifest checks including the unused tail. Require matching scene, recorded settings, background, seed, model name and time window. Compare the actual model digests and engine commits separately.

- `world.common` counts identical parsed events in order up to the first difference. `frames.common` counts the shared prefix of frame lines, ignoring line endings. `frames.different` counts all differing frames. Changes to task identifiers can change a frame even if people look the same.
- `observations` compares each person's wake time, schedule, place and room when supplied, and observation text. `actions` compares time, verb, arguments, round and success. Read these independently of the global order. An insertion can shift a whole sequence, so only the first change per person is shown. Inspect the affected rows in the original recording. Event numbers start at one and ticks start at zero.
- `sameWakeText` compares only the observation text from the open decision in that same tick. An absent or ambiguous link is unknown. Check the incomplete row counts. Equal observation text cannot establish equal history, private reasoning, available actions or final model inputs.

An independent comparison checked all frames, shared prefixes and each person's first changed tick on the three V82/V83 pairs, the 243-second V83 repeat, V83 against V84 on 01 and a file against itself. In the original seed 07 comparison two rooms completed in a different order at second 88. The first changed action occurred at 112 with different observation text. Repeating V83 alone also changed that choice. The preference on 07 describes the recordings, with weak evidence about the cause. On 01 and 06 the first changed action followed the same observation text. The earlier [controlled reconstruction](interaction-holdout.md#keep-the-read-only-choice) checked the rest of those two requests.

## Who decides where a resident goes?

An autonomous resident chooses a destination and can change it while walking. An invitation cannot move somebody else. The body settles travel, spacing, access and collisions. Other residents can follow a timetable. The view must draw the outcome of a decision. Opening a cutaway, looking at a shop window, or seeing a café customer must never assign work to an autonomous person.

At the merge with Noopolis `20420359b`, the city's packaged adapter sent only the destination of a walk. The pair going to the market arrived five 5-second steps apart, and a redirect on the stairs was refused. The local Simfile build accepts companions and redirects. Replacing the city package everywhere failed 21 checks across 13 test files including the newer crowd flows, external inputs and narrow passages.

The compiler selects the walking build for generated, mind-steered pedestrian sessions without real transit, road traffic, cohorts, group flows or external inputs. Other sessions keep the city package. The selection travels in `live-session.json` and keys the worker, exports, recording and headless runs. The two builds share the controller.

The [city package correction](../packages/builder/scripts/forward-city-redirects.ts) forwards an explicit `replan: true` to an existing world capability. It changes only the Noopolis adapter in the pinned package. To check the build, put the original `browser-engine-payload.json` from `20420359b` in a disposable source copy, then run `node packages/builder/scripts/forward-city-redirects.ts` there. Compare the resulting file byte for byte. The command refuses other inputs. Retire it when rebuilding the city engine from source.

In Amsterdam with traffic, Anneke and Pieter left for Dam Square at step 80. Changing Anneke's route at step 90 got her back home at 103 or to work at 117. Pieter still reached the square at 127. The [city test](../packages/builder/src/simulation/scenarios/city-steered.test.ts) and [offline worker](../packages/builder/src/simulation/scenarios/steered-walk-browser.test.ts) cover the return home.

**Walking together is still limited in the city package.** When both kept going they reached the square a step apart. The recorded positions put them in encounter range for one of 46 shared walking steps, even when both named the other as a companion. Arrival times alone cannot establish a shared walk. Measure the separation in metres. One unit on this map spans 2.4 metres. Preserve the observed distance even when the walkers have the same plan.

To rebuild the pedestrian package, compile Simfile `cb479277` and Spawnfile `eada7080`. Build the model from current sources before bundling the worker. From the Noopolis root run

```sh
pnpm --filter @noopolis/model build
node packages/builder/scripts/build-browser-engines.ts --walking ../simfile ../spawnfile
git diff --exit-code -- packages/builder/src/simulation/live/browser-walking-payload.json
```

Both packages declare their own versions, hashes and licenses. The default build command still targets the city package. Retire the extra build when a single source revision passes both the group and redirect checks and the city cases. The city package pins Simfile `92867c00`, which its Git remote did not serve during this check.

### Who sets the pace?

A meeting can inform a resident of a plan. Each resident still controls whether to travel. An authored group in which one departure moves everyone is suitable only where the scenario actually delegates that decision. A person walking alone may head for the same place as a friend. They can share a pace only after each names the other in a current request. A change of destination can end the agreement.

We found a violation in our pedestrian build. With a ten-second gap and one-second samples, a request from Tomás made Lucía reach the market after 141 seconds instead of 116. Neither her request nor her destination had changed. With Simfile `cb479277`, all eight one-sided trials matched the independent routes exactly. Both directions were checked at one and five seconds with zero and ten seconds between starts. The eight independent or mutually named controls kept their original paths. The [walking tests](../packages/builder/src/simulation/live/live-steered-navigation.test.ts) include a comparison of the complete paths.

To repeat the [city experiment](../packages/builder/scripts/measure-city-walks.ts), run the command below. Optionally add city names such as `amsterdam tokyo`. It uses the compiled module on each intact map. The two residents stay home until second 120. The driver then submits a request from each with the other as a companion. Both requests must succeed. A trip is measured only while both are walking, ending at the first arrival. The [observer](../packages/model/src/measure/walking-pairs.ts) compares positions using the map scale. It counts missing coordinates separately and links to the first sample outside encounter range. The live encounter tracker supplies a separate check. At most 6.5 metres horizontally and 2.6 metres vertically counts as in range. This is a simulation convention. It cannot establish that two people heard each other.

```sh
node --conditions=noopolis-source packages/builder/scripts/measure-city-walks.ts
```

| Map | Step in seconds | Shared frames | Outside range | Longest stretch in frames | Greatest recorded gap in metres |
| --- | ---: | ---: | ---: | ---: | ---: |
| Amsterdam | 15 | 46 | 45 | 45 | 16.6 |
| Berlin | 15 | 117 | 114 | 83 | 56.3 |
| Florence | 20 | 15 | 14 | 14 | 20.0 |
| Paris | 15 | 14 | 9 | 8 | 8.9 |
| Rome | 30 | 28 | 28 | 28 | 39.4 |
| Tokyo | 20 | 36 | 25 | 12 | 167.0 |

Both people arrived on each route. An independent calculation using raw coordinates agreed on all 256 sampled frames and a repeat reproduced the six reports. Coarse observations miss events between samples. Only one route per map was checked. These results are evidence against treating two accepted requests as proof of walking together.

### Does the destination lead to the right front door?

Our first attempt to keep flats together let any occupied node within half a scene unit count as the same entrance. This made Passy and the Eiffel Tower share a node in Paris. It also made the route planner treat the whole 577-place graph as having shared spots. Even trips without any transit options went through the general search. Eight functional tests involving Paris timed out.

Upstream kept two distinct nodes, but assigned the tower's doorway to Passy and left the tower destination 67.9 scene units away. In Florence the Marchetti and Ferrari homes and Santa Croce lost their doors to stops. The two faults need separate checks.

- [Resident destinations](../packages/builder/src/simulation/live/live-goals.ts) can share an exit when the building identifier and the actual door coordinates agree. The four Almagro flats retain a common front door and separate indoor destinations.
- [Transit stops](../packages/builder/src/worlds/engines/street/layout/city-transit-lower.ts) attach to a connected public path. Exclude the final approach to a door and paths to a visitor's standing spot. Keep those paths for people visiting the place.

After `a104bab84`, the Paris and Florence morning transit checks passed with the original crowds and deadlines. Across the six maps above, all 320 compiled hubs had a public walking link. The six pair reports were unchanged. A stop beyond the mapped pedestrian network still uses a reachable access point. These checks cannot establish the accuracy of its real walking distance.

### What the city actually shows

A resident in the bedroom appeared in the breakfast feed. Another appeared on a scheduled call while busy in the kitchen. Those cases failed before `fa59c0fc3`. Scheduled meals and calls now apply only to residents controlled by the timetable. Recorded messages remain available. Where the replay lacks a phone observation it leaves the action unknown.

Two further checks failed before `744248952`. A resident who finished using the stove and inspected the fridge stayed drawn at the stove because the room was the same. A person resting on the sofa appeared to be scrolling. A new action can now replace the previous pose within a room after an active walk finishes. Resting on the sofa no longer implies using a phone.

Anneke's scripted Amsterdam test at `6bf2929e1` found the text but expired before a separate Agora post. Four simulated minutes had elapsed. Each step needs a new wake. At `ef3b71ae7` the scripted test uses the 10× clock and checks a phone in hand *during the draft*, release after delivery, Wim's chat and then the post. Both phone tests passed in the committed browser build. The event used to pose the phone carries no message text. This tests delivery and display with scripted choices.

### What a decision or a conversation means in the inspector

The model's final reply used to create an extra action. In the Qwen V85 recording on 02, 211 of 213 decisions carried either `Done.` or `stays put`. An acknowledgment could arrive several seconds before a text finished sending. At `08d4f2b75` the worker summarizes the recorded tool outcomes and sends only a real travel choice or an explicit wait through the remaining body path. Existing actions still report from the tool that performed them. A rejected choice stays visible next to a successful one. Drafting, sending, waiting, taking no action and an empty reply have different evidence. A model reply remains in its own record. A mistake in the label does not change the recorded command.

The old conversation view matched on place. Reconstructing it with place IDs, the last 120 utterances and up to 24 rows per person left 141 other-speaker rows at the end of that same recording. Only 77 had a clear receipt. Another 35 were partial, 16 were gist and 13 had no matching receipt. These are listener rows, so a single sentence can count several times. The reconstruction assumes distinct place names and excludes narration.

At `00d898e70` the personal view uses the listener's delivered words and time. A silent listener can have a conversation history. Walking away mid-sentence can leave a prefix. A narrator is labeled separately. A rule that ran before promotion retains its original source. Older saves can lack both the source and the listener records. Keep their own lines without inferring what they heard. The place transcript is still available separately.

A local replay fed the recorded speech and receipts through the display store, then compared the ordered last 24 lines per active person at each recorded tick against an independent filter on the raw events. All 16,588 comparisons agreed for V85 on 02 and V87 on 01 and 06. Reconstructing outcomes for the 486 complete decisions also agreed with the logs. This checks the display logic with archived inputs. It does not validate the hearing model against people or rerun the original decisions.

## Is earlier attention useful on seed 01?

For the [selected timing comparison](interaction-holdout.md#keep-the-read-only-choice), run the original 13 residents at one second per tick for six minutes from 09:20. Use Llama 3.2 3B with the deep mind preset, Jungian parts, adaptive deliberation, one beat per tick and four wakes of history. The seed suffix is 01. These are already studied examples.

| What happened | V84 | V85 | V86 |
| --- | ---: | ---: | ---: |
| Decisions | 99 | 128 | 107 |
| Explicit commands | 131 | 173 | 146 |
| Refused | 2 | 5 | 7 |
| Go attempts | 53 | 80 | 64 |
| Local speech commands | 8 | 7 | 4 |
| Posted personal transfers | 1 | 3 | 0 |
| Unresolved decisions | 0 | 0 | 0 |

All 450 body responses produced commands. No blank body reply or empty speech argument appeared. Each recording exercised eight of eleven checks. Shopping with limited visibility, checkout and text receipt had no evidence. V84 and V85 each failed the solo speech check. V86 passed all eight observed checks.

**V84 and V85.** Both have the same-decision payment guard. V85 also gives someone who spoke after a quick action one chance to reconsider sooner. At 09:22:45 Lucía checks her balance, sends 50 to Inés and says she is going to look out the window. V84 leaves 192 seconds of quiet after that speech through cutoff. V85 presents the next decision after 16 seconds. She heads for the kitchen, sends the same amount to Inés again 58 seconds after the first payment, then sends 50 to Tomás. The window action appeared on three later ticks, first 19 seconds after speech began. No matching task began.

Both activity readings preferred V84 with moderate confidence. Both speech readings preferred V84 with low confidence. The readers cited Vale returning to a blocked bathroom and going there 15 seconds after Bruno left. Her alternative question about a garage had little support in the scene. No audible answer resolved those exchanges. The ballot check verified 21 short excerpts across the two views and both orders. The first 401 world events and 184 frames agree. Vale's observation text and action already differ at second 181, before Lucía's new action at 184. This comparison fails the requirement for broad support and cannot isolate the effect of the clock.

**V85 and V86.** V86 restores the read-only lookup. The first 93 events and 168 frames agree. At second 165 the first different command follows identical observation text. Lucía checks again and mentions making coffee. She heads to the kitchen at 184 and has the coffee choice at 206, when she tries the bathroom instead. At 245 she begins cooking and 13 seconds later leaves for the bathroom. No coffee task begins in the remaining observation. A passing result allows that behavior.

The activity readers chose the second file in both orders. The speech readers chose the first in both orders. This gives a split on the recording in both views. Confidence ranged from low to moderate. The ballot check verified 23 excerpts. Keep the lookup accessible. Claims about better behavior need additional evidence.

### Earlier attention on Qwen, seed 02

The observer ran V85 then V84 for ten minutes using the same settings. The comparison reproduced 82 initial events and 42 frames. The first command difference came 39 seconds in, during Martín's first turn. His private deliberation had already differed. One choice mentioned breakfast and the other the workshop. Neither had received Vale's ongoing sentence yet. This is a comparison of complete runs. The new timer does not explain the first divergence.

| Observation | V84 | V85 |
| --- | ---: | ---: |
| Commands matched to responses | 209/209 | 216/216 |
| Completed decisions | 208 | 213 |
| Spoken lines | 133 | 135 |
| Later identical lines by the same speaker, case folded and trimmed | 20 | 17 |
| Tasks completed / interrupted | 17 / 8 | 21 / 2 |
| Normal speech rule | Failed | Failed |
| Earlier opportunity following quick activity and speech | None | 1 |

Each run had one extra call outside body choices. Neither had a blank reply, refusal or recorded body error. The saved choices agreed with an independent check for all 425 commands. The old transfer list still omitted four people in each of 343 comparable menus. V85 recorded one transfer of 10 from Inés to Alma. No duplicate was observed.

- Rosa checked her balance at 09:26:00 and talked about tea. In V84 she had 237 seconds of quiet from the estimated end through cutoff. In V85 the extra decision 18 seconds after the end repeated exactly the same announcement. No listener got either line, and no tea was started. A shorter wait had not helped.
- In V84 Bruno finished checking the fridge at 09:24:40 and proposed an omelette two seconds later. In V85 Lucía suggested heading to Día at 09:27:26. Alma received it two seconds later and set off at 09:27:30. Lucía proposed checking the fridge again at 09:27:43 and did not follow. Vale had a clear question from Bruno about starting to cook, then partial words about his completed homework. She repeated the same condition about homework.
- Both orders in both views favored V84 with moderate confidence, despite more interruptions and exact repeats in V84. The ballot verifier checked 35 excerpts. The strongest counterexample was Lucía copying Nico's shift complaint three seconds after hearing it. She was a customer. Keep the negatives on the preferred side.

**Withdraw the extra timer.** Neither selected seed met the [advance rule](interaction-holdout.md#next-tests-on-the-shared-controller). The change at `349c9432a` retains the existing opportunity after idle conversation and the duplicate payment guard. Long quiet periods after mixed actions remain possible.

### Could this be a response to the latest words?

Readers noticed that Alma proposed cookies and Diego added bread. At 09:28:05 in V84 he got her earlier baking question. At 09:28:06 he mentioned cookies and bread. Her suggestion of cookies reached him at 09:28:10. His prompt contained the earlier question and a cue that someone was speaking. It could support a reply to the question. It could not support a reply to the later words yet.

The [overlap check](../packages/model/src/measure/speech-overlap.ts) now links each ongoing voice at a speaking decision to the receipt by that person. It checks log order even at the same second. The timeline links the two speech starts and identifies any verified earlier line from the same source in that prompt. `continuity.ongoingVoices` counts source and listener pairs. The post-onset count is a subset of the post-prompt count. Neither proves intent.

Across 40 related recordings the check and an independent count from raw event order agreed on 441 such pairs. In 430 the words arrived after the other person had started speaking. In 192 of those the prompt already contained another line from the same speaker. Nine received voice alone, two lacked conclusive ordering. These are selected overlaps, not a rate across conversations. Repeated recordings and both models are included.

### Did a person have an opportunity to act?

The [menu report](../packages/noopolis/scripts/decision-offers.ts) now includes `offers.windows` under `eval:observe --choices` and `eval:replay --offers`. Link the unique spoken line and matching local command by its author, tick and exact words. Exclude other speakers, simultaneous requests and private channels. Inspect later commands up to the first matching start, the recording boundary or five minutes. At a matching start include only the relevant use command in that tick. Several commands on one tick count as a single tick of availability. A listed action can still fail. Menu evidence covers recorded commands only.

The [work check](../packages/model/src/measure/plan-starts.ts) counts starts, interruptions, completions and unresolved outcomes by the speaker within that window. A restart can follow an interruption. Credit each unique task identifier only with its own terminal event. Mark short windows and deferred wording separately. The timeline also includes mapped statements without any later recorded work. An announced intention can be tentative or superseded.

On the three runs above and V86 on seed 06, the sealed world and setting digests matched the saved observation reports. An independent check of the recorded menus and events confirmed the positive matches and timings across 638 commands. The four complete offline reconstructions stopped at a request the body-only replay could not supply. These observations do not establish byte-for-byte replay. The second seed supplied no mapped plans in this build.

### Did the body really move?

- A count over 32 sealed recordings matched all 1,169 accepted go or leave commands and three extra movements within a single decision and tick. Each went to a kitchen table and then to a different room. Other arrivals at a named spot led to seven spoken lines and twelve successful uses in the same tick. Keep those possible. The shared controller now withholds a second movement in that instant. A refusal or companion wait does not consume the move.
- A requested trip can spend time waiting for another person or be refused by the world. Record submission and result separately. The [trip check](../packages/model/src/measure/trip-results.ts) links one request to one answer per person and session. A confirmed walk can start a travel interval. Boarding, refusal, missing evidence and a new invitation cannot establish departure. Older captures only have the earlier go marker. Confirm arrival independently.
- The city's actual redirect refusal carried `accepted: false` and `already_travelling`. A log reader had only looked for a status string. The shared controller now sees the refusal and can reconsider at the next opportunity. Denial leaves the previous route intact. The headless observer also uses the same sleep signal as the body recorder for encounters, including naps and wakefulness during scheduled sleep.

### How many possible plans does the reader understand?

Run `pnpm --silent eval:plans --reserved` for aggregate counts on the [CHiME-6 splits](interaction-calibration.md#calibration-design). The same `planCoverage` counts appear in the timeline summary for local speech. Count each line once per column. A broad first-person form includes quoted speech, questions and negation. The narrower rule takes the first qualifying clause. Mapping requires a specific match to a tracked task.

| Ten dinners each | Segments | Broad form | Possible plan | Mapped | Immediate | Deferred | Additional possible with “gonna” |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Development | 41,245 | 669 | 250 | 1 | 3 | 33 | 93 |
| Check | 46,367 | 767 | 297 | 1 | 3 | 38 | 153 |

Expanding “I'm gonna” and “I am gonna” added zero mapped lines. Joining consecutive segments by one speaker in one known room up to six seconds apart changed the possible counts from 50 to 49 and 36 to 36 in the four located dinners. All four had zero mapped lines either way. Keep the informal expansion as a sensitivity check.

These are reused samples of English dinner conversation. They lack labels for intended work and physical completion. The counts expose a narrow task vocabulary and give no success rate for real or simulated promises. Keep the unmapped lines visible for human review.

### Does the room support what was said?

The ten-minute seed 06 comparison ran V86 and then V85. V85 recorded 224 commands in 171 decisions, 11 balance checks, four transfers, 16 spoken lines and one attempt to text. V86 recorded 188 commands in 142 decisions, 15 checks, zero transfers, ten spoken lines and one attempt to text. Neither had a missing command or a blank response. Both had two refused uses and a solo greeting at 09:23:22. In 163 and 148 comparable menus, respectively, every transfer list excluded four contacts.

The first 146 events and 70 frames agree. After Inés checks her balance at 09:21:10, the next action on the same observation is either a transfer of 50 to Alma (V85) or another lookup (V86). Rosa sends 50 each to Alma and Diego at 09:28:53 in V85. Nico sends 50 to Mara at 09:29:49. The controller cannot infer why. Keep repeated lookups available and prevent duplicate posting to the same recipient within one decision.

Both activity readers preferred V86 with moderate confidence. Both speech readers preferred V85 with low to moderate confidence, linking Diego's breakfast announcement to Lucía's offer nearly eight minutes earlier. The ballot checker verified 33 excerpts. The observed activity complicates that reading.

- **09:29:17 in V85.** Alma had stopped heating food after 27 seconds and cooking after two. Lucía was 12 seconds into a 180-second cook when Diego announced breakfast. His same-tick observation included her task ID and remaining time. She left two seconds later. The record doesn't establish the starting stock of prepared food.
- **09:29:37 in V85.** Lucía said she was going home from her own living room. Her next planned trip was to the market.
- **09:28:12 and 09:28:54 in V86.** Inés said she would call Mara twice. Only text is supported for remote conversation. Keep these lines visible even though the plan reader lacks a task match.

In **Review together** search for `ready` and `heading home`. The [reader](../packages/model/src/measure/situation-claims.ts) checks explicit English phrasing. Inspect prior preparations in the same place over at most 15 minutes, the latest prepared balance less explicit reservations, and which work was shown at that decision. A missing balance is unknown. The registered home comes from the matched scene. Someone could have another home or be describing a later leg.

Across 34 related structured recordings through V86 there were 1,916 lines of local speech. Each of the two new cues found only its motivating example. Of 751 possible plans only 69 mapped to a tracked task. These recordings overlap and include earlier controller designs. Use this pass to check the new readers, never as an independent validation of realism.

### When nobody is visible, who actually hears?

A speaker may be told nobody awake is visible within normal speaking range. A person through a doorway can still catch words. Use `continuity.speakerRange` in [the timeline summary](interaction-study.md) to compare the final orientation shown on the speaker's decision tick with the strongest recorded hearing for each normal-volume line. A missing orientation is unknown. Review the separate unfinished count before drawing conclusions. The original gate stays unchanged.

| What the prompt listed | Clear | Partial only | Voice alone | No listener |
| --- | ---: | ---: | ---: | ---: |
| At least one person | 960 | 9 | 0 | 0 |
| Nobody in sight within range | 1 | 166 | 24 | 47 |
| Unavailable | 587 | 80 | 12 | 27 |

A second pass over the source wakes agreed with these counts on 35 related recordings through V87 seed 06. Thirteen receipts were still pending. In 167 of 238 resolved cases where the speaker saw nobody in range, someone caught words. All 167 occurred at homes. Blocking speech whenever this message appears would prevent many cross-room exchanges. Among the 47 unheard lines, 22 were Rosa at home, 17 Nico at the market and eight Elena at the health post. Read the actual line before interpreting self-talk or an attempt to get someone's attention.

### When the words name a different listener

A person can say two names without selecting either in the action. Compare `continuity.addressedPlaces` for explicit recipients and `continuity.names.spokenOnly` for additional names in possible calls. In [the timeline](interaction-study.md), select **Spoken name at another place**. The fraction counts people per line with stable locations. Two people greeted in one line count twice. The same person named twice in that line counts once. Exclude the speaker, the selected recipient, ambiguous names, duplicate line identifiers and cases without a stable location. The summary also reports uncertain locations. Hearing and location are separate observations.

The [reader](../packages/model/src/measure/named-listeners.ts) uses public first names from the recording and plain participant identifiers. It recognizes a narrow set of English and Spanish greetings, including two names joined by “and” or “y”. A report can still look like a call. It cannot resolve arbitrary nicknames, all languages or a person's intention. Search **Review together** for `named` to inspect possible calls without words reaching the listener.

On 47 overlapping local recordings through the first speech experiment, 2,700 spoken lines yielded 331 possible additional listeners. Locations were stable in 310 cases. Four were elsewhere and none received words. In one case a bystander received a fragment. An independent read of the three frames around onset and the receipt events agreed on all 331 locations and all known word outcomes. Only two lines used the paired greeting form. Both people heard Diego's greeting at home. Neither heard Nico's from the shop. The latter example motivated the change. This is a review aid with very limited evidence about recall.

### All contacts visible on Llama, seed 06

V87 restored all 12 transfer contacts on 158 of 158 comparable menus. V86 omitted four on 148 of 148. The saved choices matched both recordings, including 387 commands in total. Neither recording showed a phone transfer attempt. At 09:27:46 Tomás offered Inés physical cash in V87. She took it two seconds later. Count that separately from a phone payment.

The first 96 events and 46 frames agree. At 09:20:46 Alma's and Julián's actions were recorded in opposite orders in separate homes. At 09:22:00 Tomás updated his plan in V86 before choosing a coat. In V87 his prompt still had the original plan, and he got a snack. The new option list alone cannot explain the subsequent differences. Both runs had ten lines of local speech. Both failed the word-level check when Nico greeted the empty checkout at 09:23:22.

Both activity readers and both speech readers preferred V86. Three reported low confidence and one moderate. The ballot check verified 22 excerpts. In V86 Tomás read for three minutes before leaving. In V87 he checked the fridge three times in a row, then twice more after leaving the kitchen and returning. Alma asked about dinner at 09:29:32. More complete options restored access with no evidence of improved realism in this pair.

### What changed between attempts?

In the same 35 recordings the first decision after each of 53 completed fridge checks showed the available portion counts. Of nine consecutive same-person checks in the same kitchen completed within three minutes of each other, eight showed the same counts and one changed. Two started at the instant the preceding check ended. Both were Tomás in V87. The [inspection reader](../packages/model/src/measure/task-repetition.ts) ignores intervening status lines and reports an unknown result for missing or ambiguous notices. It cannot see why a resident looked again or what was inside each package.

After an unheard normal-volume line, the same speaker started another local line within three minutes in 15 cases. Ten of these also went unheard. Six had the same exact words and all six went unheard. All six came from Rosa in earlier versions. A separate pass using unprocessed task, decision and listening records agreed on these counts. The overlaps across recordings prevent interpreting them as independent people. Review self-talk and repeated checks in context. Leave repeat options available.

### All contacts visible on Llama, seed 01

V86 and V87 agreed through the first 209 events and 92 body frames. At second 92 Inés and Alma acted in a different order. At second 181 Vale first received a different observation and chose differently. She waited in V86. In V87 she asked Martín about a hinge from the bedroom. He heard her voice with no intelligible words. Counting the absence of a reply against him would be misleading.

The saved menus and observations matched all 300 commands. V86 hid four people on all 107 comparable menus. V87 listed all 12 other residents on all 117. Neither side tried a phone transfer. In V87 Martín set down 600 pesos at 09:24:02. Vale picked up the same deposit 47 seconds later. The transfer identifier confirms the money changed hands. It gives no evidence of an agreement to run an errand.

Both activity readers gave V87 a slight edge. One speech reader agreed with low confidence and the other tied them with moderate confidence. The ballot check verified 19 excerpts. V86 had four spoken lines and seven refusals in 146 commands. V87 had five spoken lines and five refusals in 154 commands, with a flag for speaking alone. Neither run had blank responses or a body error. Both were quiet for 141 seconds, and Lucía never started the coffee she mentioned despite having an option to do so. Together with seed 06 this supports keeping access to the full contact list on functional grounds. The reviews do not establish a gain in conversation quality.

### Did the recipient have a chance to respond?

At 09:25:42 on V86, Diego held out his phone to Alma and immediately put it down. One second later she picked it up from the surface, offered it back and set it down in one decision. Both offers disappeared before the other person's next wake. Diego next acted three seconds later. A check of pickups alone missed the two vanished offers.

The [offer check](../packages/model/src/measure/offer-window.ts) follows the same object, each actor's open decision and the order of events at one instant. A later decision at the same time is separate. A completed receipt ends the check. A wake only establishes that the recipient had a chance to decide. Missing boundaries stay unscored, and identical labels alone cannot identify a particular object.

An independent pass through 36 archived world logs agreed on all 22 withdrawals in 110 direct offers. Eleven were deposits of the same identified object and eleven were departures. No recipient woke between the offer and the withdrawal. Three other deposits had ambiguous identity. The giver also spoke later after 30 of the 110 offers and made a different offer in 20. These are selected development runs with repeated scenes, so the counts are useful for finding failures but do not estimate how often people behave this way.

The shared controller restricts immediate movement and deposits by a giver with an outstanding offer. It still permits speech, setting down a spare quantity and changing plans on the next decision. It cannot make someone accept an offer or guarantee they wake before the giver acts again.

### How much conversation begins in a room assigned by the clock?

The starting position is a scenario assumption. Before 08:30 an awake resident at home with no prior spot starts in the bedroom. From 08:30 the fallback is the living room. At 09:20 all eight household pairs started together in 36 development recordings, including one studio with several zones. The 288 pair observations include repeated scenarios.

The [household check](../packages/model/src/measure/household-presence.ts) follows each pair until the first change of room, separation, sleep, observation gap or cutoff. A return to the same room is a later visit. Count a spoken start for each co-resident listener in the same observed room, excluding the entry and exit ticks. A clear receipt means the listener heard the words. It does not establish attention or a wish to reply. An independent scan of raw frames and hearing events agreed for every recording on durations, visits, lines and clear receipts.

| First minute, 18 runs each | Seconds together from opening | Seconds together later | Clear receipts from opening | Clear receipts later |
| --- | ---: | ---: | ---: | ---: |
| Qwen 2.5 3B | 7,539 | 193 | 485 | 10 |
| Llama 3.2 3B | 5,817 | 885 | 7 | 11 |

Pooling both models would hide how little early speech Llama had. Across the full recordings the respective clear receipts were 1,331 and 396 on Qwen, 33 and 124 on Llama. Settings, run lengths, seeds and builds differ. This is a check on opportunities. It does not measure the causal effect of a room or a model. Keep the comparison scene fixed and report the opening separately.

A separate test at `3bb9bfd39` put Lucía in the bathroom while Alma was in the bedroom with Diego. When he woke, both received a high-priority signal despite the closed room. The sleep bridge now checks the world's visibility rule. It still signals Alma. Speech, alarms and other audible events retain their separate paths.

### Would a shorter reminder change what the person does?

We ran the [prespecified comparison](interaction-replay.md#does-repeating-ones-own-speech-in-a-reminder-affect-the-next-decision) for 54 choices on Qwen at 0.55. The original requests reproduced all 54 choices. Removing one to three redundant reminders changed 46 requests. All eight untouched requests gave the same response. In all, 21 answers stayed the same. All were valid.

| Sample | Conditions | Speech | Repeated speech | Exact repeats | Physical actions | Waits |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| V79–81, 54 decisions | Original | 36 | 18 | 7 | 12 | 6 |
| | Shorter | 36 | 15 | 4 | 10 | 8 |
| V82, 18 decisions | Original | 12 | 6 | 2 | 4 | 2 |
| | Shorter | 12 | 2 | 1 | 2 | 4 |

Of the 33 different decisions, two blind readers preferred the shorter request 19 to 10 and 15 to 13. They agreed on 15 shorter and ten original decisions, three ties and one unclear case, with four disagreements. Three walks became waits and one became speech. Two waits became actions. In one case Mara had offered to get bread. The original decision took her into the kitchen. In the alternative she waited. Several other waits suited the preceding discussion.

The loss of activity warranted a separate check. At 0.85 on V82, all 18 original choices reproduced, 16 requests changed and 12 answers differed. The readers split five to five and four to six on the shorter version. They agreed on four shorter and five original decisions, a tie and an unclear case. They disagreed once. **Keep the original reminders.** The second sample failed the preference test and lost another two physical choices. The rows describe selected decisions, including deliberate oversampling of repetitions. They do not estimate the rate of repetition in a household.

### Was the person on the bed?

One reader wondered why Bruno could get up after walking into the bedroom. The world cleared the sitting flag when people walked in. The city seated them on the bed automatically. A timed rest skipped the posture change and an instant rise could leave a resident seated. The same option was offered either way.

[The new check](../packages/model/src/measure/bed-rises.ts) follows successful bed uses, room entries and waking in event order. It preserves evidence across unrelated conversation, drawing and the end of a rest. A new session, a move away or a new arrival clears that history. An initial bedroom assignment without evidence of a seat is inconclusive. The timeline links the two events for inspection.

Across the 40 earlier recordings, the check located all ten accepted rises found by reading the raw logs. Eight followed walks without recorded rest. Two had evidence of a prior rest. Those two showed Valeria drawing after lying down in related recordings. The ten are occurrences, including overlapping runs. They are not independent observations.

The shared menu and execution path now require resting on the bed or having woken there. Standing up removes the option. The city preserves the edge of the bed for waking and finished rests. A person walking into the room stands on the floor. Someone lying down awake can still speak. Scripted residents retain their household routine.

## Next check on the integrated engine

Reserve `almagro-local-check-08` for Llama 3.2 3B and `almagro-local-check-09` for Qwen 2.5 3B. None of the earlier runs in this study use these seeds. Freeze a single candidate after the development decisions on timing, speech reminders and empty responses. Compare the entire candidate with V83 (`fbdbfa1b7`), which predates the payment correction, full contact list and city merge. This compares two builds. It cannot isolate a particular change.

- Follow the [local setup](interaction-local.md#plan-recorded-before-the-local-comparison) for 600 seconds per side on the same 13-person scene, with the ordinary request scheduling and the saved action menus. Run V83 first on 08 and the candidate first on 09. Keep each first sealed recording. Log incomplete attempts separately. Do not change either build, the review questions or the selection rule after seeing either seed.
- Compare all frames and observations through the first changed decision. Check response coverage and refusals, ledger effects, movement, offers, wake opportunities, words heard, repeated lines, speech during other activities, arrivals and completions. Trace the strongest counterexample to each favorable reading. A missing opportunity is untested. An activity open at cutoff is unresolved.
- Use two blind readings in opposite orders for the minute-by-minute activity and another two for speech alone. Verify cited lines and inspect all ten minutes on both sides. Require support in both activity orders on both models without a clear speech regression before claiming a broader gain in believable behavior. A reproducible correction to custody, movement or a display can stand on its own even with mixed preferences. No percentage of human realism follows from these clips.

The [integrated results](interaction-integrated.md) give both pairs, the blind judgments and a check on whether an apparent answer was possible.

## Separate speech and phone choices

This is a development comparison. The first held-out pair exposed a problem with treating the address book as the list of people in earshot. Keep the integrated comparison on its original builds. Evaluate the new behavior separately against `789d195fb` on the same 13-person fixture. Do not use either held-out seed for tuning.

- Run 360 seconds per side with serial seeded requests. Use Qwen 2.5 3B on development seed 02 with the control first. Use Llama 3.2 3B on development seed 06 with the change first. Keep the first complete recording on each side. Compare prompts through the first change and report every request, rejection and empty output.
- Check normal speech, whispers and shouts separately. Inspect every directed line to somebody at another place, speech with no word-level listener, actual replies, texts, payments, private acts, quiet stretches and repeated lines. Confirm that any resident can still speak to the room, explicitly call out, answer a recognized recent voice, or reach any contact by phone when they have access.
- Check both orders of each blind activity and speech comparison. A fall in distant targets alone is not evidence of better behavior. Watch for extra shouting, aimless monologues, substitutions by text, gratuitous payment or loss of ordinary conversation. Retain the change only if the examples support it without a clear new failure. Missing opportunities remain untested.

### Remove the restricted speech menu

V90 (`789d195fb`) kept private channels and speaking aloud as separate actions. V91 (`0c41b43f8`) also restricted the spoken recipient to visible people or recent recognizable local voices and added a separate way to shout to an unseen person. A name could always be spoken in free text. The test followed the plan above. The first changed decisions had matching observation text at second 10 on 02 and second 28 on 06. The offered actions already differed. It is not possible to attribute a particular later sentence to the menu.

| Six minutes | 02 Qwen V90 | 02 Qwen V91 | 06 Llama V90 | 06 Llama V91 |
| --- | ---: | ---: | ---: | ---: |
| Matched commands / other calls | 130 / 1 | 130 / 2 | 116 / 1 | 142 / 1 |
| Decisions / rejected commands | 130 / 0 | 129 / 0 | 84 / 1 | 99 / 1 |
| Audible lines / addressed | 88 / 9 | 88 / 62 | 3 / 1 | 13 / 10 |
| Explicit recipient elsewhere / uncertain | 2 / 1 | 0 / 2 | 0 / 0 | 3 / 0 |
| Shouts / whispers | 0 / 0 | 0 / 0 | 0 / 0 | 4 / 0 |
| Changes of speaker linked by hearing | 45 | 56 | 0 | 2 |
| Finished / interrupted / open activities | 11 / 4 / 0 | 8 / 1 / 1 | 14 / 7 / 8 | 20 / 5 / 3 |

All four recordings contained 360 frames. Every command had a tool response. There were no failed requests, blank responses, empty speech commands, phone drafts, sent texts or payments. Every one of the 396 comparable transfer menus contained all twelve other contacts. Both refusals on 06 concerned food portions. The recording ends during some lines, so a pending receipt is unresolved.

On 02 the median gap between linked starts fell from five seconds to three. In V90 Tomás opened the window 17 seconds after Inés requested air. In V91 one minute had just one spoken line and the last had 33. At 09:22:16 Nico greeted two people by name while alone at the checkout. Neither had been selected as the recipient. The [extra name check](#when-the-words-name-a-different-listener) found both. Removing distant recipients from the menu could not prevent the words.

On 06 three of the four shouts in V91 went to another building. None of those three reached the named person. In two cases another person received words. Diego and Lucía said the same question about Ramón and pizza five times between 09:23:25 and 09:25:31. At 09:24:12 and 09:24:13 Bruno attempted four pickups and two balance checks. Count the underlying effects separately from what the activity view showed. V90 had little speech. Alma returned to her drawing after reading.

Both blind activity orders and both speech orders favored V90 on each model. Confidence was high for the Llama activity readers and moderate in the other six readings. The verified quotations concern two short development comparisons with related judges. Restore the V90 menu. Keep the checks for real locations, hearing and names without a selected recipient. The later changes to attention on foot and recording were outside these builds.
