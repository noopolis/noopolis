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

## Checking who suggested the work

The [first-person wording check](../packages/model/src/measure/first-person-reuse.ts) finds the same four normalized words immediately after “I’ll” or “I will” in another person's speech. Search the last 300 seconds within the same place, including other rooms. Both speakers must use that construction with at least four words. Count each later line once, excluding simultaneous starts. A hit is new to the later speaker if at least one matching sequence is absent from their own eligible speech in that window. Inspect each earlier source separately. Require a verified delivery of the phrase, including the first person, before the later line. Do not join partial receipts from two utterances.

Run `pnpm --silent eval:exchanges --reserved`. Pool rooms by dinner. Over the six-minute clips below, 56 development and 48 check clips offered any comparisons. The numbers of opportunities are counts of lines. The complete dinners supplied 304 and 262 examples for planting, including speech outside the complete windows. Every copy by another voice exactly five minutes later was recovered. A return by the original speaker registered as previously used. No matches on the same voice, simultaneous start, different place or one second too late.

| Sample | Eligible lines | Matches / chances | New to later speaker | New with earlier phrase shown | After joining |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dinner development, 236 clips | 294 | 0 / 91 | 0 | unknown | 0 / 98 |
| Dinner check, 247 clips | 253 | 0 / 96 | 0 | unknown | 0 / 102 |
| Earlier simulation, 63 runs | 227 | 0 / 28 | 0 | 0 | 0 / 28 |
| Local V70–V80, 11 pilots | 461 | 88 / 386 | 36 | 33 | 83 / 367 |

The local pilots repeat one scene. The dinners yield very few eligible lines. The counts describe different opportunities to review. A phrase can be a joke, prediction, coordination or reported speech. In V80, Vale's earlier first-person phrase about the market reached Bruno in full. The phrase later recurs in both their lines. Lucía’s line about dough shares wording with two earlier statements by Diego. Each was partial, with different gaps. Neither provided the whole phrase.

### Pair review before changing the check

Read just two utterances with speaker and time. Ask whether the later speaker makes a first-person commitment to the same specific job or errand as the first speaker, even if reasonable. Leave room for parallel personal plans, different duties and uncertainty. Two readers saw the pairs in opposite orders. They saw no build or match label. This asks about the wording of the pair. It cannot tell whether somebody wrongly adopted a commitment.

Of the 36 new matches on V70–V80, 35 speaker and normalized text pairs were distinct. Choose a matching earlier source with the highest Jaccard similarity of content words, then the nearest time. For each, also take the most similar unused pair from a later line without an exact match on that run. Exclude returns to a previously used match. The two readers agreed on all 47 specific jobs across the 70 pairs. They differed four times about parallel plans versus different jobs. They found a specific job in 32 of the 35 exact matches and 15 of the 35 comparison pairs. Both classified the market pair as parallel. “I'll be ready” is another counterexample. Among misses, two people offered to check the fridge or get the same ingredients using different word orders. This enriched sample cannot estimate prevalence or recall across the whole simulation.

Before the next reading, retain the four-word check and test a separate comparison of action and object. Exclude every normalized speaker pair with the same two lines from this first reading. For remaining pairs use only the development recordings, keep the readers blind to selection, count disagreements, and report how much the new check adds and where it fails. Keep the two reserved seeds out of development.

### Second check and fresh reading

`4c22133f0` adds a check for shared actions and objects beside the wording check. After the same first-person lead it requires one of a short list of verbs and a following object word. It skips a determiner, recognizes “pick up” and “check on” and accepts a second item after “and”. It does not resolve pronouns or infer that two notebooks are the same notebook. For an exposure claim require the original contiguous words from the subject through the matched item. A second, obscured clause cannot borrow evidence of hearing a different clause.

On the 70 development pairs the second check found 37 of the 47 agreed tasks and one other pair. The wording check found 32 and three other pairs. They overlapped on 27 agreed tasks. Preserve both.

For the fresh reading on the same eleven recordings, exclude any line whose normalized words appeared on either side of the first reading, regardless of speaker. Require earlier and later speakers at the same place within five minutes, eligible for at least one of the two comparisons. Keep the first pair per unique pair of normalized texts in either order, selecting matches first and ties by decreasing content-word similarity. Among the nonmatches retain pairs that do not reuse an already selected verbatim line. Multiple matches may reuse a line. This left 130 pairs with 199 distinct verbatim lines. The two new readers saw opposite orders under the original wording task. Neither knew which check selected a pair.

| Pair selection | Both readers found a specific job | Neither found one | Uncertain or split on that question |
| --- | ---: | ---: | ---: |
| Both checks | 18 | 0 | 6 |
| Same work only | 33 | 0 | 2 |
| Same first four words only | 0 | 2 | 0 |
| Neither | 0 | 67 | 2 |

Six disputed pairs referred to notebooks in different locations. Two involved getting mate. A personal drink may be independent of someone else's. Two uncertain pairs involved an unresolved pronoun. On five further pairs the readers disagreed about parallel plans versus different jobs, agreeing there was no specific switch. These pairs were enriched for matches. The readers share a model family. The results concern two lines in isolation and cannot measure how often the simulation actually lost track of responsibility.

