# What the local judges could see

This continues the [local study](interaction-local.md#plan-recorded-before-the-local-comparison). All development runs here use the same scene and seed. The six minutes start at 09:20. In each comparison with V70, two readers see activity and speech. Two others see only speech. Each pair sees opposite orders. The four readings describe those particular recordings. The development seed has been used many times. Keep it out of any estimate of generalization.

## The household menu and previous decisions

V77 (`96f69f932`) places household choices alongside the decision. V78 (`72807f6b1`) restores a distinct role in the retained conversation for a person's earlier single tool calls with matching results. An attempt with a result can still have failed. Corrections inside the current turn stay beside the attempt. The hearing clock and input instrumentation also changed between these builds.

| Measure | V77 | V78 |
| --- | ---: | ---: |
| Calls / decisions | 178 / 171 | 157 / 152 |
| Unresolved decisions | 0 | 0 |
| Refused commands / explicit attempts | 5 / 175 | 1 / 155 |
| Completed / interrupted / cut off activities | 11 / 3 / 0 | 15 / 0 / 2 |
| Spoken lines / one to three words | 106 / 0 | 96 / 5 |
| Normal speech with clear, partial only, voice only or no reception | 88, 14, 1, 2 | 81, 10, 3, 2 |
| Same speaker reused six words / chances | 45 / 95 | 17 / 71 |
| Whole lines inside those matches | 16 | 3 |
| Both people repeated wording / chances | 21 / 53 | 0 / 33 |
| Reuse across speakers in the same room / chances | 18 / 83 | 6 / 53 |
| Another decision after speaking / observed windows | 94 / 96 | 83 / 95 |
| Next decision included a physical choice / same windows | 14 / 96 | 22 / 95 |
| After waiting in response to words, physical choice / observed windows | 2 / 19 | 1 / 10 |
| Other windows cut off / unverified | 4 / 8 | 0 / 4 |

Both failed the solo speech gate. One post per run is excluded from spoken totals. A line with only a voice heard can be a reasonable attempt to call into a different room. [Check listener position and word access](interaction-local.md#who-actually-heard-a-line). The physical window follows [these rules](interaction-local.md#the-next-decision-after-talking). The direct choice to act does not establish that the person did what they promised.

### Six minutes on V77

All four judges preferred V70. Three had moderate confidence and one high. They singled out Bruno telling his mother about his father's lift plan, then pouring a cup after she boiled the water in V70. The same recording includes a repeatedly promised lift and an unsupported claim about dough. In V77 the good moments included Lucía acknowledging Alma's drawing and Inés actually boiling water.

- **09:20** There are 21 lines and six successful moves. Tomás opens a window, closes it and looks outside. Bruno tries to use an object and move twice in one second while still walking. All three attempts fail.
- **09:21** There are 35 lines. Inés starts boiling water at 09:21:06. Lucía stops closing the window to look outside, then finishes closing it at 09:21:18. Diego starts closing it at 09:21:30. Vale twice tries to read an unavailable source.
- **09:22** Martín starts reading and switches to writing after seven seconds. Tomás checks the fridge. The water is ready at 09:22:36. Of 14 lines, nine start at Inés and Tomás's home.
- **09:23** The pair discuss snacks and mate. Ten of their 13 lines reuse wording. There are no new timed tasks in the six homes.
- **09:24** The same two people deliver all nine spoken lines. Seven reuse wording. Another move, no new timed task.
- **09:25** At 09:25:18 Tomás closes the same window again. Inés and Tomás both use an odd expression about making mate with their own hands. Mara and Julián resume their conversation and Julián closes a window at their home.

### Six minutes on V78

Both readers who saw activity preferred V78, one with low confidence and one with moderate confidence. Both speech readers preferred V70 with moderate confidence. They saw a useful exchange about fruit and an odd link between pencils and cooking. One reading of a kettle report as a plausible follow-up in V70 illustrates a limit of speech alone. The corresponding activity shows Tomás reading.

- **09:20** Inés and Tomás agree on the kettle. Tomás opens the window. Bruno brings up a street log. Martín immediately asks him to check it.
- **09:21** Alma connects the pencils with breakfast at 09:21:26, picks up her pencils four seconds later and starts writing a list. Diego says the same sentence at 09:21:32. Twice from the bedroom Bruno speaks to Martín. His parents hear only a voice.
- **09:22** Diego repeats a shorter version. Lucía puts a handle in the network field, so the world rejects her attempt. Vale puts tonight and after breakfast together. Diego agrees to check the fridge and Alma starts checking it three seconds later.
- **09:23** Diego starts getting a snack at 09:23:07, Alma a second later. Mara begins boiling water. Martín repeats Vale's sentence. At 09:23:53 Alma mentions bananas and apples. Diego says he will get fruit six seconds later. The recording does not establish a fruit pickup.
- **09:24** Three lines. Alma and Diego write lists, Martín starts boiling water. At 09:24:59 Diego returns to the pencil line.
- **09:25** Four lines. Lucía echoes the pencil sentence at 09:25:14. Alma starts drawing at 09:25:18. Martín starts making mate at 09:25:34. Both tasks continue at cutoff.

## Is one place driving the result?

The [speech breakdown](../packages/model/src/measure/speech-places.ts) assigns a spoken start to its recorded place, including visitors. Assign reuse to the later line, even after a move. Show every place and its count for each elapsed minute in [the timeline](interaction-study.md#inspect-one-recording). Only compare full minutes with at least two starts and no missing place. Any unclocked start makes the minute comparison unavailable. The number of residents or rooms varies between places.

In V77, Inés and Tomás spoke 51 of 106 lines. From 09:23 to 09:25 their home accounted for all 22 spoken starts, 17 with reuse. Other places still accounted for 23 of the run's 45 matches. Across 63 earlier simulations, one place accounted for all starts in 676 of 1,299 comparable minutes. In those minutes only 3 of 911 chances to repeat wording were matches. Speech in one place is common and carries no penalty.

Run `pnpm --silent eval:speech-places --reserved`. The [controls](../packages/model/scripts/interaction-controls/speech-places.ts) use the [same CHiME-6 source and split](interaction-calibration.md) and the same first-onset anchor. Assign two rooms of one invented place to each complete minute, duplicate the minute at another place, then reassign one line to a third place or remove its location. Preserve the words and speaker identities. An intervening public post is excluded.

| Source | Full minutes | Fewer than two lines | Single place, mixed and missing correctly distinguished | Eligible copies recovered |
| --- | ---: | ---: | ---: | ---: |
| Development | 1,451 | 5 | 1,446 / 1,446 | 17,585 / 17,585 |
| Check | 1,506 | 8 | 1,498 / 1,498 | 19,120 / 19,120 |

These controls test counting. They cannot say how much of a real neighborhood should be talking at once. On the 63 earlier simulations and first eight local pilots, the sums by place and minute matched overall totals for spoken starts, repeat opportunities and hits. All 7,799 lines were located.

## One window, two closures

The [fixture check](../packages/model/src/measure/fixture-changes.ts) follows an explicit open or close of the same window or cello case in one home. Require a valid timed start and matching completion, retain interruptions separately and forget the last state when an operation cannot be verified. Playing the cello or looking out is not an explicit change. An old recording might have represented an adjustment or a different physical object, so these are review cues. The check includes no inference about the position of a window when a scene starts.

Of 143 starts in 63 earlier runs, 116 had a verified completion and 27 were unverified. Of 45 comparable changes, 20 repeated the last state across nine recordings. Eleven involved windows and nine cello cases. Six involved a second person. V77 had one interruption and six verified completions. Of three comparable changes, two repeated the last state. One was Diego closing Lucía's already closed window. The other was Tomás closing his again.

In `040f61250`, completion updates the public state of the modeled fixture. Leaving the room or switching before completion preserves its last position. Immediate operations in a standalone world update it directly. In both drivers, the visible state, legal choices and actual execution agree. One person can move a window at a time. Others can still look outside or applaud. [The tests](../packages/builder/scripts/society-openings.test.ts) cover separate homes, interrupted changes, simultaneous attempts, aliases, shared use and a clock reset.

## Addressing a listener

The [earlier classifier](interaction-local.md#who-is-called) was fixed before the second reading. For V75–V78 take 154 clear, untargeted, non-passing receipts with known actors. Deduplicate identical normalized words by speaker and listener. Exclude words seen in the first 122 cases. There were 117 distinct combinations and no overlap with the first sample. Two new readers in opposite orders marked the same 23 as explicit address, with no abstentions. The earlier broad rule retrieved 16 and added six false positives. The current rule retrieved the same 16 with no false positives. The seven omissions were terms such as “love”, “sweetie” and “mate”.

This is a wording task. Two positive rows are the same line spoken by Diego in the presence of Lucía and Alma. With both hearing “sweetie” the isolated wording is compatible with either. The readings cannot establish to whom he intended to speak. Do not automatically call both listeners or equate the two rows with independent evidence.

## Three people using one sentence

Run `pnpm --silent eval:exchanges --reserved`. For [this check](../packages/model/src/measure/several-speakers.ts), three voices must share the same six consecutive normalized words. Pool different rooms within each place or dinner. Count a later line once. It has a chance when at least two other speakers there have each said at least six words in a line in the preceding 300 seconds. Each of the two must start strictly before the current line. Count a whole match only if both used the whole normalized line. Recompute after joining successive fragments from the same speaker within six seconds on the same channel. Only the original lines support hearing claims.

| Sample | Matches / chances | Whole | Joined |
| --- | ---: | ---: | ---: |
| Dinner development, 236 six-minute clips | 2 / 15,972 | 0 | 2 / 15,189 |
| Dinner check, 247 six-minute clips | 1 / 17,498 | 0 | 1 / 16,277 |
| Earlier simulations, 63 complete runs | 0 / 1,587 | 0 | 0 / 1,587 |
| V70–V78, nine six-minute pilots | 38 / 320 | 1 | 35 / 304 |

Plant a three-speaker copy at the 300-second boundary on every eligible source line. All 17,642 development and 19,166 check copies were detected. No hit when the third speaker was the first speaker, used another place, started at the second speaker's onset, or started a second late. Ordinary quotation, repairs and shared planning can also trigger the check. The two settings differ in household size, time and purpose. Repeated runs on one seed do not establish a rate for people or for another model.

In V78 the event is at 09:25:14. A 30-second comparison within one room would miss the connection to 09:21:26. Lucía got partial cues from Alma and Diego at 09:22:14 and the shorter version from Diego at 09:22:16. She heard a shared six-word ending. No verified clear receipt supplied the entire matching line. Her submitted request contained one matching six-word sequence and no full copy. The agent's words alone cannot establish where that phrase came from.

## Two more development changes

V79 (`8cf819581`) includes the window and case fix, describes boiled water once and [keeps the latest dated reminders](../packages/builder/scripts/society-recap-history.ts) across the retained history. It leaves actual decisions, tool results, direct observations and the most recent recap intact. A duplicate snapshot should not turn one commitment into four quotations. Keep ambiguous delimiters and distinct times. This is a combined intervention.

- **Approximate replay** of 692 spoken starts over V70–V78 used the recorded observations, earlier successful speech from the same person, four turns of history retaining at least three after trimming, and the maximum count of any six consecutive words from the later line. Removing duplicate reminders reduced this maximum for 125 starts. It never eliminated the last match. Cases with at least four copies fell from 106 to 88. For Bruno's 09:22:10 line in V77, 15 became 10. This reconstruction omits system content, extra memory, tool responses and provider changes. It cannot tell what the person would then have said.
- **Submitted requests** from V78 onward count contiguous phrases in the [actual messages](../packages/model/src/measure/input-wording.ts) after provider hooks. Keep only counts for matching spoken events. No saved request or added raw memory is needed. The counter does not cross message, line or ellipsis boundaries. It cannot see any further truncation at a server. In V78 all 82 eligible lines had evidence. For 25, at least one six-word sequence already appeared in the request. Seventeen had at least two copies and five at least four. Eight whole lines appeared. No strongest match involved the system message. In 80 of the 82 cases the approximate peak matched. At 09:22:16 it was zero versus one for Lucía, after a refused attempt in that turn. At 09:23:04 it was three versus four for her. The full input can include corrections. A wording match alone cannot identify a source or a reason for reuse.

V80 (`5335daa37`) uses [separate argument sets](../packages/builder/scripts/society-channels.ts) for local speech, a phone text and a network post within the same action schema. The model still has to choose the channel. It can speak without a listener. No speech is turned into a text after generation. A phone text requires a held phone and one addressee. A network post needs an accessible network. The simulated receiver may be elsewhere or have no device. The [live driver test](../packages/builder/scripts/society-phone.test.ts) exercises the same private exchange in both modes, including a decision while the sender is still typing.

For the ten seconds of indoor travel, both model menus with constrained actions now use the same blocked verb list as the actual world. A visible destination can still inform the person. Read, wait and speech remain available. The [arrival tests](../packages/builder/scripts/society-action-format.test.ts) check seconds 0, 1, 8, 9, 10 and 11 and a clock reversal. This change and channel selection both affect V80.
