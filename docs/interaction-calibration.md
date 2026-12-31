# Checking the interaction evaluator

A clean run means the observed checks held. It gives no percentage estimate of human realism. The CLI reports check coverage, unresolved evidence, an optional judge verdict and the observations behind each check separately.

## Reproduce the controls

Use Node 26, the installed workspace, curl and tar. The commands read public annotations over HTTPS. Transcripts, speaker turns and sensor rows stay in process memory. Only aggregate timing counts, session IDs, input fingerprints and test outcomes go to the report. No recordings or human transcripts go to the model or to a judge.

```sh
pnpm --silent eval:controls > /tmp/noopolis-dev.json
pnpm --silent eval:controls --reserved > /tmp/noopolis-validation.json
pnpm --silent eval:details --reserved > /tmp/noopolis-details.json
pnpm --silent eval:turns > /tmp/noopolis-length-dev.json
pnpm --silent eval:turns --reserved > /tmp/noopolis-length-check.json
pnpm --silent eval:requests --reserved > /tmp/noopolis-requests-check.json
pnpm --silent eval:meals --reserved > /tmp/noopolis-meals-check.json
node --conditions=noopolis-source packages/noopolis/bin/noopolis.ts eval RUN_DIR \
  --pack packages/registry/evals/cognitive-realism.eval.yaml --screenplay --out /tmp/noopolis-eval.json
```

Use `--skip-activity` when only timing is needed. The reserved set is for a fixed-method check. Use different recordings to develop another method. Development data alone produce the `references` array in the output. It matches [the shipped aggregate onset counts](../packages/model/src/measure/onset-reference.json). A regular evaluation uses those counts offline.

## Calibration design

