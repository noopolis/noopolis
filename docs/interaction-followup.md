# Testing what the people notice and choose

This continues the [validation trials](interaction-validation.md). Settings and recordings without changes are described there. A detected behavior can be worth examining even if it is entirely reasonable. The controls test whether the instruments can tell specific cases apart.

## Before and after breakfast with Mara and Julián

The [first planned couple comparison](interaction-validation.md#following-mara-and-julián-in-new-runs) ran from 07:51 to 08:26, on `almagro-partners-13`. Each side recorded all 2,100 seconds. In the original one body conflict involved Inés. V39 had zero and 73 verified displays of heard speech for the cast. The old prompts lacked the identifiers necessary for the second check.

| What was observable | Original | V39 |
|---|---:|---:|
| Awake together in one room at home | 1,120 s | 1,330 s |
| Both showing an activity in that room | 256 s | 813 s |
| One showing an activity | 261 s | 182 s |
| Neither showing an activity | 603 s | 335 s |
| Spoken starts by the couple in all places | 23 | 9 |
| Spoken starts by the whole cast | 114 | 53 |

- **Original.** Mara and Julián joked about watery coffee at 07:58:30. Mara asked for decent coffee at 08:03:19. Julián acknowledged it 14 seconds later but left the coffee at the shop. At 08:16:44–08:17:06 Mara raised the rent, answered a diversion about eggs and came back to April. They shared 174 recorded seconds of their first breakfast. There was a second start by each. The short excerpts of the second bouts should not be mistaken for their entire breakfast.
- **V39.** Mara mentioned the last bread at 08:00:09. Julián offered to get some at 08:00:11. They ate together for 600 seconds. At 08:17:17 he asked what else to buy. Mara checked the fridge, then mentioned eggs and fruit. He picked up apples at 08:20:15 and eggs at 08:20:53. He went on to the bakery. His eventual purchase of bread and yerba is unknown at cutoff.
- **Independent reviews.** The action readers split, both favoring their second recording. Both dialogue readers preferred the original. They particularly liked how the rent question survived a diversion. Two additional readers per recording saw only one performance. None established a contradiction involving this pair. They did question the unanswered coffee request, a quick change of topics and the comparative lack of personal detail in V39.

### When could they have talked?

In the V39 meal, Mara had prompts at 08:00:12, 08:04:06 and 08:07:55. Julián had prompts at 08:04:25 and 08:08:34. In all five the other person's activity was visible. All five decisions included a wait. The scheduler allowed decisions during this meal. That leaves open whether the agents' choices, including silence, make sense.

`audit.review.householdPairs[].afterQuietMinute` follows individual prompts after at least 60 seconds awake together in one uninterrupted room at home without **either resident starting an utterance**. A line may still have been in progress. Other people may be talking. A text is a separate act. Keep two choices on the same tick distinct. Use the frames before the decision, so a choice to leave counts. Omit duplicate prompts to the same person in one tick. The 60-second window is for review. It is not an estimate of a desirable conversation rate.

In the first 39 development and comparison recordings through that morning pair, these two people were awake together for 41,508 observed seconds in one room at home. They made 348 qualifying choices, with 48 spoken starts and 53 recorded waits. Only 332 had the newer heard-line metadata. In the morning comparison they spoke twice in seven such choices in the original, and twice in 19 in V39. Four of the five meal decisions qualified. The initial one was right after Julián's offer. Comparing these counts alone cannot establish a change in warmth, naturalness or correctness.

## Testing room to start a conversation

The prior instruction tells agents to keep plans and worries private until they come up. It also discourages adding a question or a new topic to a reply and tells them when to stop joking. This may suppress voluntary disclosures even when their circumstances matter to someone close. Test a narrow replacement that leaves what to raise to the person and distinguishes ending a routine exchange from starting a conversation. Retain the option to wait and the rule that a single decision can produce at most one spoken line.

Compare V44 against the prompt change alone, with the same V33 home export and Gemini settings. For each of these pairs, keep the first complete sample and record invalid attempts. Use the couple view, opposite orders for action and dialogue, and two separate readers per single performance. Ask for actual examples of personal familiarity or strain, of a change in response to a partner and of unnecessary escalation. Check reported facts with the complete recording. Record choices after a quiet minute and joint activity whether or not they support a preference.

| Seed | Window |
|---|---|
| `almagro-conversation-19` | 07:48–08:28 |
| `almagro-conversation-20` | 20:44–21:24 |
| `almagro-conversation-21` | 07:48–08:28 |
| `almagro-conversation-22` | 20:44–21:24 |

A successful case needs specific convincing behavior in a context that allowed an alternative. Look for a cost in repetitive questions, abrupt topic shifts, half-finished activities or rushed dialogue. A larger number of lines or mentions of money is not a win. Treat two orders that disagree as mixed, retain every window in the report and do not claim a general improvement from one scene.

## When a remark brings a text to mind

In V27 Martín was shown a negative answer about boxes at 09:40:33. At 10:18:13 he told Vale he was going to check with Inés and Tomás for boxes. At 10:21:40 he asked Tomás again. See [the original case](interaction-validation.md#what-happened-after-the-delivery). A useful intervention would have to precede the second question. Remembering a reply after the question has been asked is too late to affect it.

`audit.review.textRevisits` screens the first 39 recordings through the morning comparison. Keep only verified presentations. Look for a spoken line by that reader five minutes to three hours later with two shared words or one shared word and the sender's name. Fold accents, omit common words and require at least four letters. Check the next prompt within five minutes, after the spoken line. Record whether it includes the entire text and whether any more recent text from the same sender has been seen. One message can contribute several cases.

Of 168 texts seen, 34 had 58 matches. All 58 had a next prompt and 19 contained the words. Two blind reviewers in opposite orders read the 58 cases mixed with 18 sampled other pairings from the recordings. They saw each first text, later texts from that sender and the reader's remark. They judged whether the **first** text in isolation would give useful information at the next decision. They saw neither the screen result nor the next prompt.

| Cases | Both useful | Both incidental or unclear | Both misleading | Split |
|---|---:|---:|---:|---:|
| Match, latest from sender | 23 | 3 | 0 | 0 |
| Match, later texts also seen | 15 | 14 | 2 | 1 |
| Other pairings | 2 | 15 | 1 | 0 |

The three misleading cases concern one obsolete suggestion of a photo. The two useful cases outside the screen involved an earlier request for bread and an earlier request for yerba and lentils. The later remarks used a pronoun or a price. The reviewers do not establish the true relevance of a text and the sampled alternatives are not known negatives. The display count measures only the current prompt, excluding memory elsewhere.

### Narrow intervention and check

Allow at most one reminder at the next turn following the recipient's own recent remark. Use only their most recent presented text from a matching sender. A newer message from that sender disqualifies the older one even when it uses different words. This sacrifices possibly useful older reminders to reduce stale ones. Keep the original wording and the time. Never call an unanswered send a receipt. Test the rule on the earlier cases, before and independently of the next simulation. Treat that replay as development.

Next compare the V45 prompt and the same build with the reminder on `almagro-revisit-23`, 09:18–10:48, and `almagro-revisit-24`, 09:19–10:49. Both use the V33 home design and the earlier Gemini settings. Record the first sealed run per cell, every eligible later remark, the text at the decision, further questions to the same person and whatever the person actually does. Retain outcomes where nothing qualifies. Use independent action and dialogue judgements with both orders. Returning to a subject is not intrinsically an error.

### Repeating a text review

Run `pnpm --silent eval:texts RUN1 RUN2 --out /tmp/texts --sample 18` with distinct run directory names. Give each reviewer only one of the files `first.txt` and `second.txt`. The source key is adjacent to that directory. Every row stands alone. Ask how useful **the first message by itself** would be for the recipient's next decision, after the spoken remark. Use H for concretely helpful information, B for incidental, irrelevant, superseded without material risk or unclear, M for actively misleading in light of a correction or changed plan. Have both return letters in ascending ID order. Score with `pnpm --silent eval:texts --score /tmp/texts.key.json --first "$VOTES1" --second "$VOTES2"`. One random other pairing per message can enter the comparison pool. One reviewer sees the rows in reverse order. Both ordering and comparison sampling can vary. Keep the key. A fresh extraction on the first 39 recordings reproduced all 58 matching event identities.

### Replaying the reminder

V46 (`2a5efac96`) follows V45 (`0a6c3e4ab`). The receiving agent's own speech can trigger one reminder once it ends. Require a completed line in the last five minutes, no intervening decision, and a text already seen for at least five minutes when the person started speaking, no more than three hours old at the decision. Match two substantial terms or a sender and a term. The runtime omits additional common words, uses the sender's displayed first name or ID and declines messages over 120 characters to avoid clipping. Preserve other recent experiences. Do not add a duplicate of a text already in that summary. Normal inbox access and the recent history remain separate from this rule.

For a replay of the 39 recordings, step through only earlier events, rebuilding the receipt time from the recorded tick and tick length. Require the original inbox header to agree with the recorded sender for prompt deliveries. This identified seven possible cues, five with the words already present. The two missing ones were both for Martín. The first was at 10:21:40 after his 10:18:13 remark, in time for the repeated question. The second was after that question. Both reviewers had classified all seven as helpful. This cannot establish what the person would have done.

Of the 26 latest-message matches, 19 lacked the newer sender field. In a separate sensitivity check, reconstruct it only from a unique header followed by the exact text in the reader's prompt that tick. That returned 21 possible cues. Sixteen prompts already had the words. All five newly covered opportunities had two helpful votes, including the two for Martín. Two already-present cases fell outside the lexical screen. A live test is still needed.

## An evening with the same couple

In the second [planned couple comparison](interaction-validation.md#following-mara-and-julián-in-new-runs), `almagro-partners-14` ran from 20:50 to 21:25, 2,100 frames on each side. Both had zero observed body conflicts. Only V39 had the linked prompts, with all 103 spoken receipts checked for the cast.

| What was observable | Original | V39 |
|---|---:|---:|
| Awake together in one room at home | 1,462 s | 1,025 s |
| Both showing an activity there | 345 s | 747 s |
| One showing an activity | 197 s | 170 s |
| Neither showing an activity | 920 s | 108 s |
| Choices after a quiet minute | 7 | 10 |
| Spoken starts on those choices | 5 | 2 |
| Spoken starts by the couple, all places | 26 | 18 |
| Spoken starts by the cast | 118 | 76 |

**All four comparative readers agreed within their view.** Action readers favored V39. Dialogue readers favored the original, as they did in the morning. Four more readers seeing just one record each found no proven contradiction for the couple. The model reviewers repeated many of the same details. Agreement across readers does not constitute independent evidence from human subjects.

- **Original.** At 20:57:35–49 Mara and Julián agreed he would shop tomorrow. At 21:12:08–28 they covered this ground again. Julián deflected the landlord question with a request for salt at 21:15:12. Five seconds later Mara returned to the envelope and asked about April. He mentioned lost shows. At 21:15:39–51 they agreed to open it together after dinner. They checked balances separately and went on to read. The promised review was unconfirmed when recording ended. Neither the cue requested at the window nor clapping can be verified from this version.
- **V39.** Mara asked Julián to remind her about Inés at 20:50:19, then heard from Inés and went over. Julián began clapping at 21:00:05 and Mara at 21:00:14. They were apart for 1,075 seconds and had fewer opportunities to interact. The two long still intervals at Inés's included a 20:53:30 wait for nine and nearly four minutes after a response at 21:04:17. The first wait coexisted with earlier decisions in the presence of a clock reminder.
- **A factual check the dialogue cannot supply.** Julián finished cooking at 20:57:07. Mara began checking the fridge at 21:10:17. At 21:10:37 her prompt showed exactly one prepared portion. She started cooking then. At 21:13:02 Julián said he had cooked. Two seconds later she explained the single portion. They started eating at 21:15:06 and 21:15:12.
- **Timing.** At 21:19:10–19 their five-line discussion of April started with intervals of 5, 1, 2 and 1 seconds. All four replies had the preceding line verified in that very decision. The previous utterances had estimated durations of 5, 1, 2 and 1 seconds. The existing six-second and equal-interval checks missed this run of four successive starts exactly on the estimated boundary. There is no measured speech end. A short exchange may be natural, especially between partners.

## Does the message imply an attachment?

The earlier screen checked for a listener referring to media after being shown text. `audit.review.outgoingMedia` instead follows outgoing texts with words for visual material or a document. A narrow pattern looks for a present offer in the text. Separately, it links the sender's next spoken claims or short confirmations in the next five minutes, stopping at a new send. Both links are for investigation. The text may concern another channel, and “sent” may accurately refer just to the words.

Two independent reviewers read all 215 outgoing texts from the first 39 recordings individually, anonymized by row and in opposite random orders. They saw the words as written, including personal names. Both found nine clearly implying current transmission of a visual, five ambiguous and 201 other. The automated rule found eight of the nine and no others. Its miss, “Here's the new one,” refers back to a drawing. The pattern was developed after reading some examples. These counts describe this sample only.

There were 33 texts matching asset nouns. Of the eight with explicit transmission language, five reached a verified screen, one lacked a confirmed display and two lacked tracking IDs. No attachment could travel on this channel. Four spoken reports matched. One followed a message arranging for a neighbor to look out a window, a good example of why these should not trigger automatic penalties. Another was Lucía's “Sent” at 10:55:23 after the 10:54:33 message to Vale in V25. The older recipient check found five candidates and missed this one.

## Fast replies, pauses and requested waits

In `pnpm --silent eval:rhythm --reserved` count five consecutive starts in a room with just two alternating speakers and no step over 30 seconds. On a one-second grid consider the first four lines with at least one second each from start to end and no overlap on that grid. Count cases where every next start is exactly the previous end. Round down both starts and ends of the human recordings from [the timing controls](interaction-calibration.md#conversation-timing). Never use the synthetic durations as measured ends.

| Sample | Alternating | Four qualifying durations | No grid overlap | Four aligned | Of those, overlap in original |
|---|---:|---:|---:|---:|---:|
| CHiME-6 development | 181 | 141 | 10 | 2 | 2 |
| CHiME-6 check | 422 | 280 | 48 | 18 | 18 |
| Buenos Aires development | 1,703 | 821 | 330 | 118 | 89 |
| Buenos Aires check | 699 | 376 | 100 | 33 | 24 |
| First 41 simulations, including both evening versions | 266 | 192 | 181 | 70 | unknown |

Of 171 human windows with all four transitions aligned, 133 contained at least one overlap in the original annotations and none had four exact alignments at the original precision. Only 199 of the 488 grid non-overlap cases also had no overlap at original precision. Altering ends to match the next starts exactly produced 1,612 qualifying windows, all recognized. Extending every such end by one second left none. The simulation has only estimated ends. In all 70 aligned windows each of the four speakers' changes had a verified display of the immediately preceding words. Of those windows, 62 met neither the six-second nor the equally-spaced criterion. Windows overlap. A boundary shared on the grid does not establish whether the words were rushed.

### Would a pause help?

Take non-overlapping excerpts of five starts from these simulated windows, keeping distinct scripts with four clearly heard links. Use the same words in both versions, no action track, showing start times relative to the first line. Shuffle the 37 excerpts. Two fresh observers saw the timings assigned to opposite columns. Both preferred the original in all seven tests that added ten seconds to each step. Both tied all seven identical timings.

In 23 other cases, add one second before each of two selected replies, carrying both changes through the rest of the excerpt. Both readers preferred the extra time seven times and the original five times. They both tied six times and split between a tie and the original five times. In the couple's April exchange both preferred the starts at 0, 5, 7, 10 and 11 seconds. Both preferred the original timing of Bruno's protest about making paste. The small test gives little reason to delay all replies.

### Waiting for a minute

A different timing problem surfaced in the same evening recording. At 21:13:07 Julián chose to wait for one minute. His next decision was 125 seconds later while awake with no recorded task in the intervening time. The earlier clock fix supported `09:00`, but the routine schedule treated `1 min` and `30 min` alike, with a default of four to six minutes subject to interruption.

Across the first 41 recordings, `audit.review.waitClocks` found 2,084 waits, 457 with a goal, 71 clock requests and 32 explicit durations. Elena made 17 duration requests. None of the 37 intervening prompts had a verified remaining-time reminder. Ten requests reached a prompt on or after the due time before a change of plan or cutoff. Of these ten only three were within five seconds. In those three cases a recorded activity ended at the same second. Four durations were repeated, nine replaced, seven cut off before due and two cut off after due with no intervening replacement. An interruption is a reason to check what happened, not evidence the timer failed.

Test a duration reminder against V46 on `almagro-duration-25` from 09:29 to 10:09 and `almagro-duration-26` from 20:51 to 21:31, with Gemini and the V33 home export and the first sealed performance per cell. These are opportunities to observe a wait, without scripting one. Check all requested intervals, earlier signals, task boundaries, repeated waits, sleep and any change in the absolute clock behavior. Also replay the observed duration requests under a controlled clock. Give each window two full and two speech reviews in opposite orders.

V47 (`865e59b9b`) remembered the 32 requested intervals in controlled replay. One-, five-, fifteen- and sixty-minute trials with a simultaneous task completion produced one choice each. Two additional failures appeared under adversarial testing. In one test, a reply at 20 seconds let a routine turn through by second 400 of a 900-second wait. In another, a clock crossed its deadline during live prompt preparation. The formatted observation reported that the time had arrived but the queue delivered it again. The tests now require the remaining time after a brief reply, and retire an alarm only if the observation actually consumed it. An alarm arriving later and an unrelated cue arriving during preparation still count.

A separate transit check found a rider who explicitly waited for Stop 2 could see the stop in a forced prompt but was never selected to decide. Vehicle passengers count as moving even with the doors open. A named stop now gives a choice when it becomes available and expires on departure. Coverage here is via controlled rider tests. The couple scene provides no test of a transit stop.

## What the counterexamples changed

Three synthetic cases passed the earlier evaluator. They are regression fixtures, separate from faults found in recordings.

- **Food.** Two people claimed the same prepared serving before another one was cooked. The ledger balanced at completion. `audit.portions.reservations` now checks known stock at each explicit start, including what other people already hold. Missing stock remains unknown.
- **Equipment.** Two people used the same stove with individually correct body tracks. Compare overlapping lifetimes by place and equipment using the same five single-user items as the simulator. Task boundaries that touch, equipment in different homes and shared tables are allowed.
- **Presence.** A person moved away before their partner's prompt in the same tick. The previous frame alone still counted an opportunity. Check earlier movements, sleep, and task changes within the tick. A decision followed by a departure can still count.

Replaying the first 41 recordings found 19 prepared starts with known balances and 780 uses of exclusive equipment. In 239 uses a second actor used that equipment in that location at some point. Neither new test found a violation. The earlier counts of choices for Mara and Julián above did not change. This leaves the rate of rare faults uncertain.

## Does knowing the intended listener help?

On `almagro-company-16`, V39 had 28 clear bystander receipts, 20 presented, none naming the target. V40 had 34 clear, 23 presented and 23 identifying the target. Neither run had a bystander answer before the target within ten seconds. This pair tests delivery and has little power to establish a change in mistaken answers.

Both full observers and both speech readers preferred V39, reversing order in each pair. They highlighted Martín's sketch of the pulley and Bruno's test of the van at 09:28:50 and 09:46:57, and the request, thanks and change between Rosa, Nico and Lucía. V40 had Diego's quiet acknowledgment of Alma's frustration at 09:32:51 followed by her idea for a mirror at 09:51:51. The two larger objections were independent of the intended listener.

- At 09:34:16 Valeria paid and at 09:34:19 Nico addressed her by name. At 09:37:22 he said only Tomás and Lucía had come in. The payment appeared in the earlier observation. The reminder at the later decision mentioned Lucía alone.
- Bruno moved from the kitchen to the bedroom at 09:43:47. Two seconds later Martín's prompt said “Just stepped out” and he repeated those words to Valeria. Bruno stayed home. Martín asked Elena, Mara and Nico about him outside the home. At 09:54:39 the reminder even included Mara's report from 09:48:06 about his reading. That report was indirect and did not give his precise location. Repetition is a concern, and the evidence rules out a simple absence of the earlier report.

Replaying the [21 named-listener cases](interaction-validation.md#a-second-person-addressed-in-one-line) through V43 separately reproduced 13 calls and eight mentions without changing the recipients. The replay uses reconstructed clear deliveries. It cannot show how the listeners would have responded.

### Seeing someone leave a room

Across 43 recordings through `bystander40-shop`, `audit.review.rooms.visibility` identified 371 names following “Just stepped out” at a home. It resolved 250 names using unambiguous speech attribution, with usable pre-decision positions for 190. In 182 the other person was in a different room at that address, seven were near a threshold and one was at another place. The other 181 observations remain unknown. A narrow search for a directed question involving “where”, “seen” or “find” and the first name within fifteen minutes found only the Martín example. The wording creates ambiguity often, but the search provides only one example of a possible consequence.

V48 (`6e4d29249`) compares the visible people at two observations, including sleepers. It uses “No longer in view” and “Now in view” and supplies no destination. Compare V47 and V48 from 09:27–10:02 on `almagro-view-27`, using the V33 home scene and Gemini settings. Keep the first complete pair. Check the displayed wording and review the subsequent questions and destinations in context, including any lost legitimate arrival or departure.

### Remembering customers

In the same development set the checkout audit found 74 successful purchases. A coarse screen matched an amount in Nico's prompts at the shop within 90 seconds in 73 cases. Amounts can repeat. Of 241 lines from Nico, the one in the Martín run was the single clear denial of a recent customer's presence found in this review. Quiet business, the state of the street and questions about another shop can all be compatible with several sales. Do not treat the word “quiet” as a contradiction.

Test a short reminder of already observed payments for an on-duty cashier. Compare V48 with the reminder on `almagro-customers-28` from 09:22 to 09:57. Use the same design, settings and selection rule. Check initial notification, subsequent reminder, payment correspondence, exposure to other people and any contradictory or gratuitous references. Give both new pairs two full and two dialogue readings in opposite orders. A trial without an appropriate question can verify delivery but cannot establish a change in truthfulness.

V49 (`bfb1efca5`) stores a customer's name and the minute for up to three recent sales from the same visit. To qualify, a staff member must be awake and at the checkout when the payment is made. The original notice must reach their observation with the matching payment ID. Merely finding the same amount, product or wording is insufficient. A test using an identical later purchase produced a false memory in the first implementation. A second control removes attribution when two recall cues have the same name and minute. `audit.review.counterReceipts` reports the delays to the first notice, the next prompt and the reminder separately. The ID is evidence outside the prompt.

### Can someone tune a cello and type at the same time?

One full observer flagged two cases at 09:37:36. Inés reached the end of a sixty-second tuning task with 21 seconds of concurrent typing in V39 and 55 seconds in V40. Of the first 43 recordings, only 15 messages had a recorded composition interval. Their drafts accounted for 346 seconds. Eight coincided with a task for 198 seconds, including three tuning sessions for 95 seconds and one sewing session for 16 seconds. Three laptop periods accounted for 81 seconds. Opening a window and looking out for a moment made up the other six. An overlapping interval alone does not demonstrate a human impossibility. The issue is crediting both jobs with all of the time.

Keep laptop time and work of uncertain intensity for review. For actions modeled as continuous two-handed work, check that a draft cannot also receive the same seconds. Include interruptions, drafts that reach cutoff or get cancelled, the task choice after the send, and any loss of unfinished work. Compare V49 with the change on `almagro-typing-29` from 09:24 to 09:54 and `almagro-typing-30` from 20:42 to 21:12, using the same V33 home design and Gemini settings. Keep the first sealed samples. Two full and two dialogue reviewers per pair, in opposite orders. Count eligible drafts and missed or refused choices, since eliminating all texting would also remove overlap.

V50 (`7629fbd2c`) treats tuning, playing or practicing at a cello case, sewing, hemming, cutting cardboard, applause and handwashing as incompatible with typing. This is an explicit physical model assumption. The joint check lives in `audit.activity.typing` and contributes to `task-integrity`. It uses the shorter of the declared typing period, time to cancellation and the observed window. Speech can continue. A new manual request while typing receives the remaining time. If manual work was underway it stops, retaining progress for resumable activities. Completing text entry after a conflict gives the person another chance to choose. It does not force a restart. The shared task policy is exercised at one-, five- and sixty-second steps.

For a controlled replay, reconstruct each of the 15 drafts using the recorded seed, sender, recipient, character count, concurrent tasks and relative start order. Hold the actor in one room, use neutral characters, run the simulator's task and text components at one-second steps and stop just after the text goes out. All 15 sent on schedule. All four manual conflicts were interrupted with remaining time available, removing 111 seconds of double credit. The five other overlaps stayed at 87 seconds. This check exercised the mechanics. It did not replay later choices, transport failures or changes of room.

## What happened after a drink

In the [planned comparison](interaction-validation.md#when-the-next-decision-arrives) each recording had 2,100 frames. Restrict the comparison to moments at home with no concurrent task. V41 had ten such drinks out of eleven, all instantaneous. V42 had eleven out of thirteen. All eleven took time. Ten completed, and Mara changed tasks four seconds into a five-second drink at 09:22:14. One other home drink came during reading. That reading continued. Neither sample showed an immediate second serving or a refused attempt within a minute.

- **Next prompt.** V41 had a median of 81 seconds, range 8–227. Three gaps exceeded three minutes. One prompt came from the routine timer and nine from signals. In V42 all eleven came from signals, 2–7 seconds later, median four. Eight coincided with completion, two arrived earlier and one with interruption. Four utterances started during a drink. Simultaneous starts are not precise observations of speech during swallowing.
- **Next activity.** The median time to another command besides reading or waiting changed from 81 to four seconds. The median time until another timed task changed from 307.5 to 230 seconds. The respective ranges were 8–1,144 and 4–978 seconds. A prompt by itself says little about what someone did next.
- **Other quiet periods.** Among 216 and 175 intervals with a last successful command and no recorded wait, 16 and five lasted at least three minutes. Of those, 12 and four followed something besides a drink. Long intervals after waits numbered 12 and 16. The scenes diverged and a visible activity can itself remove an interval from the count.
- **Blind review.** Both full-scene readers chose V41. They singled out Diego finishing mate and heating toast as Alma drew, and Bruno adapting when he could not find tape. Dialogue readers split, each preferring the second file. V42 had a convincing drawing conversation and shared unpacking. Readers also questioned departures taking 237 and 178 seconds after farewells. Neither scene supports claiming an overall gain from the shorter delay.

Both fail the newer test for simultaneous typing and two-handed work. Rosa had 21 seconds of overlap while sewing in V41 and ten while washing her hands in V42. Replaying the 12 and five draft starts in isolation with V50 removed both conflicts. An attempt to start handwashing while already typing was blocked. That action does not silently resume.

## A reader can do nothing else

At 09:54:21 in V42, Diego got Lucía's “And?” in a prompt. His five attempts across three rounds, including a room and a person's name, returned no information. The old log marked him as having acted. He subsequently chose to wait at 09:55:45. The recording ends 99 seconds after the prompt with no spoken answer. That was neither an empty provider response nor an explicit decision to wait on the original turn.

Over 45 recordings there were 12,717 prompt or decision records, 11,769 with an explicit result. The new analysis found 415 lookup attempts in 327 decisions. Old records lack source verification. All 47 changed “acted” labels remain visible in the evidence. Forty-three involved an explicit wait, two only returned information, and two returned nothing. Diego's was the only read-only case with a clearly heard direct question.

V51 (`5fb5d4efc`) distinguishes an empty source, an unavailable source and actual content. It lists usable sources after a bad lookup. The [decision checks](../packages/model/src/measure/lookup-evidence.test.ts) keep a failed physical attempt separate from reading, ignore automatic returns as choices, and reject contradictions in newly recorded outcomes. It adds no compulsory reply or extra decision. It also includes two engine fixes.

- Interrupted work keeps its remaining time even if interrupted again on the exact tick of resumption. After 70 seconds of five minutes, a text followed by an immediate switch to the window leaves 230 seconds. An unstarted task cannot claim a draft which began before it was interrupted.
- Each mailbox is checked again after asynchronous retrieval. A prompt advances the cursor and records the receipt when issued. Tests reproduced an early read, an abandoned prompt and a second sender missing a receipt while preparing a different mailbox. Ordinary lockstep headless runs do not test all of these live timing paths.

### Testing the tests again

Two supposedly harmless edits changed data incompletely. Moving an entire day or renaming messages must include drafts, and the time shift must also carry public sounds. Shortening a whole utterance can leave a listener's interrupted fragment unaltered. Change that recipient's boundary to test early delivery. With these corrections (`ca1b2d8f2`), the 45 recordings exposed 1,228 of 1,228 applicable inserted faults, with 192 of 192 comparable harmless edits unchanged. Another 381 fault tests lacked an opportunity and 461 already had a failing check. Seventy-eight neutral checks were ineligible. These are constructed controls on known recordings.

## Who asked for the groceries?

On the V42 recording, Rosa asked for milk, bread and lentils if available. Lucía repeated the goods and accepted $300. The exact words were in her prompt at the 09:38:17 purchase, but absent from 09:43:18 at home. At 09:47:46 she offered the lentils to Diego, saying only milk and bread were Rosa's. He put them away at 09:50:56. Lucía deposited milk, bread and $153 at Rosa's at 09:52:08. The arithmetic for those two goods is correct. The $95 lentils would also have fitted in the budget. We have evidence of a changed allocation, no proof of why it happened, and no recorded pickup at Rosa's before cutoff.

V41 illustrates the danger of attributing a purchase by keyword alone. Tomás agreed to get flour for Rosa, bought some and put it away. Lucía had separately bought two bags, told him about them at 09:43:22 and deposited flour, lentils, milk and $205 at Rosa's at 09:49:37. The same product was relevant to three households.

### Ask readers before showing the sale

For each directed remark or seen message about an item subsequently purchased, show the product, the target sentence and up to three preceding turns between that pair in the last two minutes. Exclude the later answer, scene identity, private information and evaluation. Count once per presented statement and product. The purchase filter means this sample cannot estimate requests for items never bought. The two independent readers of each set saw opposite orders. They classified a request to obtain the product, a decline, another remark or genuine ambiguity. Keep reader disagreements separate.

Run `pnpm eval:groceries RUN1 RUN2 --out NEW_DIRECTORY`. Give one reader each of `first.txt` and `second.txt`. Ask for one R, D, O or U per ID in ascending numeric order, including indirect answers to shopping questions and conditional requests in R. Someone offering to shop is O. Use `pnpm eval:groceries --score NEW_DIRECTORY.key.json --first LETTERS --second LETTERS`. Keep the key and cases private.

| Recording set | Cases | Agreed requests | Original detection | With preceding context | False requests among agreed other or decline | Unclear or split |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 28 development recordings | 76 | 47 | 11 | 45 | 0 of 25, both methods | 4 |
| 17 reserved recordings | 50 | 30 | 5 | 26 | 2 of 18, both methods | 2 |

The development set used the first 26 recordings plus the two pause trials. Reserve the 17 intervening recordings for the wording revision. Both sets were already part of the wider investigation. We fixed the revised detector at `ff0d991ca` before asking new readers about the second set. Match each recording, speaker, recipient, event sequence, product, medium and displayed words across versions. Context includes earlier utterances, without proving that each was understood.

On the reserved set the rule missed four implied requests, including two products from the same low-stock answer. It also treated two offers or statements of personal need as requests, and marked three other remarks as declines. No clear declines appeared in that set. Both readers found “No milk” ambiguous. These labels are leads for reviewing a chain of decisions. They cannot assign ownership, infer intent with certainty or prescribe what a simulated person must buy.

### Follow the hands and the conversation separately

The [purchase evidence](../packages/model/src/measure/errand-evidence.ts) now links the buyer's repetition of the product to a named speaker in the next two minutes, related transactions with a participant in common, and the last position observed in each distinguishable lot. A repetition can be a refusal. A deposit has no known pickup until the corresponding transfer completes. If units cannot be distinguished, show the ambiguity and related purchases. Do not guess which unit was delivered. A successful direct transfer uses the buyer's offer time for the prompt check. Unpacking uses the task start where available.

Of 133 mention and purchase pairs in the 45 recordings, 76 had the updated request cue, 23 of those had a buyer repetition and three had ambiguous units. Splitting distinguishable lots produced 78 paths. Twenty had no later handling and one lacked a comparable prompt. Among the other 57, nine quoted the earlier words at both payment and release, one at release alone, 31 only at payment and 16 at neither. These are paths, so a receipt, a single request or an item can contribute more than once. Loss of the exact quote coexisted with successful deliveries.

V52 (`78beb235d`) uses a separate cue for an item currently held at home. Match a staple word on the actual package and receipt to a full direct remark in the person's earlier prompt and their own reply to that speaker before buying it. Bring back the words of both, without assigning the package. Suppress reminders for partial hearing, changed information, a later text from that speaker, a prior session, and words already in the usual reminder. Allow one return after two complete clock minutes when a new remark concerns a product or the shopping. The time windows and word matching are assumptions.

An isolated replay reconstructed carried goods from unambiguous ledger entries, the linked transfers and unpacking. Only runs with grocery mentions entered the replay. It checked 317 prompts at home with a traced item in hand. Eleven separate exchanges came back, one twice. In V42 Rosa's words reappeared at 09:43:58 and 09:47:46 when Diego asked for the bags. An earlier version used up the second reminder on an unrelated “I'll check.” These are simulated inputs to the memory function, with the rest of history held fixed. The next decision could differ in a fresh recording.

### New observations to collect

Use the V33 home design, all 13 people, the Gemini endpoint and the [same comparison settings](interaction-validation.md#plan-before-collecting-repeats). Keep the first sealed run on each side including behavioral failures. Check the observations and coverage with the same evaluator. Have separate pairs of blind readers see the actions with speech and the speech by itself in opposite orders. Keep disagreements, order, objections, and any case in which the preferred scene has more physical errors.

| Seed | Local clock | Versions | Primary observation |
| --- | --- | --- | --- |
| `almagro-allocation-31` | 09:17–10:02 | V51, V52 | Opportunities to restore a two-sided exchange, what reached the buyer and who got each purchase |
| `almagro-household-32` | 07:53–08:28 | Original, V52 | Household presence, actual shared time, task continuity, waking and conversational initiative |
| `almagro-basket-33` | 09:20–09:58 | Original, V52 | Body contradictions, payment, location, timing and later grocery handling |

Report a missing opportunity as such. Check collateral effects on repetition, silence, explicit waits, failed and empty decisions and action timing. A new purchase or a different family conversation need not reproduce the same errand. The original comparisons combine several changes and cannot isolate the effect of any one.

## What a receipt establishes

Across the 45 recordings through the two V41/V42 shop scenes there were 253 outgoing texts and 199 recorded first displays. All 199 came through prompts. The remaining sends have no recorded first display in that window. The explicit inbox path has **zero natural first-display examples** here.

A controlled lookup found a defect. Lucía's message could be marked read while Diego was still waiting for a different mailbox. When the second request failed he lost the unread message. V53 (`f9f35744f`) commits the displays together when the command returns. The evaluator checks both the command identifier and the sender and words in the returned inbox section. A repeated quotation needs a separate line. Unverified legacy reads without a command cannot count as opportunities to respond. The [controlled browser driver tests](../packages/builder/scripts/society-phone.test.ts) cover an abandoned lookup and two people sending the same text.

The 12,717 recorded prompts included 11 on a tick that ended with the recipient asleep. In all 11, the person fell asleep **after** the prompt. No initial display or draft start met a sleeping frame in this sample. Check order within a tick. An unfinished, cancelled draft can end during sleep and a finished text may still be in transit.

Of 2,295 possible injected faults on those recordings, 505 lacked a clean starting check and 419 lacked the necessary event. All 1,371 others triggered the intended check. This included 20 false inbox attributions, 23 empty results labelled as informative, 19 displays while asleep, 45 extra readers without a body and 36 attempts to type while both hands were occupied. The six established neutral changes left all 192 applicable results unchanged. A seventh test renames the identifiers in the controlled inbox result. The natural recordings provide no such opportunity.

The raw reader rejects two entries for one person on one tick. In a separate test of an already parsed trace, an extra sample that cancelled out a missing one failed the coverage rule but could still yield a full minute in the chart. The [interval check](../packages/model/src/measure/body-intervals.ts) excludes all disputed seconds, keeps unambiguous positions on either side and counts actors observed only receiving information. All 1,414 minutes in the 45 recordings had full coverage. Duplicating one sample and dropping another in each recording removed those two samples in 45/45 replays, preserving the other actors' times. Tests also compare all 441 pairs of nonempty intervals on six ticks against per-tick counting.

## Does short speech disappear when people take turns?

Revisit the [CHiME-6 dinner recordings](interaction-calibration.md#calibration-design) as an exploratory check. A reply of one to three words could be a fragment or a sound made while the other person talks. Before deciding whether the simulation needs a change, look for short contributions where a person has room to speak alone.

- **Comparison.** Take three successive contributions by A, B and A, in the same channel with no more than 30 seconds between adjacent starts. Count B's words. Repeat after joining successive fragments by the same person within six seconds. Keep the four dinners with room labels separate from the other 16.
- **Timing.** Count cases in which B starts after or at the end of all preceding contributions in the channel and finishes by A's next start. Also check a one-second margin at each edge. Distinguish original annotation times from rounding to seconds. In the simulation report estimated and recorded durations separately. Identify the subset where each preceding line reached the next speaker's prompt.
- **Test.** Keep all words and starts, extending the middle turn across the next onset in isolated probes. It must leave the non-overlap count. Also force one word and eight words in isolated copies without changing times to test that brevity and overlap are independent observations.
- **Limits.** Speaker changes imply neither a particular listener nor comprehension. A small interjection can be fitting or perfunctory. No target fraction, sentence cap or mandatory reply follows from this comparison.

### When B has time to speak alone

Use `pnpm --silent eval:middle --reserved`. Counts below are one to three words in B's contribution out of all eligible A–B–A triples after joining adjacent fragments. The four [room-labelled recordings](https://huggingface.co/datasets/chimechallenge/chime6) and the 16 without comparable room labels are separate comparisons. One second of margin on **both** sides is stricter than having no overlap. An earlier voice still speaking when B starts also disqualifies that turn. Keep unknown ends and zero-length intervals separate.

| Material | All | Separate | One second or more both sides |
|---|---:|---:|---:|
| CHiME-6, two development recordings with rooms | 688/1,884 | 34/64 | 5/8 |
| CHiME-6, two check recordings with rooms | 1,196/3,193 | 190/459 | 22/44 |
| CHiME-6, eight development parties pooled within recording | 4,106/12,009 | 1,054/2,632 | 91/239 |
| CHiME-6, eight check parties pooled within recording | 4,489/12,534 | 1,267/2,959 | 97/231 |
| Sonnet development and comparison runs, estimated ends | 13/425 | 10/315 | 1/25 |
| Gemini development and comparison runs, estimated ends | 161/780 | 155/627 | 23/58 |

These 45 simulations cover different scenes and versions. None provides measured audio endings. In 195 cases estimates were also unavailable. Requiring the last contribution of A to have reached B's prompt and vice versa left 9/293 short middle turns for Sonnet and 140/579 for Gemini. Of the Gemini cases without estimated overlap, the specific pair Mara and Julián had 8/18. Either speaker was shown eating at the start of B's turn in just 16 cases across that model's recordings. Six of those turns were short.

In the two check dinners with rooms, rounding both ends down to seconds changed 190/459 to 357/996, excluding a further 214 zero-length middle turns. Before joining, all 5,233 isolated non-overlap cases across the 20 dinners changed classification when extended into the next turn. One-word and eight-word substitutions at fixed times kept that separation, with all 5,233 classified correctly in each direction. Do not match percentages mechanically across segmentation, setting and model differences.

### Does the rest of the reply help?

Across the simulations there were 869 unjoined middle turns with two prompt links and no estimated overlap. Of 503 with seven words or more, 263 began with up to three words ending in a period, question or exclamation mark or ellipsis followed by a space. Restrict the judge comparison to sentence boundaries without ellipses, clear hearing in both directions, and speech to one another or the room. Sample one per eligible recording. Keep the exact words up to and including the first stop as an alternative. No paraphrasing.

Use two new readers per view. Reverse the alternatives between readers. One view stops at the choice and another includes the next recorded line from A. The latter can reward wording that the next speaker used. Keep those votes separate. Agreement or disagreement on these short excerpts cannot tell us how the rest of an edited conversation would actually unfold.

Use `pnpm --silent eval:length RUN_A RUN_B … --out NEW_DIRECTORY`. Give one file to each reader. For each pair of readers separately, score choices in ascending ID order with `pnpm --silent eval:length --score NEW_DIRECTORY.key.json --first VOTES --second VOTES`. Use A or B, T for equally plausible, N for neither and U for insufficient information. The second sheet reverses both the order of the clips and the columns. These are preferences. The recorded version has no presumption of being better.

Out of 247 eligible exchanges across 45 recordings, 29 different recordings supplied one clip each. All 38 earlier lines from other speakers in those clips had verified prompt access. The third view came after the initial readings and includes the responding person's last five observable actions in two minutes, including earlier actions on the same tick. Twenty clips had one or more such actions.

| Two fresh readers per row | Both chose full | Both chose opening only | Both tied | Disagreed |
|---|---:|---:|---:|---:|
| Lead-in | 15 | 5 | 1 | 8 |
| Lead-in plus the next line | 24 | 0 | 4 | 1 |
| Lead-in plus earlier actions | 16 | 5 | 2 | 6 |

- **Physical context.** In V20 at 09:20:26 Bruno wanted the box. Vale warned him about scissors. One lead-in reader called both versions off topic. She had offered scissors on that tick. He took them three seconds later. Both readers given earlier actions preferred the full line. The box question was still open.
- **Hindsight.** The same five openings won both prospective comparisons. In four of those cases the readers given the next line chose the full reply and in one they tied. Three explicit continuations involved pasta, masks and flour. In the fourth, Diego declined to volunteer after Lucía elaborated on a request about bread. The connection is more ambiguous. The record shows what happened after the full line. We cannot observe how anyone would have responded to a shorter one.
- **Decision.** Keep brevity descriptive. Extra information can advance a plan or sound abrupt. An automatic sentence limit would remove the question about masks that led Rosa to give Lucía a mask for Nico in V39. The new view in the timeline is **Brief turns between two lines**.

## Thinking while walking into a room

In the first 45 recordings through V42, 2,002 non-initial moves specified a duration. During those intervals 91 clear, directed lines started. Of these, 36 lacked a timed receipt. A further 21 arrived at or after the end of the walk. For the 34 that arrived before the end, 33 first appeared in the next eligible prompt. The recording ended for the last one. No prompt came before the end of a walk. Of 22 receipts in the first eight seconds, 21 reached a prompt at exactly second eleven. At 08:17:17 in V39, Julián asked Mara about shopping a second after she walked into the kitchen. Her receipt was at 08:17:19. Her next prompt was at 08:17:27.

Only three of the 34 had explicit scheduling telemetry. Their pending signals were one, two and five seconds late. A separate [replay](../packages/builder/scripts/society-walk-replay.test.ts) retains all 34 onset and receipt offsets and two flags for a greeting and a question. It fixes the room, listener, seed and other demands on attention. Compare this actor on the move with the same actor standing still. This isolates the scheduler, not how long real people need to respond.

- **V52.** All 34 decisions while walking occurred at second eleven. Relative to the same stationary listener, 31 were delayed, by up to eight seconds, totaling 138 added seconds.
- **V54** (`5e4b91519`). The two sets of decision times agreed in all 34 cases. Twenty-eight started before arrival. Six came at or after arrival. A direct call can get through, subject to the usual hearing, speech and other activity constraints. Handling, using things and further travel remain unavailable until arrival. An unspecific pause on approach preserves the next decision within reach. A specific wait overrides it. The model still perceives the destination on entry. There is no continuous indoor path or acoustic interpolation.
- **Live test plan.** Keep V53 (`1c0c55880`) and V54 on the V33 home export, all 13 agents, comparison settings above, 07:48–08:26 on `almagro-doorway-34`. Record the first complete run on each side. Count `audit.review.indoorWalks` opportunities, verified prompt access, refusals and early successes. Use two action-aware and two speech-only blind readings with counterbalanced order. Report absent opportunities. Check whether the entrants resume their business after talking and whether any new response creates a contradiction.

Across the same 45 recordings plus the V32 long trial, all 2,152 declared walks were free of premature physical effects. The body check now detects a further move, new physical task, transfer or explicit successful handling before the stated interval ends. It does not equate a refusal, sleep, unsupported older verb result or speech with successful handling. Inject one early task, one early transfer and one early move separately. All 120 applicable edits failed the intended check. Eighteen had pre-existing failures on that check and were ineligible. Across the full mutation suite, all 1,536 applicable corruptions were detected. All 198 comparable neutral edits preserved the gate results. Those counts share source recordings and are not independent trials.

## Waiting for someone to finish

In V32 at 10:33:19 Tomás brought mate into the living room. He waited for the cello case at 10:33:36, 10:39:07 and 10:44:54. Inés finished playing at 10:46:58. He next had a decision at 10:49:39 and called the drink lukewarm. A 980-second stretch without a displayed activity included three deliberate pauses. It also hid a missed cue.

The first 45 recordings plus V32 had 49 exact waits for a named piece of shared equipment. [The new check](../packages/model/src/measure/equipment-waits.ts) found 28 where the same room, prior prompt, task identifier and actual wording established that the person was shown who was using it. Seven had another decision before release. For 17 of the other 21, the text said a kettle or stove was free. In ten of these 17 the same prompt also identified a new task occupying it. These are textual co-occurrences, which may need review for quoted speech. None of the four waits for the cello case received a free notice. Their next prompts came 66, 125, 3 and 161 seconds after release.

V55 (`2b2fe4600`) recognizes complete equipment names, including “sewing table” and “cello case”. The old code looked for a two-word name among single words. Now a waiting person who can observe the end of the task hears who stopped using the object. Present availability is checked separately. The [fixture](../packages/builder/scripts/society-equipment-waits.test.ts) covers reuse before the next decision, partial names, absent and sleeping observers and one-shot attention. V33 also had two observed waits for the kettle, with prompt delays of six and twelve seconds. Neither prompt showed reuse.

## Packages and contents

A blind reader noticed Lucía putting away half a dozen eggs at 09:41:35 in V33. Diego reported one left at 10:21:43. Lucía questioned the discrepancy at 10:22:40, checked with Rosa and the cashier, paid $110 for another carton at 10:37:31 and put it away at 10:41:37. Both times the pantry credited one. The old evaluator agreed with the simulator because it compared the carton count with a count of pantry units. Their agreement hid the mistake.

The first 45 recordings, both 105-minute recordings and the first repeated breakfast pair had 59 unpacking tasks with tracked pantry entries. Nine recordings contained 13 transfers of the labeled carton. All 13 credited one. The [new check](../packages/model/src/measure/storage-evidence.ts) reports packages, expected units and actual units per product. Overcrediting another product cannot compensate for a missing egg. The original delivery, price and physical transfer still concern one carton.

- V56 (`f18cc9c2a`) counts each labeled egg as one unit on unpacking. The half-dozen carton on the shelf adds six. Other labels with no explicit conversion retain one unit per package. The simulation has no calibrated model of servings from a mass like 500 grams.
- V57 (`dd4e49c69`) stops oil and tomato puree adding fresh vegetable stock, crackers replenishing bread, or butter and yogurt replenishing milk. The same initial stock and low-stock choices are preserved. Optional foods appear on arrival. Across the 59 tasks the combined checks identify 17 conflicting tasks, including the 13 carton cases. Several errors can affect one task.
- In a replay of each recorded batch through the current pantry, all 59 matched the revised check and the 13 cartons added 78 eggs. The replay used the recorded item names, counts, homes, actors and task ids and evaluated the resulting entries on copies. It did not replay later decisions. A fixed [shelf test](../packages/builder/scripts/society-pantry-packs.test.ts) independently specifies expected stock changes from actual shop products.

**Follow-up plan.** Return to the same V33 home export, 09:20–11:05, all 13 agents, `almagro-recording-07` and the same model and options. Keep the first sealed V57 run including failures. Compare with V33 under the current evaluator and with four fresh counterbalanced readers, two per view. Count what was actually bought, unpacked or waited for. Look for contradictory announcements, unnecessary repeat trips, task and message overlaps, whether walking suppressed a turn, and explanations for changed plans. This is a follow-up on a known setting. A run with no egg purchases cannot validate a carton conversion.