Only five comparisons were possible in the original six-minute dinner clips, from 46 eligible development and 51 check lines. None matched. Planting a second voice on each eligible line in the complete sessions recovered all 98 copies with no matches on the four boundary controls above. Across the earlier 63 simulations there was one chance and no match. The eleven local pilots yielded 118 matches in 243 chances, with 33 new to the later speaker and 28 of those shown a complete span. Joining fragments gave 111 matches in 230 chances. No claim of a human target rate follows.

## Proposing an activity after doing it

[Plans after work](../packages/model/src/measure/plans-after-work.ts) uses a small English list of activities. The first matching personal offer or joint suggestion per spoken line counts. Look back up to 300 seconds at this place for the same speaker's latest validated completion. Require a start and an end, checking event order inside a tick. Display intervening wakes, including prompts elsewhere, and look forward 60 seconds for a new start. Keep cutoffs separate. The tests cover ten activities with two forms each. They recovered all 80 planted proposals through second 300, excluding all 20 at second 301 and all the interrupted examples.

- In the 63 earlier recordings one of 17 proposals matched. In V61 at 09:43:41 Lucía finished washing her hands. She wiped the groceries and visited Rosa. At 09:47:56 she mentioned washing again. She started 17 seconds later and finished at 09:48:43.
- In the first eleven local runs five of 46 matched. All five were in V79, after two completed fridge checks. Inés spoke after 46, 74, 133 and 192 seconds, with five, eight, twelve and sixteen intervening wakes. Diego spoke in the same second after the result appeared in his prompt. Neither went elsewhere in the intervening observations. The first three proposals each had a full 60-second window with no new matching start. The other two observations ended early. Overlapping follow-up windows are dependent.

## Local candidate decision before reading either reserved seed