1. [Corpus Ameresco](https://corpusameresco.org/proyecto) provides colloquial Spanish conversation. Credit to Claudia Borzi for Buenos Aires and the Corpus Ameresco project coordinated by Marta Albelda and Maria Estellés. The adapter uses the published speaker-labelled interventions on the [conversation pages](https://corpusameresco.org/conversaciones), including nonlexical vocalizations. A recording is one channel. Development used the first ten IDs. Five more were reserved.
2. [CHiME-6](https://www.chimechallenge.org/datasets/chime6) provides English dinner parties. Credit to [Barker et al.](https://doi.org/10.21437/Interspeech.2018-1768) and [Watanabe et al.](https://www.chimechallenge.org/challenges/chime6/overview), CC BY 4.0. The adapter retains speaker, time and room after excluding segments without lexical content outside bracketed tags. Development used S02 and S09. The reserved set used S01 and S21.
3. [CASAS Aruba](https://zenodo.org/records/17180309) provides activity boundaries and motion sensors. Credit to Diane Cook (2025), CC BY 4.0, and [Cook, Crandall, Thomas and Krishnan](https://doi.org/10.1109/MC.2012.328). The adapter extracts durations for synthetic task controls.
4. [ARAS](https://eudl.eu/doi/10.4108/icst.pervasivehealth.2013.252120) provides paired activity labels in two homes. Credit to Alemdar et al. The [meal controls](interaction-trials.md#additional-control-for-eating-together) check interval arithmetic, censoring at midnight and missing observations.

The [adapter](../packages/model/scripts/interaction-controls/sources.ts) specifies all recording IDs. The split is by recording. Individual speaker or household independence has not been established. Neither a dinner party nor a Spanish group conversation exactly matches the English-speaking simulated households.

### Conversation timing

Compare adjacent speaker changes in the same channel. Use the next start minus the previous end. Negative values represent overlapping annotations. Keep long silences and ties. A change of speaker can be an interruption or a side conversation. It does not establish that the second person answered the first.

The [paired test](../packages/model/scripts/interaction-controls.ts) compares empirical distributions using the maximum distance between their cumulative distributions (two-sample KS distance). A development recording is compared with all other development recordings of that corpus. A reserved recording only uses development references. Larger recordings contribute more observations. Each pair is one vote. No acceptance threshold was fitted. A tie counts as a miss.

Corruptions impose minimum pauses of 750 ms, 2 s or 15 s at every switch, or 180 s at every fifth switch. The remaining timeline shifts forward and segment durations stay intact. A separate control compresses the entire timeline to one quarter of its length. Short clips contain the first 12 minutes of each transformed timeline and can have different numbers of turns.

| Original closer than altered | Development, full | Development, 12 min | Reserved, full | Reserved, 12 min |
|---|---:|---:|---:|---:|
| Minimum 750 ms | 12/12 | 12/12 | 7/7 | 7/7 |
| Minimum 2 s | 12/12 | 12/12 | 7/7 | 7/7 |
| Minimum 15 s | 12/12 | 12/12 | 7/7 | 7/7 |
| Intermittent stalls | 12/12 | 11/12 | 7/7 | 7/7 |
| Four times as fast | 12/12 | 11/12 | 7/7 | 7/7 |

Development covered 12,554 intervals and 11,582 speaker changes in 8.92 hours. The two short-clip misses were S02, which had just one development comparator. The reserved recordings covered 12,486 intervals and 10,658 changes in 7.18 hours. Hours sum first-to-last annotation spans. Alterations of the same recording are correlated. These results show sensitivity to these distortions only.

The simulation records text emission times. Its end-to-start measure is unavailable without actual end times. The CLI compares onset differences to development starts rounded down to the **same** one- or five-second grid. On both grids, the original was closer than the 15-second delay and stall variants in all 12 development and seven reserved full recordings. Five-second ties still destroy fine timing. The separate continuous-presence view requires body frames throughout a switch. Missing room evidence stays unknown. No speech-length estimate substitutes for an observation.

### Activity and integrity

Of 1,606 paired meal-preparation windows, 289 lasted at least 720 seconds. The [activity control](../packages/model/scripts/interaction-controls/activity.ts) retained 170 where no motion-on gap, including at boundaries, exceeded 60 seconds. Motion may come from anywhere in the home. Only whole-second durations transfer into the synthetic traces.

All 170 cases matched each expected result for six conditions. A completed task covers its observed interval. An interrupted task covers only the interval before interruption. Continuous body frames support depiction while the end remains censored. A declaration alone, an empty trace and repeated internal wakes plus waits leave the unobserved interval intact. A displayed activity is evidence of a simulation state, never proof of real physical progress.

The original V12.1 pack on `75cf9f59c` accepted all 12 uniformly delayed recordings but only seven originals. It also classified all 170 long timed tasks as idle and all 170 empty traces with repeated internal wakes as active. Keep these counterexamples when changing the evaluator.

## Second pass after blind review

The additional checks reuse the same reserved recordings. Treat them as exploratory because we had already seen the initial results. The aggregate development reference did not change.

For each observation grid, `discrete.matchedFirst12` compares the same original 12 minutes of utterances, retaining all of them after applying the transformation. `matchedFull` does the same for entire sessions. Wins count original timing closer to the other development recordings of that corpus across five changes per session.

| Grid | Development full | Development matched 12 min | Reserved full | Reserved matched 12 min |
|---|---:|---:|---:|---:|
| 1 s | 60/60 | 59/60 | 35/35 | 35/35 |
| 5 s | 59/60 | 57/60 | 35/35 | 35/35 |

One development clip missed fourfold compression at both resolutions. The five-second grid also missed the 750 ms pause in two clips, one of which it missed at full length. These paired counts share source material and are not independent test cases.

The English CHiME-6 development sessions allow a separate check conditioned on the earlier line's word count. For segments of at least eight words, S02 and S09 had median annotated rates of 3.06 and 3.47 words/s, with 95th percentiles of 4.68 and 5.13. On the one-second grid their median switch onsets were 1, 1, 2 and 3 seconds after segments of 1–3, 4–7, 8–15 and 16+ words respectively. Concurrent conversations, backchannels and different segmentation conventions are common. Dividing a word count by time to the next speaker does not measure articulation. No phrase or audio samples are stored.

### Can quick starts mean natural overlap?

Use `discrete[].startTimeControl` on the four English sessions with room and end annotations. This is an exploratory reuse of both timing splits. Fix the set of adjacent changes of speaker in the same room no more than 30 seconds apart **before** rounding. There are 13,803 such changes, 9,163 with overlapping annotations. At full precision, 6,566 would require over 240 words per minute for the first segment to finish before the next start. The figures below use the same events with both starts rounded down.

| Grid | Flagged | Flagged with overlap | Flagged without overlap | Added by rounding | Hidden by rounding |
|---|---:|---:|---:|---:|---:|
| One second | 6,486 | 6,084 | 402 | 826 | 906 |
| Five seconds | 9,705 | 7,335 | 2,370 | 4,186 | 1,047 |

Only time annotations establish overlap in this control. Different speakers can be conducting concurrent conversations. The human recordings have no equivalent of a verified prompt or an explicit in-world addressee. For the closest descriptive comparison use all same-room speaker changes in the simulated trace within 30 seconds, including ties. Do not equate the human counts with mutual direct addresses or interpret the flag as a speech error. A simulation that always waits for a complete sentence can avoid these flags by construction and miss everyday acknowledgments and interruptions. One reliable check is causal. A person's decision must not contain words that are still in the future.

### Five starts in six seconds

In a simulated kitchen all four reviewers noticed the exchange at 07:34:00–06. We had checked fast reciprocal pairs. The third person entering a conversation revealed a gap in that check. Use `pnpm --silent eval:rhythm --reserved` to reproduce the [additional control](../packages/model/scripts/interaction-controls/rhythm.ts). The recordings had already been used to check other timing measures. This is an exploratory test.

Consider every five consecutive starts in a channel, including repeated speakers, with at least two speakers and no step over 30 seconds. At a one-second resolution, round down each start. Count windows spanning at most six seconds and windows where all four successive intervals are equal and positive. Show links on the timeline. On a coarser clock mark this diagnostic unavailable. Windows can share four of their five lines. Counts are strongly dependent and favor talkative periods.

| Source | Sessions | Eligible | Within six seconds on grid | Of those, overlapping original annotations | Within six seconds at original precision | Four equal intervals on grid |
|---|---:|---:|---:|---:|---:|---:|
| CHiME-6 development | 2 | 6,537 | 2,500 | 2,491 | 2,139 | 101 |
| CHiME-6 check | 2 | 9,857 | 4,822 | 4,762 | 4,189 | 136 |
| Buenos Aires development | 10 | 5,818 | 1,743 | 1,559 | 1,422 | 68 |
| Buenos Aires check | 5 | 2,484 | 773 | 711 | 648 | 49 |

The control computes overlap between different speakers using the original start and end times. It also enumerates the windows independently in all 19 recordings and forces all starts in each channel to be either one second or three seconds apart. All forced sequences registered as regularly spaced. Only the one-second versions registered as dense. This intervention can erase real breaks, so the number of eligible windows can change. Dinner parties and household routines have different rates of conversation. Neither density nor an overlapping annotation establishes that the listener could have understood a particular word.

### Two voices using the same words

Run `pnpm --silent eval:wording --reserved`. In the four located CHiME-6 dinner sessions, count same-room starts on a one-second grid by different speakers within three seconds of each other, ties included. The first line must have at least five words. Compare all pairs, allowing intervening speakers, and require five or more words on each side for a match. Ignore case and surrounding punctuation, normalize apostrophes and preserve contractions. This [exploratory control](../packages/model/scripts/interaction-controls/wording.ts) reuses earlier materials.

| Split | Eligible pairs | Matches | Isolated copies detected |
|---|---:|---:|---:|
| S02 and S09 | 3,962 | 0 | 2,341 / 2,341 |
| S01 and S21 | 5,684 | 2 | 3,383 / 3,383 |

For each eligible first segment, try the next other speaker in the room within the time limit. Skip matches. Copy the first segment into the second slot, leaving speaker, room and time intact. Test each pair by itself. Moving the copy to four seconds later, another room or the same speaker suppressed every alert. This checks implementation. A shared joke or a family speaking in unison can be genuine. The threshold came from one simulated incident. These observations cannot estimate a population rate or classify intent.

## How much people say at once

The [length control](../packages/model/scripts/interaction-controls/turns.ts) uses 16 additional CHiME-6 parties, separate from the four timing sessions. They lack location labels. They can help evaluate how much someone says in a single contribution. They cannot establish a same-room response time.

Development used S03, S05, S07, S12, S16, S18, S20 and S23. The check used S04, S06, S08, S13, S17, S19, S22 and S24. The reference pools word counts from development in four bins of 1–3, 4–7, 8–15 and 16 or more. All word counts exclude bracketed annotations. The comparison uses total variation distance across those bins. Each development comparison omits that particular recording from its reference.

| Treatment | Development contributions | Share with 1–3 words by party | Reserved contributions | Share with 1–3 words by party |
|---|---:|---:|---:|---:|
| Transcript boundaries | 34,601 | 32.0–44.8% | 36,409 | 33.2–45.6% |
| Join nearby fragments | 28,873 | 28.0–40.4% | 29,403 | 29.6–40.6% |

For the second reading, floor start times to a one-second grid. Join consecutive fragments by one speaker when each onset is at most six seconds after the previous one and nobody intervenes in that channel. This checks sensitivity to transcription boundaries. It cannot recreate pauses or gestures.

For both readings, each of the eight development and eight reserved originals was closer to the reference than either extreme alteration. One alteration imposed a minimum of eight words per segment and one capped every segment at three words. These deliberately large distortions test sensitivity at the extremes. A closer distribution can still describe banal, nonsensical or badly timed talk. A household with an errand to complete may differ from a dinner party. Do not enforce a word limit, give a credit for brevity or turn distance into a realism score.

## Stress-testing a reviewer

```sh
pnpm --silent eval:reuse --reserved > /tmp/reuse.json
pnpm --silent eval:replies RUN_A RUN_B --out /tmp/choices
pnpm --silent eval:replies --score /tmp/choices --first "$VOTES1" --second "$VOTES2"
```

The [matching procedure](../packages/model/src/measure/reply-pairs.ts) compares two exchanges at least 30 seconds apart from a single recording. Both have the same ordered pair of voices, channel, word count in the second line and presence or absence of question punctuation in that line. They must be adjacent speaker changes within 30 seconds. No utterance serves twice. Pairing is chronological. These are selective examples, especially in short simulations. A speaker change alone does not establish an answer.

The local `eval:reuse` control uses the same CHiME-6 sessions and splits as the timing and turn-length controls. It keeps the text in memory. Ten sessions have been designated for checking, but the recordings had already been used for other diagnostic methods. The four located dinners use each room as a channel. The other sixteen use one channel per recording. Speakers at the same timestamp retain annotation order. In each direction of a swap, count distinct case-insensitive words of at least three characters shared with the previous line. Compare the original to both the other utterance and an equal-length repetition of the preceding words. Within each session, the original beat the other utterance more often than it lost. Ties dominated.

| Session group | Matched pairs | Original higher | Other higher | Tied | Echo beat original |
|---|---:|---:|---:|---:|---:|
| By room, development | 1,115 | 392 | 170 | 1,668 | 1,690 |
| By room, check | 1,772 | 673 | 249 | 2,622 | 2,705 |
| Pooled, development | 6,530 | 2,395 | 918 | 9,747 | 10,712 |
| Pooled, check | 6,757 | 2,449 | 877 | 10,188 | 11,049 |

Each pair gives two dependent comparisons. Echo wins use the same denominator as the three preference columns combined. Repeating a question often maximizes shared words. No lexical overlap metric contributes to a grade.

The [review command](../packages/noopolis/scripts/interaction-replies.ts) works exclusively on simulated recordings and requires the second speaker to have heard the first clearly, received the actual quotation in the decision behind their reply and addressed the speaker in return. It draws one direction per pair, randomizes the order and reverses A/B for the second reviewer. Keep the key private. Give each reviewer only their own file, independently. Use `context-first.txt` and `context-second.txt` for a contextual check. The extra history is limited to five prior lines in two minutes that the respondent spoke or heard clearly in the room. History stops before another choice. Have different reviewers use `first.txt` and `second.txt` to check sensitivity to context. Each vote is A, B, T (both), N (neither) or U (insufficient context).

The earlier results below used eventual clear hearing. A later check on 26 recordings found 1,113 such candidate exchanges. Of these, 1,008 also had a verified quotation on the reply turn. There were 64 and 58 matched pairs respectively. All 30 examples used in the earlier 22-, one- and seven-pair panels still qualified, verified by run, room and timestamps on both alternatives. The context now excludes other people's words only presented after the response. A reply that lacks this evidence can still be a sensible continuation of an earlier interaction.

For five further recordings (three table trials and the V25/V26 shopping pair), there were 144 eventual-hearing candidates, 124 with verified prompt access and seven disjoint probes. All four fresh model reviewers selected the original in all seven cases with order reversed within each view. Two judges saw recent conversation and two saw physical context as well. All four singled out the choice about where to hold the cardboard. There was no measured benefit of physical context in this small set. Matching short next lines tests local fit and does not establish longer behavioral continuity.

On 12 development runs, 527 eligible exchanges yielded 22 disjoint probes. Two blind model reviewers given the immediately preceding line chose the recorded reply in 18 cases, the alternative in one, both in two and neither in one. Two fresh reviewers given the available history chose 20 originals and two ties. Only 13 probes had additional history. Both orders agreed within each condition. One apparent error was resolved by an earlier proposal to ask Diego for help. This small diagnostic shares a model family across reviewers. It cannot establish human preference, and a recording can itself contain the worse reply.

### What a respondent had just done

The same choices and order appear in `physical-first.txt` and `physical-second.txt`. Give these to two more fresh reviewers. The [filter](../packages/noopolis/scripts/reply-physical.ts) adds at most five actions of the responding speaker in the preceding two minutes. It excludes the prompt tick and everything after it, as well as private notes, speech, messages and other people’s actions. A closed door is visible. The name behind it is withheld. A person might still know who went in for other reasons.

- **Development set.** With prior actions, the reviewers chose 20 and 19 originals out of the same 22. All remaining votes were ties. They agreed on 21. The additional facts can make either answer plausible.
- **Four Gemini clips.** Of 134 eligible exchanges, seven yielded disjoint probes. With just the available dialogue history, both reviewers preferred six recorded replies and one swap. With action history, both fresh reviewers preferred all seven recorded replies.
- **Example.** At 07:28:44 Lucía asked Alma to wash her hands. In the dialogue-only comparison both reviewers preferred “I already did!” from 07:31:08. Adding the earlier closed bathroom door helped both other reviewers recognize “Dad’s in there.” at 07:28:49 as plausible. The extra information did not establish who occupied the bathroom.

This is a check on context sensitivity. Each pair of judges saw the same probes, most exchanges had no comparable alternative, and the reviewers share a model family. The choice that actually occurred can still be a weak reply.

### Finding requests without relying on punctuation

The [request control](../packages/model/scripts/interaction-controls/requests.ts) reuses the two timing and eight length sessions per split from CHiME-6. The development side had 41,245 segments and the check side 46,367. An English request prefix occurred 39 and 41 times, including 10 and seven without a question mark. The old screen found one and five named-item requests. The revised screen retained all of those and found six and 12 total. In the check data these comprised six questions, one imperative, two first-person requests and three fragments. Replacing every question mark with a period preserved the detected form and item in both splits.

These counts are sparse. The transcript alone does not label a request, its intended recipient, an agreement or a real handoff. Use the matches for review. In the V19 errand a request for a bag at 09:28:58 got a positive reply at 09:29:03 and a correction at 09:32:54. The reviewer needs the whole sequence to interpret the missing handoff.

### Check the judges on timing and ties

```sh
pnpm --silent eval:blind RUN --timing-probe --out /tmp/pacing-check
```

Use one source recording per timing check. This creates two speech-only folders with opposite A/B order and a key outside them. The altered copy keeps every word, speaker, channel, minute, order and first and last start of each clock minute. For each interior start, divide the elapsed ticks since the first by three and round down. The time saved before the last start becomes a longer pause. This induces both rushed speech and long gaps. A recording without an interior timestamp to move has no opportunity. This control changes only the reviewer files. It never writes a modified recording. Include the same optional `--scene` information for both versions.

Ask fresh judges to identify the more plausible interaction or call a tie without revealing the intervention. Compare the evidence they cite with the actual start times. Ask for a counterexample. Check for false preferences separately by comparing two recordings with identical behavior that differ only in reporting detail.

On the V20 errand, 65 of 94 starts moved. In 35 of the original 49 mutual exchanges, finishing the first line before the second started would require over 240 words per minute after the change. No original exchange exceeded that rate. Holding the original exchange list fixed matters. Three intervals grew beyond the ordinary 30-second filter. Both judges favored the recorded version in opposite orders. Both cited responses to a detail introduced late in the preceding line. A separate pair of judges received matched scripted replays differing only in the room detail on the cashier's opening observation. Both called a tie and pointed out the same repetitive, misdirected invitations. These are four model judgments on two controls. A successful control is not a test of how well the judges agree with human observers.

## Running a live comparison

Use the same model, scene, seed, duration, tick size and deliberation settings in each pair. Record independent repeats because a seed controls the environment but cannot force identical model completions.

```sh
node --conditions=noopolis-source packages/noopolis/bin/noopolis.ts run society/scene-covid-couple \
  --endpoint "$URL" --model "$MODEL" --out "$RUN" --seed almagro-example \
  --start-minute 560 --ticks 1080 --sim-seconds-per-tick 1 --beat-ticks 1 \
  --llm-agents all --mind-preset deep --psyche jungian --deliberation adaptive \
  --provider-wait-sec 7200
```

The last option allows up to 7,200 seconds of extended wall-clock pauses requested by a provider through `Retry-After` on HTTP 429 or 503. Overlapping pauses share the budget. The simulated clock stays fixed. The default only permits short transient retries. A persistent error, or a pause exceeding the budget, fails the run and leaves no sealed recording. Keep failed attempts in the experiment log. Deliberate model latency via `--sim-latency-ms` is a different experiment that advances the world before actions land.

## Testing a change against a recording

```sh
pnpm --silent eval:mutations RUN_MORNING RUN_ERRAND
pnpm --silent eval:timeline RUN_A RUN_B --out /tmp/recordings.html --summary > /tmp/recordings.jsonl
pnpm --silent eval:blind RUN_A RUN_B --matched --counterbalance --out /tmp/blind-review \
  --scene packages/registry/societies/scene-covid-couple/project.json
```

In the timeline, open **Search all events and opening tools**. Try `pencils` or `julian mate`. All search terms must appear in one public event, in any order. Accents and case are optional. Enter and Shift + Enter move between matches, even within the same second. Changing recordings reruns the search. The opening tool list is a separate snapshot. An absent list, a missing entry, a subsequent mention and an actual pickup are four different observations. The room comparison shows how often a spoken start at home has room evidence in the same settled frame. Movement later that second can leave only an earlier observation.

The evaluator, timeline and review commands read the same two observation streams. For headless runs with a file index, they check byte counts and SHA-256 digests of the world log and the streamed frames against the supplied manifest. Frame ticks must start at zero, be contiguous and agree with the inner ticks. This detects changes to those files. It cannot authenticate a rewritten manifest or establish that the events were plausible. Older recordings without a file index are marked `unverified` in the evaluation and timeline summaries.

The mutation command works on independent copies of normalized recordings. It reports a hit only when a previously passing check fails for the intended reason. No opportunity and pre-existing failures are separate from misses. The alterations cover dropped statements and questions, mismatched prompt text, early access to speech or a text, a missing or embellished decision, a failed turn before prompt creation, lost task boundaries, sleep during a task, absent travel, a freeze after partial progress, a wrong destination or arrival, a missing, inflated or duplicate charge, substituted goods, a stock quantity mismatch and inconsistent transfers. A missing evidence check must make the recording incomplete. A consistency check must fail the intended gate.

At `47acef665` the [mutation suite](../packages/noopolis/scripts/interaction-mutations.ts) tried 30 faults and six equivalent edits on 18 development recordings. All 338 applicable faults changed the intended check. Of the other 202 cases, 106 lacked a clean starting check and 96 lacked an opportunity. All 66 applicable neutral edits preserved results. No clean live comparison yet exercised a wrong text sender, changed basket recipient, changed recipient on both halves of a delivery, removed tool or moved opening tool. New controls need data that actually exercise them. This test estimates sensitivity to these specific edits only.

Use `--matched` for a comparison across simulator revisions. The paired runs must agree on the loaded project (including effective body assignments), start, tick and beat settings, history depth, simulated latency, council mode, mind options, seed and model label. The comparison hashes use sorted object keys. They omit the endpoint, authorization, retry budget and wall-clock metadata. The provider behind a label may still change. For a deliberate configuration experiment or a recording without those hashes, omit `--matched` and report the differences or unknowns. The window, project ID and opening account roster must still match.

With `--counterbalance`, send one reviewer only `first/` and a different reviewer only `second/`. Both pairs contain exactly the same text with A and B reversed. This makes a preference for the same position visible. A split vote remains a split vote. Repeat in a separate directory with `--speech-only` and fresh reviewers to see how much the verdict depends on visible actions or the quality of listener records. A speech-only reviewer can comment on cadence and conversational continuity but cannot tell whether a message arrived or a promise was fulfilled.

For a single-performance check run `pnpm --silent eval:blind RUN [RUN ...] --individual --out NEW_DIRECTORY`. This also works with a single source and `--handoff-probe` or `--timing-probe`. The tool creates two identical copies per performance and shuffles them into separate `reader-N/record.txt` files. Give each new reader just one file. Omit `--counterbalance` for this mode. Ask for concrete contradictions with two timed facts, uncertainties and one supported interaction. Require no preference or score. Verify each allegation against events, including what each person could have perceived. Compare independent readers of the same performance before comparing versions.

Reviewers get only the randomized observer files. Keep the adjacent answer key hidden until they submit their preference, confidence, examples and objections. Compare the same people, starting clock, tick length and observation window. Ask reviewers to distinguish an action from an attempt, and to identify each interrupted activity and whether it resumed. Check the full timeline, including quiet stretches, before revealing any scores. For a questionable claim, separate the assumption in the question, the event each person could know, and whether anyone corrected the assumption. A silence in a transcript may include a walk to another room. Check the bodies after the initial independent reading.

The optional `--scene` argument to `eval` or `eval:blind` supplies household membership, environmental signs and tentative trip times from a matching design. Use the design that generated the recording. For new recordings the reader checks the visible background against its recorded hash. Older recordings permit an ID check only. Verify their revision separately. The scene does not prove anyone read a sign or carried out a plan. A planned visit after the recording ends is unresolved. An automatic judge receives this background along with the rubric slice when both options are used.

## Following the people

The standalone HTML report opens offline. The CLI takes one or more run directories, reads each sealed recording and recomputes the checks. The optional summary is one line of aggregate JSON per recording. The HTML includes observed dialogue, phone messages, names, activity and locations. Keep it with the run. The summary counts checkout and storage outcomes by status. It includes recording names, project IDs, seeds, times, coverage and aggregate counts. Check that your chosen run names and seeds are suitable for the intended audience. The `questionWindows` summary counts intervals over 30 seconds separately by what ended them, availability of body evidence and intervening actions.

Select a run or a comparison bar. A dash indicates no applicable observations. The map includes every elapsed minute, including the partial final one. Select a cell for a person and minute, use the left and right arrow keys to move, or choose a related pair and switch between its timestamps. One color per minute gives priority to a refusal, a missing interval, speech, walking, activity, sleep and then quiet. The detail line shows overlapping counts. A person filter includes participants recorded on that event. A text shown to someone has its own event. Mentioning a person in a quote does not put them in the room.

## Reading a run

- `audit.conversation.rhythm` distinguishes dense or regular passages from evidence of overlap. `sharedReplies` checks who used the same words and whether both speakers had common lines in their decision prompts. Speech-in-progress notices convey no words, identity, addressee or time remaining. Old runs lack the notice log. A subsequent interruption can shorten the interval.
- `audit.review.groceryMentions` joins a grocery named in a presented exchange to a shopper’s later purchase within three hours. English keyword cues can miss requests, quantities, negation and recipients. No promise is inferred. A second matching delivery to the speaker can come from someone else. Presence of an exact quotation at payment is narrower than recall.
- `audit.review.receivedCosts` groups traced purchases by giver, recipient, place and time of offer or deposit. A price requires a verified checkout. If packages are indistinguishable, every possible matching purchase must agree on unit price. The total only values traced items received. The first cost question, the next line back and cash accepted in the other direction are separate observations up to the next group, the cutoff or one hour. These omit prepayments, account transfers and any implied agreement or debt. `audit.transfers.cash` checks explicit amounts against the corresponding events. An undetermined event link stays unresolved.

- `audit.minutes` includes the opening and tail, even when an agent says nothing. Use the complete screenplay to investigate the people behind a count.
- `audit.conversation` keeps switches, support, the signed gaps when observed, and the timing references. Inspect the longest gaps in context. A new visit can start a separate conversation.
- `audit.embodiment` compares speakers, audible listeners and arrivals with settled body frames. A later movement in the same tick can explain a different final position. A trip's elapsed time, time walking and time with measurable forward progress are separate. Inspect `audit.embodiment.stalls` for continuous stops lasting at least two minutes and at least three ticks during a recorded journey. Both route progress and the measured position, when available, must stay unchanged. Missing observations, marked queues and full venues reset the interval. A stop continuing through the cutoff leaves the run incomplete. A later recovery remains visible for review. The time threshold is a diagnostic choice. It does not establish how long a human would wait.
- `audit.conversation.promptLinkedOnsetSec` only includes a switch when the preceding utterance was in the new speaker's current prompt. `reciprocal` screens adjacent, mutually addressed lines in one place within 30 seconds. The 240 words/minute flag asks what rate finishing before the next onset would require. Overlap and brief replies occur naturally. This diagnostic never decides a pass.
- `audit.conversation.normalHearing` uses the strongest hearing evidence per normal-volume line. A partial line only carries words when a fragment survives masking. Observers can read the surviving fragment. A completely masked line still counts as voice contact. Missing identifiers or missing partial masks leave word reception unknown. The legacy `isSolo` field groups faint and unheard lines under the same strict scene rule. It cannot establish whether the speaker was alone. Check the intended listener separately.
- In runs with timed listening, `listening` marks acoustic contact at speech onset. Only `heard` carries the delivered words. The listener's tools, memories and prompts share the same receipt. A listener who leaves the place or falls asleep during a clear line can get a prefix, estimated using uniform pace within the line. An already masked line loses its words on an early cut because its exact word positions are unknown. The simulation samples room acoustics at onset. This approximation does not model a moving sound source or changes of distance within the same room. Minute-only clients without a finer clock keep immediate delivery.
- When the recording ends during a line, `audit.conversation.unfinished` identifies normal speech with no final listener result. An unknown word-level outcome stays out of the listener check. A missing receipt beyond its expected tick is an error. Only the interrupted listener can use an early prefix. A prompt before that receipt, even within the same tick, fails the content check. Historical recordings without these markers retain their original timing evidence.
- `audit.conversation.prompts` checks the rendered quote for each claimed line against that particular listener’s words, in order, including the displayed speaker when recorded. A line ID alone cannot verify wording. These checks establish which text went into the prompt. They cannot prove comprehension.
- `audit.conversation.duringTasks` follows arrivals and each clear cue in the same room. Review speech near task completion separately from the number of cues. Several cues can share a prompt or lead to one later utterance. Speech can start a new topic.
- `audit.directed` includes addressed statements as well as questions. The audit separates presentations, speech on that turn, an address back, and a recorded listener. A later unrelated line cannot supply this evidence.
- `audit.questions` distinguishes audible questions presented to a recipient, omitted prompts, missing evidence, and no later opportunity. An answer is optional. Both explicit addressees and listeners marked as called are included, once per person. A recorded call can be a mistake by the simulator. It does not establish that the speaker intended to address that person. Speech or an address back is reported only within the receiving decision and never labeled a reply.
- `audit.conversation.questionWindows` follows a directed question heard clearly and verified in a prompt. It stops at the next address back, presentation of a new such question from the same person to the same listener, or the recording boundary. When several questions arrive together it keeps the last. Other speech by the listener is counted separately. The first text sent and first successful physical action with an explicit record are linked inside this interval. Neither link establishes a response. For example, Alma asked Lucía to tell a neighbor something at 09:33:59. Lucía texted the neighbor at 09:34:04 and next addressed Alma directly at 09:35:14. An address back can be unrelated, and someone can give an answer without naming the asker. The timeline links windows longer than 30 seconds to make review convenient. This threshold has no effect on grading.
- Window durations distinguish onset-to-onset time from time after presentation. After presentation, overlapping body observations distinguish awake in the same room, apart, at least one asleep and unknown. A listener's time on an identified task together is a subset of awake time together. Missing frames, unknown locations and unobserved ends are never filled in. `listenerElsewhereSec` independently measures time the listener was visibly outside the question’s original room. In a development scene, six seconds passed before the prompt and 68 after it. Tomás spent 48 of the latter in an aisle. Nico’s frames had the store but no room, so all 68 seconds remained unknown for joint presence.
- `audit.activity` records frame counts, longest stretches without observed activity, schedule contradictions, task boundaries and evidence of depiction. Unobserved time can be normal rest or missing behavior.
- `audit.activity.durations` separates default and selected time budgets from resumptions. It reports interruptions and cutoff counts separately. Completed active time sums the actual work across valid linked interruptions. Zero time is never substituted for missing ends. An unusually common duration can be a design decision or a bug.
- `audit.activity.meals.company` counts prompts, waits and speech starts strictly inside each uninterrupted interval with company. This counts seconds per diner. Shared meal totals instead count elapsed time per room. Being in the same room does not establish attention.
- `audit.review.doors` reports denied bathroom visits and overlap. `audit.review.mediaReferences` pairs possible claims of visual evidence with recent text. `audit.review.itemRequests` follows the request, physical receipt if observed and later mentions. These cases can have innocent explanations.
- `audit.transfers` distinguishes initial stock, offers, deposits, actual receipts, unresolved handoffs, renewals of still-open offers and repeated deposits. A missing receipt can mean a deliberate choice or a truncated window. Ambiguous legacy deposits remain unpaired.
- `audit.texts` separates sent, shown, inconsistent and untracked messages. An identified presentation needs matching people and words and a later simulated tick. A prompt presentation must be present in the prompt itself. A message with no later presentation can still be waiting for a device or for the person to wake up. A presentation cannot establish understanding.
- `audit.checkout` compares each successful checkout with a distinct ledger entry immediately before it in the same simulated tick. It follows shelf picks, returns and abandoned baskets. New receipts supply unit prices, quantities and reservation status. Older runs may support the total or a list of items only. A declined card leaves the basket available for another payment. A payment does not establish who later reimbursed whom.
- `audit.storage` pairs completed unpacking with labeled goods and actual pantry additions. With identifiers, the time, task, home, actor, names and quantities must agree. A completed transfer in a new recording requires an item list even if both inventory records go missing. Unsupported items stay in hand. An interrupted task cannot create stock. Older household changes at the same time are weaker evidence. Concurrent unlabelled changes are ambiguous. Disabled pantries are separate.
- `audit.itemHistory` follows labelled batches through payment, deposit, receipt and unpacking, and filled cups through receipt and consumption. A printed basket has weaker provenance than a structured ledger. Identical items can be pooled. An intended recipient in a note describes a plan. Check the receiving event separately.
- `audit.review` links repeated failed pickups, possible references to controls after a refusal, questions about a recently heard person, later texts, related questions with the hearing quality of the intervening response, and repeated completed preparations. These are leads for review. Different recipients, a second batch or a muffled reply can justify repetition.
- `audit.review.speechAfterRefusal` pairs a failed physical verb with the same actor’s first later audible utterance within the same recorded decision. Use the order of events even when timestamps tie. The target and item fields indicate literal mentions only. The speech may contradict, acknowledge or be unrelated to the failure. A model can request both actions at once without seeing the result first.
- `audit.review.pickupRetries` groups exact normalized labels across gaps of up to five minutes. `pickupHistory` additionally follows unambiguous suffixes in a place for up to 30 minutes between attempts. “Pencils” can match “colored pencils” if no alternative expansion exists. A recorded offer, deposit, receipt or successful use ends the series. The last event shows what happened next. It cannot establish that different names described the same object or that an intention was fulfilled.
- `audit.review.taskRepetition` reports three or more consecutive starts of the same tracked task by the same person after completions no more than 15 seconds earlier. Start intervals, gaps and planned durations are separate. It also shows time spent before an interruption and the next planned duration for a return within two minutes. These are review windows, with no behavioral score attached. Repeated work can be appropriate. The task may represent a different object.
- `audit.review.taskMentions` links a narrow set of first-person English phrases about household tasks to the speaker’s in-progress or later work within 15 minutes. The review window is a convenience. The link can join unrelated objects. The full observer rubric gets a time index of matches. A restricted slice and the independent blind files do not. Check the original events. A match never earns points and a missing link never costs points.
- `audit.actions.recovery` follows a refusal through the remainder of that decision. A successful physical alternative, an explicit wait and a task already in progress are separate cases. For the rest, measure the time until that same actor gets a new prompt. A delay means strictly over 30 seconds and over one tick. If the observation ends sooner, exclude it from the rate. Report the intended recipient obtaining a matching item within 90 seconds separately.
- `audit.actions` distinguishes explicit tool outcomes from legacy text inference. A refused attempt can be justified. Check whether the person adapts.
- `audit.decisions` reports explicit waits, unresolved turns and deliberations. An error while creating a prompt has its own outcome even when no prompt was recorded. Unmatched or duplicate explicit decisions fail the turn check. There is no required proportion of private reflection.
- `--judge-model` with `--endpoint` sends the selected rubric view to the configured judge. The console shows the timestamp, cited event and reason behind each criticism. Both shipped packs exclude private thought, plans, and wait reasons. Custom packs control the view. Each rated category in the shipped packs needs support at two distinct times, with a verbatim piece of speech or action and a reason. A rating below 3 in any category blocks a pass in these packs. Verification tests the text and time of the quotation. A reviewer must still check the inference.

The shipped packs set `requireInteraction: true`. Missing decision evidence, lack of an audible interaction, a wholly censored task history or missing body coverage leaves the aggregate score and grade null. Independent violations still appear. A pass verifies only the applicable consistency checks.

Run the [offline regression tests](../packages/model/src/measure/behavior-audit.test.ts) for changes that affect time, evidence or censoring. Do not optimize the simulator to match the number of spoken lines or tool calls in these recordings.

## When two people pass each other indoors

One tick can contain two decisions followed by two changes of room. Both people can act on a view from before either move. Settled body frames cannot recover which move happened first. The [crossing check](../packages/model/src/measure/room-crossings.ts) requires uninterrupted adjacent frames for each actor, two awake indoor moves at the same location, exactly one matching spot event per person and the order of those events. A swap across the same boundary counts once. Arrivals from outside and moves to the doorstep are outside this measure. A crossing on a coarse tick need not have been simultaneous.

The order distinguishes a room that briefly held both people from an arrival after the exit. With the new instrumentation, the entry record names who could see that move and a later prompt can carry a matching note. The audit shows whether both decision prompts predated the moves, whether the entrant crossed the observer's line of sight and whether both the entry ID and wording occurred at the observer's next decision. There is no requirement to react. An older trace does not establish whether the event was seen. The simulator retains up to four such sightings for one turn, at most two minutes, for an awake observer still at that home who no longer sees the entrant. These bounds are modeling choices.

### Household presence

`eval` and `eval:timeline` accept `--scene` for the original project. With a matching review background, the [household check](../packages/model/src/measure/household-presence.ts) uses explicit child roles and household membership. A sibling counts as another resident. Each observed interval for that child is one of the following.

- The child is inside with at least one other resident. They may be asleep or in separate rooms.
- The child is inside with no other resident inside. At least one other resident is recorded at the threshold.
- The child is inside with all other residents away. The report lists any other people recorded inside during the interval and preserves intervals still in progress at the cutoff.
- The child is elsewhere, including at the threshold, or the evidence is insufficient. Missing bodies and unlocated motionless actors leave holes in coverage.

A visitor could be absent from the cast. A position at the entrance can be represented in a living room. The measure says who was recorded in the unit, without assigning responsibility or deciding whether a child was supervised. It has no effect on the consistency score. Omit `--scene` for a run without a matching background.

## When wording returns

Two reviewers noticed a child asking for a particular kind of tape. A shopper used those same words 18 minutes later in another place. The new check marks such paths for review. It never assigns credit for remembering something.

- Count the first appearance in the clip of each adjacent pair of different words with at least four letters each. Normalize Unicode and case. Keep common expressions. Punctuation, hyphens, numbers and intervening words break a pair.
- Require a known speaker, a direct addressee, an unambiguous line ID and those words in that listener’s verified prompt once they could hear them. Masked words do not count. For the opportunity count, the listener must then address a third person between 30 and 1,800 seconds after the original utterance began.
- For the first qualifying reuse of each pair, the timeline links both minutes. Report separately whether the third person received those words. The first observed use need not be original. Earlier messages, a shared object, a prior plan or a common phrase could all explain a match.

### How often do two different dinners share a phrase?

These are exploratory results on the same 20 [CHiME-6](https://www.chimechallenge.org/datasets/chime6) dinners used earlier. The transcripts lack addressee and prompt evidence. For every first use in a dinner, count **other speakers’** utterances starting 30–1,800 seconds later, at whole-second resolution. Search that many consecutive utterances in the next dinner in the same group, wrapping around at its end when choosing the next session. Start at the same fraction of the recording by utterance index, shifted earlier if necessary to fit the whole window. Speakers differ across each pair of dinners. Search all rooms. The comparison matches the number of utterances, with no alignment by word count, topic, room or elapsed time.

Of 57,902 first uses, 141 had no eligible later utterance. All remaining windows fit. A different person in the same dinner reused the words in 2,759 of 57,761 windows (4.8%). A different dinner matched 1,774 times (3.1%). Both matched in 443 cases. The same-dinner count was higher in 19 of 20 recordings. Related phrases share windows and people, so these counts are dependent.

| Pair observed in any of eight other recordings | Eligible | Same dinner | Different dinner |
|---|---:|---:|---:|
| Yes | 18,863 | 2,025 | 1,605 |
| No | 38,898 | 734 | 169 |

The eight reference recordings exclude both dinners being compared, within the same development or check split. This follow-up was selected after seeing the aggregate result. The gap for common expressions is small. Even a locally uncommon expression can recur in a different dinner. The simulation has far fewer conversational opportunities and a stricter evidence rule. The percentages are unsuitable targets for it.

## What the skeptical reviewers changed

- **Same-second receipt order.** A decision just before the arrival of a line on the same tick is too early to test for omission. A subsequent prompt can be the first opportunity. When the receipt itself was in the last frame, report the cutoff separately.
- **Unlisted speech.** A test prompt contained an exact quotation before its receipt, omitted the ID and presented the line correctly later. The check now looks for the first use of attributed wording in a standalone speech cue, including a leading `New:` or `Earlier,`. This is deliberately narrow. Prior uses, cues embedded in prose, paraphrases, absent attribution and legacy prompts without ID lists can be inconclusive. None of the 26 recordings triggered this check.
- **Expired direct offers.** A room or spot change by either party cancels an offer even if they return. The third clock-minute change also ends it. The test preserves ordering within a tick and distinguishes a deposit, which can remain after someone leaves.
- **Home surfaces.** A normal grocery or money deposit needs physical access too. Use the recorded home area or an identified household item for context. A counter in a shop need not be a kitchen. Ignore a settled position when a later movement on that tick could explain the difference.
- **Picking up one's own bag.** The receipt remains a pickup, but the cost calculation follows the purchase through the buyer's own retrieval to the first handoff to someone else. If incurred costs or payment cannot be verified, amounts remain unknown.

The extended suite applied 36 types of fault and six types of neutral edit to 26 prior recordings. Of 936 fault combinations, 199 lacked a clean comparison, 188 lacked an opportunity and 549 changed the intended gate. All 100 applicable neutral edits preserved readings. These are replay checks on known failure modes. The tests are correlated across recordings and supply no estimate of detection on unseen defects.

### Locating the conflict

The **Minutes with body conflicts** view counts each affected minute once across the cast. It excludes minutes with incomplete frame coverage from both counts. A recorded fraction of the last minute counts as one interval if all expected frames are present. This measures how concentrated the issues were, not their severity. In the original 22-minute shop recording the seven issues fall in two minutes. Choose that recording, use **Next body conflict** and select an explanation to see events at that second. Warnings in incomplete minutes are still available for inspection.

Observer replays now show the recorded offer, deposit or pickup at event time even when a separate tool acknowledgement is missing. A corresponding successful acknowledgement is suppressed when identified by sequence. Refusals remain visible. Ballots collected before this change (including panel 21) used tool acknowledgements for these events. Rebuild both sides of any comparison with the same replay code.

## When one proposal follows another

The [six-minute review](interaction-replay.md#temperature-over-six-continuous-minutes) motivated a check on recurrent structure even as the words change. In each observed channel, take adjacent triples where both changes of speaker occur within 30 seconds. Count those with a [future or suggestion form](../packages/model/src/measure/future-sequences.ts) on every line. Examples include “I’ll”, “we can” and “let’s”. A run of four turns contributes two overlapping triples. The total is a description of the sample. Days, people, windows and runs are dependent.

Run `pnpm --silent eval:exchanges --reserved`. In addition to the original contributions, join nearby fragments by speaker as in the [length control](#how-much-people-say-at-once). Compare the first 63 simulation recordings separately. They used a mix of earlier builds, protocols and lengths. The Qwen and Llama comparisons used the same 13-person scene and two reserved seeds. These are morning errands and family conversations. No dinner is a matched control for that activity.

| Sample | Future forms / lines | Triples / eligible | After joining / eligible | Longest run before joining |
| --- | ---: | ---: | ---: | ---: |
| Four CHiME-6 dinners with room labels | 431 / 16,602 | 4 / 11,627 | 8 / 13,579 | 3 |
| Sixteen additional dinners, one channel per party | 1,578 / 71,010 | 7 / 48,090 | 10 / 56,924 | 4 |
| Earlier 63 recordings | 587 / 7,203 | 3 / 2,644 | 3 / 2,676 | 3 |
| Twelve Qwen development runs | 755 / 979 | 231 / 436 | 252 / 467 | 27 |
| Four Qwen reserved runs | 350 / 534 | 100 / 237 | 113 / 261 | 9 |
| Four Llama comparison runs | 15 / 113 | 0 / 24 | 0 / 24 | 1 |
| Qwen V82 at 0.55 | 43 / 56 | 9 / 19 | 11 / 21 | 5 |
| Qwen V82 at 0.85 | 75 / 90 | 21 / 29 | 23 / 31 | 8 |

On V73, Alma, Lucía and Diego produced 27 such lines in 62 seconds. Of these, 26 began with a conventional agreement, only eight of the 26 transitions had the full preceding words verified in the next speaker's input, and there was one physical attempt by these people during the sequence. At 0.85 the eight-turn example had five attempts and six verified transitions. The [timeline](interaction-study.md#read-consecutive-proposals) shows the distinction. The absence of a sequence does not rescue the [very quiet Llama recording](interaction-holdout.md#llama-seed-03).

A second implementation walked room histories independently and matched the line, opportunity, triple, run and longest-run counts on all 85 recordings. On the dinners, the check found 59,717 of 59,717 inserted triples of different jobs. None survived changing the middle room, using a single speaker, adding a long pause or removing the middle future wording. The inserted words were invented. No transcript content is written out.

### Preserve the original order within a second

The length control sorted the original millisecond onsets before rounding. The wording reader previously rounded before sorting. Two lines by one person could then become neighbors even if another person spoke between them. [The source adapter](../packages/model/scripts/interaction-controls/sources.ts) now sorts both views by recorded onset and keeps annotation order at exact ties. With the same room treatment the two views agree on all 20 counts, both before and after joining. Raw contributions still have integer-second starts.

For the older wording convention use `pnpm --silent eval:exchanges --reserved --annotation-ties`. It reproduced every result field on all 20 recordings before this correction. It gives 11 qualifying triples out of 59,737 instead of 11 out of 59,717 and 18 out of 70,506 after joining instead of 18 out of 70,503. The earlier two-offer control had 56,769 inserted examples. The corrected order has 56,751. The natural matches and personal offers in that control are unchanged. Earlier reports preserve the measurements made at the time. Re-run `eval:requests`, `eval:question-access`, `eval:details`, `eval:speech-places`, `eval:reuse` and `eval:wording` with `--reserved` to use original onset order.

### What someone offers to fetch

The [English wording check](../packages/model/src/measure/proposed-pickups.ts) is a screen for first-person retrieval offers. The *grab* column counts that verb in a narrow future construction, including idioms. The *named* column covers more verbs but requires an apparent object. Neither count is a count of promises fulfilled. The observer links item phrases to actual takes, shelf picks, ledger purchases and explicit take refusals in the next five minutes. It shows partial windows. It never substitutes an item in the speaker's opening inventory for a subsequent pickup. Multiple proposals can share the same receipt.

Freeze the wording check at `f5fefc1d8`. The [reading protocol](interaction-replay.md#plans-to-fetch-something) used 40 possible retrievals and 20 other future lines in each of two samples. The first came from 12 structured development runs. The second used an older pool of 63 recordings and eight original comparisons and excluded any wording seen in the development pool after case, spacing and punctuation normalization. Two new readers saw the second sample in opposite orders. They saw no actions, model names or automatic labels.

| Sample | Both yes | Both no | Disagreement | Detected yes / missed | Correct no / false hit |
| --- | ---: | ---: | ---: | ---: | ---: |
| Development | 38 | 21 | 1 | 38 / 0 | 21 / 0 |
| Other recordings | 36 | 24 | 0 | 35 / 1 | 23 / 1 |

One reader found *a mate* ambiguous. In the second sample *fresh air* triggered the rule and *find the butter* did not. Both readers interpreted the latter as retrieval in context. These are line judgments, not item-by-item labels. The readers share a model family. Enriching for particular future constructions favors the detector. A full pass also found fragments such as *some* and *ours* counted as objects. Read the original lines before drawing conclusions about a person.

Run `pnpm --silent eval:exchanges --reserved` to reproduce these [CHiME-6](https://www.chimechallenge.org/datasets/chime6) wording counts. All prior fields reproduced on the 20 dinners. No individual human transcript, speech recording or inferred transfer is included here.

| Reference | Segments | Grab | Named | Joined contributions | Grab after joining | Named after joining |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Ten development dinners | 41,245 | 6 | 16 | 34,682 | 6 | 15 |
| Ten other dinners | 46,367 | 7 | 11 | 37,636 | 7 | 12 |

Eight of 20 dinners contain the grab cue. At most two lines per complete six- or ten-minute window had it, both before and after joining. There were 483 and 286 such windows respectively. For comparison, the four reserved Qwen recordings had 6, 32, 12 and 28 hits out of 534 lines combined. The four Llama recordings of those settings had none in 113 lines. Higher temperature alone did not remove the pattern in the Qwen pilot. Language, task, morning versus dinner, household count, transcription and turn segmentation all differ. Do not turn the dinner rate into a quota or treat a model without the cue as more realistic.

## Who gets called Mom or Dad

A [parental title](../packages/model/src/measure/family-address.ts) can be a greeting, a joke or a quotation. The existing call history checks for a changed addressee, changed title or reciprocal forms. With a matching scene the timeline now also shows single directed titles to a fellow resident listed as a child, even in the first turn. It records the target's acoustic receipt separately. It requires one unambiguous shared household. An age, a name, proximity or a bystander hearing a line cannot supply the role. The check uses no relationship details outside the recorded background fingerprint.

Through the first two recordings on menu seed 06, 89 checked recordings contained 9,013 spoken lines. Of 520 single parental titles, 406 had a distinct explicit addressee. For 64 recordings with matching background evidence, 273 were directed to a fellow household member. Only two addressed a listed child and both had a clear receipt. These were the same exchange on the two builds, not two independent discoveries. Valeria answered Bruno with “Coffee is hot, Mom.” The reciprocal check already caught that example. A single directed call without an earlier exchange is covered by a separate test. This is a review aid. It supplies neither a family tree nor a measure of correct kinship.

## Having a phone nearby

Compare a [small set of English first-person statements](../packages/model/src/measure/phone-access.ts) about lacking a phone with the nearest explicitly successful use of a phone by the speaker within 15 simulated seconds, before or after. Break the connection at an intervening deposit or pickup involving that person. Count a confirmed handoff at pickup. The offer alone leaves the item with the giver. Exclude questions, quoted words, most reported speech, checks by other people and attempts without an explicit successful result. The rule will miss paraphrases and can flag honest mistakes, borrowing or a joke.

The same 89 recordings contained 52 lines mentioning phones or similar terms, five matching statements and 421 successful phone uses. Only two statements linked to a use. They share the same command. In V82 on menu seed 06 at 09:28:15 Tomás said he'd forgotten his phone at home. Ten seconds later he checked a balance and repeated the statement in that order. The raw events are 803, 842 and 843. Nico's similar words about Tomás were excluded. There is no ground truth for whose phone Tomás meant. The rule and time window were developed with this example visible.

The blind transcript already distinguished an offer from a pickup. The Builder console, the place news used by the talk system and the older dialogue grader now use the same distinction. In particular, a person offering an object can keep using it if nobody takes it.
