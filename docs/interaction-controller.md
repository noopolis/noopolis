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

## Where did two runs first differ?

Use `pnpm --silent eval:compare LEFT_RUN RIGHT_RUN` on two sealed structured runs, optionally with `--ticks N` to compare a common prefix. Both files in each recording must pass their manifest checks including the unused tail. Require matching scene, recorded settings, background, seed, model name and time window. Compare the actual model digests and engine commits separately.

- `world.common` counts identical parsed events in order up to the first difference. `frames.common` counts the shared prefix of frame lines, ignoring line endings. `frames.different` counts all differing frames. Changes to task identifiers can change a frame even if people look the same.
- `observations` compares each person's wake time, schedule, place and room when supplied, and observation text. `actions` compares time, verb, arguments, round and success. Read these independently of the global order. An insertion can shift a whole sequence, so only the first change per person is shown. Inspect the affected rows in the original recording. Event numbers start at one and ticks start at zero.
- `sameWakeText` compares only the observation text from the open decision in that same tick. An absent or ambiguous link is unknown. Check the incomplete row counts. Equal observation text cannot establish equal history, private reasoning, available actions or final model inputs.

An independent comparison checked all frames, shared prefixes and each person's first changed tick on the three V82/V83 pairs, the 243-second V83 repeat, V83 against V84 on 01 and a file against itself. In the original seed 07 comparison two rooms completed in a different order at second 88. The first changed action occurred at 112 with different observation text. Repeating V83 alone also changed that choice. The preference on 07 describes the recordings, with weak evidence about the cause. On 01 and 06 the first changed action followed the same observation text. The earlier [controlled reconstruction](interaction-holdout.md#keep-the-read-only-choice) checked the rest of those two requests.

## Who decides where a resident goes?

An autonomous resident chooses a destination and can change it while walking. An invitation cannot move somebody else. The body settles travel, spacing, access and collisions. Other residents can follow a timetable. The view must draw the outcome of a decision. Opening a cutaway, looking at a shop window, or seeing a café customer must never assign work to an autonomous person.

At the merge with Noopolis `20420359b`, the city's packaged adapter sent only the destination of a walk. The pair going to the market arrived five 5-second steps apart, and a redirect on the stairs was refused. The local Simfile build accepts companions and redirects. Replacing the city package everywhere failed 21 checks across 13 test files including the newer crowd flows, external inputs and narrow passages.

The compiler therefore selects the walking build for generated, mind-steered pedestrian sessions without real transit, road traffic, cohorts, group flows or external inputs. Ordinary city sessions keep the upstream package. The selection travels in `live-session.json` and keys the worker, exports, recording and headless runs. The two builds share the controller. This is a compatibility limit. Coordinated walks and redirects are **not validated in a city with crowd flows**.

To rebuild the pedestrian package, compile Simfile `4d71b177` and Spawnfile `eada7080`, then from the Noopolis root run `node packages/builder/scripts/build-browser-engines.ts --walking ../simfile ../spawnfile`. Both packages declare their own versions, hashes and licenses. The default build command still targets the city package. Retire the extra build when a single source revision passes both the group and redirect checks and the city cases. The city package pins Simfile `92867c00`, which its Git remote did not serve during this check.