Freeze `5335daa3740c5dce57ecb67dd77c1422d49d130b` (V80). Compare with `4571976aa78ba779ef91b707b3edca02bd01a02c` (V70) under the [original comparison plan](interaction-local.md#plan-recorded-before-the-local-comparison). Use the evaluator at `4c22133f0` on both sides. Keep the two views, counterbalance order in each view, retain the first sealed run of each combination and compare the full ten minutes. Use the original baseline-first order on seed 02 and candidate-first on seed 03. Neither reserved scene informed the decision. Record method changes or errors separately.

Four blind development readings favored V80 against V70. Four new readings favored V80 against V81. All eight had moderate confidence. V81 versus V70 split two and two with all four readers choosing the second file. V81 (`3e7d94f2b`) reorders the result after the reminders and retains the last two recent activity completions beside a person's earlier proposals in both decision modes. It remains a separate experiment. V80 includes the completed fixture state, dated recap, channel and travel fixes. This selection does not establish that any one of those changes helped. All twelve development builds still failed the normal-volume listener check.

Report each reserved comparison even if it reverses the development preference. Treat conflicting views, order effects, differences in total speech or task exposure and unmatched scenario opportunities as limits. No single realism grade, reweighting by the votes or tuning on these two seeds.

## Reading the last three development clips

The same evaluator reads all four recordings. A zero in the refusal count is compatible with an entirely implausible scene. A communication command counts as an attempt. The 30-second count following speech includes only observed windows. Missing or short windows are reported separately across speaking and listening.

| Observed | V70 | V79 | V80 | V81 |
| --- | ---: | ---: | ---: | ---: |
| Decisions / unresolved | 114 / 0 | 209 / 0 | 88 / 0 | 133 / 0 |
| Refused commands / explicit attempts | 5 / 120 | 0 / 211 | 0 / 92 | 0 / 137 |
| Finished / interrupted / cut off tasks | 6 / 1 / 3 | 8 / 0 / 3 | 8 / 3 / 2 | 9 / 2 / 4 |
| Spoken lines / one to three words | 79 / 1 | 143 / 3 | 56 / 0 | 88 / 0 |
| Normal speech, clear / partial only / voice only / nobody | 71 / 4 / 1 / 3 | 110 / 26 / 3 / 2 | 42 / 9 / 1 / 4 | 71 / 11 / 2 / 4 |
| Same speaker reused six words / opportunities | 16 / 64 | 41 / 127 | 9 / 40 | 26 / 75 |
| Whole lines among those hits | 4 | 15 | 3 | 6 |
| Repeated exchange / opportunities | 4 / 33 | 4 / 58 | 1 / 18 | 7 / 37 |
| First-person verb and object shared / opportunities | 2 / 9 | 19 / 46 | 4 / 9 | 2 / 25 |
| Next decision after speech included physical choice / observed | 15 / 59 | 43 / 139 | 14 / 52 | 24 / 80 |
| Cut off / unverified windows | 0 / 12 | 3 / 1 | 0 / 1 | 1 / 4 |
| Phrase present in submitted input / observed inputs | unknown | 49 / 138 | 13 / 53 | 31 / 88 |
| Whole line present / observed inputs | unknown | 24 / 138 | 3 / 53 | 8 / 88 |

The complete submitted prompt measure excludes lines under six words. All 77 eligible V70 lines lack that recording. The V79 run also included one post. None of these runs contained a private text.

### V79

All four readers preferred the V70 reference with moderate confidence. They noticed the Vale and Bruno sequence about the drawing supplies as well as Diego's fresh proposal after finishing. The same readings exposed how speech alone can suggest the kettle is on.

- **09:20** Tomás opens the window, then at 09:20:59 refers to waiting for Inés and Tomás to get ready. Vale agrees to check the street log. Twenty-two spoken starts.
- **09:21** Forty lines, including fifteen from Julián and Mara. At 09:21:16 Bruno tells his father about a notebook. His parents catch only a voice. Vale proposes getting pencils and a box.
- **09:22** Martín repeats the notebook plan eight seconds apart. Inés starts checking the fridge at 09:22:22 and finishes twenty seconds later. Nico posts at 09:22:47.
- **09:23** Vale picks up both items at 09:23:22. Inés proposes another check and closes the window Tomás opened. Her 09:23:56 sentence repeats the 09:23:28 one.
- **09:24** Diego opens a window. Lucía starts checking the fridge at 09:24:55. Inés proposes the check again at the same time in another home.
- **09:25** Alma starts checking the fridge six seconds after Lucía. Diego starts nine seconds after Alma. At 09:25:30 he receives a pantry update and a completion notice, then repeats an earlier proposal. He starts getting a snack eight seconds later.

### V80

Both panels preferred V80. The Sosas' desk activity lent substance to a long pause, but writing does not establish a finished drawing. The final 91 seconds have no new speech starts. The last beat is still occupied.

- **09:20** Bruno proposes finishing his drawing and picks up Martín's idea about lunch. Bruno starts writing at 09:20:28, Martín at 09:20:36 and Vale at 09:20:43. Both parents could see Bruno at work. All three begin with a default 180 seconds. Their body frames overlap for 165 seconds at the desk label. Desks are shared work surfaces here, with no record of seat capacity. Bruno did not have a drawing action in that first menu.
- **09:21** Alma offers to go alone and Diego accepts her earlier invitation a second later. Tomás looks outside. Lucía starts boiling water. Rosa speaks without a listener.
- **09:22** Julián reads for twenty seconds. Tomás returns to the window. Nico greets the shop. Nobody receives his greeting. Seven spoken starts across the scene.
- **09:23** Lucía finishes boiling at 09:23:03 and echoes Diego's plan about dough. Martín switches to TV at 09:23:33 with three seconds of writing left. Bruno closes a window then mentions the market to Martín.
- **09:24** Vale and Bruno speak at the same second with different timing for their plans. Martín resumes the original writing task for the three remaining seconds at 09:24:34. He looks outside. Vale starts heating food.
- **09:25** One recorded decision. Martín starts a new writing period at 09:25:07. His writing and Vale's food continue past cutoff.

### V81

Both activity readers and both speech readers picked the second file in the V70 comparison, splitting the votes evenly. All four other readers preferred V80 in the direct comparison. The V81 reminder change is in `3e7d94f2b` and was withdrawn in `03212b789`. The whole scene changes after the first different choice. No causal claim about one reminder follows.

- **09:20** The Sosas start the same three periods of desk work at the same times. Inés and Tomás account for ten of 22 spoken starts.
- **09:21** At 09:21:12 Alma ends a report with her own name. Her parents get only a voice. Lucía starts boiling at 09:21:33. Inés starts checking the fridge at 09:21:47.
- **09:22** Inés finishes at 09:22:07. The direct result is present once. A dated completion appears in her next three observations, including 09:23:10. She does not propose another check. V80 had no proposal after completion either.
- **09:23** Diego asks whether Lucía is okay at 09:23:25. She answers four seconds later. Bruno looks out the window. Alma begins repeating a promise about her drawing. Diego proposes meeting in the kitchen.
- **09:24** He repeats the kitchen farewell from the bedroom. At 09:24:33 Mara talks about waiting for Julián while he hears her clearly. Bruno returns to writing.
- **09:25** Mara uses the same wording again at 09:25:00. Alma carries the drawing line to her mother, first in the living room and then the kitchen. Counting the bedroom exchanges with her father, she uses it six times. Mara starts boiling at 09:25:41. There is no time to see the water finish.

### Controls on the selected evaluator

`eval:mutations` on the 63 earlier recordings detected all 2,162 applicable faults and preserved the readings on all 283 harmless trials. Another 847 fault trials had no clean comparison and 582 had no opportunity. Over V70–V81 it detected all 274 applicable faults and preserved 38 harmless trials. Another 184 fault trials lacked a clean comparison and 226 lacked an opportunity. Some of these local scenes never exercised payments or phone delivery. These tests check trace consistency. The independent wording, timing and pair checks above address different questions.
