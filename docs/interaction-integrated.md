# What changed in the integrated simulation?

**The trial did not establish a general improvement in behavior.** The candidate exposed all eligible phone contacts and made individual decisions easier to inspect. The independent readers disagreed on the complete scenes. No percentage of human realism follows from this study.

## Two unseen mornings

We followed the [plan for the integrated engine](interaction-controller.md#next-check-on-the-integrated-engine) on the frozen 13-person Almagro fixture. Each run covers 09:20 through 09:29 at one second per tick. Use the [local settings](interaction-local.md#plan-recorded-before-the-local-comparison) and the [study commands](interaction-study.md). Keep the two builds and ordinary request scheduling fixed. Controls came first on 08 and second on 09. V83 is `fbdbfa1b7`. V88 is `a53e394ae`. Later city changes and speech experiments are outside this comparison.

| Observation | 08 Llama 3.2 3B V83 | 08 V88 | 09 Qwen 2.5 3B V83 | 09 V88 |
| --- | ---: | ---: | ---: | ---: |
| Body commands | 224 | 278 | 232 | 174 |
| Decisions | 172 | 195 | 229 | 171 |
| Rejected commands | 2 | 0 | 0 | 0 |
| Speech aloud | 9 | 19 | 147 | 108 |
| Speech without a recorded listener | 2 | 2 | 4 | 4 |
| Normal voice addressed elsewhere / directed | 2 / 6 | 3 / 15 | 3 / 61 | 3 / 49 |
| Changes of speaker linked by hearing | 0 | 3 | 71 | 52 |
| Median seconds between starts on those links | — | 3 | 4 | 4 |
| Activities finished / interrupted / still open | 45 / 15 / 5 | 47 / 15 / 8 | 24 / 5 / 4 | 15 / 3 / 1 |
| Transfer menus missing a contact / checked | 143 / 143 | 0 / 166 | 195 / 195 | 0 / 153 |

Across the 908 matched commands there were no blank responses or empty speech. Each decision can include several commands. Each successful phone composition begins with a speech command. At 09:24:01 on 08 in V88, Martín started a text. It was sent 13 seconds later and presented to Vale 11 seconds after that. The 20 speech commands on that run produced 19 audible lines. On every run, the only failed check was `no-solo-aloud-speech`. A person can speak to themselves. Review whom they addressed and what listeners received.

All four runs have 600 body frames. The event order first differed at second 7 in both pairs. The first changed action came at 35 on 08 and 94 on 09. The common frame prefixes were 35 and 108. Neither equal settings nor a shared start guarantees the same order of subsequent requests. This comparison does not isolate a particular intervention.

In V83 each comparable menu left out four of the twelve contacts. In V88 each contained all twelve. On 08 Inés paid Mara 50 twice, 121 seconds apart. A further attempt in the same decision as the second payment failed for lack of funds. The other rejection concerned an occupied bathroom. V88 had a single payment of 20 from Alma to Bruno without a preceding balance check. Neither Qwen run had a payment. These observations leave the social motivation and usual frequency of payments unresolved.

Replaying the last 24 lines available to each participant against the speech and receipt events agreed at all 28,558 inspected points. All 401 decisions in V83 had the generic outcome “Done”. None of the 366 in V88 did. This tests the display against the recorded events. It cannot establish whether a listener actually paid attention.

## Would an observer prefer the candidate?

Two blind readers saw each pair with actions, one in each order. Two more saw speech alone in reverse orders. A verifier matched the timestamps and quotations to the clips. All judges were agents from the same model family. The eight readings measure sensitivity to the display and order on these clips. There were no human raters.

- **Activity on 08.** Both chose the second clip, so each build won once. V83 showed Diego retrying the bathroom after Lucía left and Inés practicing while Tomás quieted the room. In V88 Vale saw Martín's text about Bruno and asked about him later. She also took and drank water he offered.
- **Activity on 09.** Both chose the first clip, again one win per build. In V83 Vale picked up Bruno's suggestion for the garage roof and Alma resumed her desk activity. In V88 Martín cooked and returned to the garage plan. His drawing has no recorded subject.
- **Speech alone.** Both orders favored V88 on each model. Confidence was low on 08 and moderate on 09. On 08 Tomás still referred to lunch as already eaten twice, eight seconds apart before 09:26. On 09 the repeated discussion of coffee survived both versions.

The plan required both activity orders to support the change on both models without a clear speech regression. That condition failed. More spoken lines, tighter gaps and more tasks finished can each conceal a poor interaction. The [human controls](interaction-calibration.md) check selected measurements such as timing and gaps in activity. They cannot establish how this family should behave.

### What the next speaker knew

At 09:28:33 in V83 on 09, Lucía asked Alma to get colored pencils from the fridge. The fixture puts them there. At 09:28:34 Alma spoke about a shopping bag. At that point the decision contained a speaking cue. The request reached her at 09:28:38 and first appeared in a decision at 09:28:40. Lucía received the line about the bag that same second and thanked Alma two seconds later.

The order of the lines made the bag sound like an answer to the pencil request. A quick acknowledgment cannot be credited or blamed for responding to words still in flight. Lucía's thanks remain open to interpretation. The recording gives no pencil handoff.

Two additional readers in opposite orders inspected that pair with `eval:blind --decision-inputs` and a specific request to check timing in the Vega household. Both identified the overlap. Both preferred V83 with moderate confidence, citing exchanges involving Vale and Tomás. The question and the evidence changed together. Keep those two readings separate from the original votes. The [comparison guide](interaction-study.md#compare-a-change) explains how to construct the views.

### Recheck after a change

For each new pair, use the clock on the initiating action, a listener's receipt, their next actual decision and any later action. Check whether a phone command was typed, sent and presented. An opportunity to see something does not require a response. When a prompt is missing, leave the reason unresolved. Use fresh seeds to test a new claim. Neither 08 nor 09 is still unseen.

## Can several model calls fit into a single body action?

In the [speech pilot](interaction-controller.md) a reader spotted Bruno accepting several objects while checking his account. At 09:24:12 the ledger shows three pickups. At 09:24:13 it shows another pickup and two balance checks. The experiment that produced that example was discarded, but the same family of events appears in earlier builds. A repeated-command counter alone misses different objects.

### Plan before changing the controller

- Use `e96db7818` as V92. Compare six minutes on 06 with Llama 3.2 3B, control first. Reverse the order for Qwen 2.5 3B on 02. Use the frozen household, one second per tick, serial seeded choices and the same [local settings](interaction-local.md). Both seeds are development material.
- Check actual offers, pickups, deposits, balance displays and personal transfers per actor and recorded time. Show event order, whether a new decision intervened, adjacent seconds and how much activity occurred. Preserve the recording resolution. These are observations to review, with no claim about the human speed limit.
- Give one handling action the chance to complete before another. Preserve independent speech, failed attempts, reading, new decisions and deliberate later financial choices. Check the shared execution path as well as constrained menus.
- Inspect per-minute scenes and spoken turns in both orders with separate readers. Look for missing responses, excessive waits, invented handoffs, stranded offers, repeat payments, reduced initiative and unrelated travel changes. Count refusals, empty responses and lost commands alongside improvements. Withhold any broad claim if scenes disagree, activity collapses or the evidence only covers a narrow mechanical defect.

### Continuing the same choice

The first development comparison found a cost to closing a turn. With the original controller, Lucía offered Alma a book at second 135. Alma took it at 136. Bruno also took a book at 333. Both activity readers preferred the earlier version. Both speech readers narrowly preferred it too. The changed controller had no offers at all. The two recordings had the same first 28 frames. The first changed decision occurred before either of the book exchanges. We cannot attribute the missing exchanges to one cause.

For the next candidate, keep the current decision open across a short physical action. An agent can still speak, move, wait or change plans on their next model call. Preserve independent events and the ability of others to act. Check the same two development conditions against V92. Run Llama on 06 and Qwen on 02, each for six minutes. Reuse the sealed controls. Check whether replies still match commands, the cost in extra wakes, changes to offers received and accepted, the duration of pauses, and whether an exact repeated payment can slip across a clock boundary. Inspect decisions interrupted at the end of recording separately. An improvement confined to the same-second count is insufficient.

### Additional check with handoffs

On 02, V92 and V94 produced the same 966 world events and 360 frames. Each contained 88 local utterances and no handling action. Four readers called this a tie in the two views and orders. This checks whether an unchanged recording is recognized. It cannot establish a benefit to timing.

Add 08 as a separate development case with Llama 3.2 3B. Earlier versions on this seed produced both handoffs and bursts of activity. Run V95 first, then V92, for six minutes each with the same settings. Report both even if neither contains a handoff. Compare recorded effects, offers with verified pickups, adjacent actions, missing responses, speech and quiet stretches. Inspect full scenes and speech in both orders. This targeted check cannot estimate how often the problem occurs in ordinary runs.

### Invitations to a room

The four readers of 02 noticed Martín suggesting that he and Bruno go to the kitchen at 09:22:20. The opening of Martín's observation said he was at the kitchen. It named Bruno next to him. Their positions at the start of the sentence put both in the kitchen. Bruno heard the full line three seconds later. Check what was available to the speaker before blaming the choice on a missing observation.

Search for `room destination` in the [timeline](interaction-study.md). The [reader](../packages/model/src/measure/room-destination.ts) looks for a narrow set of English movement phrases about a kitchen, bedroom, living room or bathroom in local speech at a known home. It distinguishes a personal plan from an invitation. It compares the speaker's recorded room with the body frame and shows positions separately for explicit addressees or people marked as called. Hearing evidence can come later. A conflicting frame, an unspecified area in an open room or a move later on that tick leaves the position unresolved.

An independent check against words, listener receipts and raw frames agreed on all ten instances in 2,905 spoken lines from 54 related development recordings through V94, including the failed V93 trial. Seven had the speaker elsewhere. The remaining three were the same moment on 02 in V90, V92 and V94. A speaker could mean another kitchen or a different part of the room. This flags a moment to inspect and makes no judgment about intent.

### When the next observation crosses an ongoing decision

On 06 in V95 (`960cdccaf`) the first reconstruction differed at event 274. Alma had already decided to hand two items to Lucía. At second 116 she could act again. In the recording Mara observed her room before Alma started another task. In offline replay the next response was ready immediately. Alma acted before Mara's observation. Over two ticks nine event positions differed.

The [offline response source](../packages/noopolis/scripts/recorded-endpoint.ts) now checks for other people whose wake preceded a response and who issued a first command on the same tick. Those requests must arrive before the response is released. This changes only the ordering of recorded replies. The replay still rejects missing commands, unexpected prompts for private reflection and any differing world or frame bytes.

A repeated reconstruction now reproduced 296 events and 124 frames with identical requests for all 59 commands. It stopped before the first private reflection. V92 on 06 also reproduced 274 events and 120 frames, and V92 on 02 reproduced 82 events and 39 frames. A full offline reconstruction of V94 on 06 had stopped when a private reply was unavailable. The live observations include the full six minutes in each case.

### Who chose the contents of a basket?

A staff member could release a reservation at checkout and put goods in another person's basket. In a controlled test Nico released a bottle of milk. The shop attributed a pickup worth $62 to Rosa before she acted. The bill could still balance.

The [checkout audit](../packages/model/src/measure/checkout-evidence.ts) reports `basketSelections` in the timeline summary. Look at the event immediately after the pickup. Check for a successful command at the same time and place and an item-specific result. Distinguish a shopper's own choice from a historical clerk release. Leave incomplete or inconsistent evidence unresolved. This check remains separate from accounting. In 54 development recordings through V94, ten selections had a take receipt and one had the shopper's own collection at checkout. An independent pass through the raw events agreed. The clerk case comes from the controlled test.

After `1bcaef4ce` the release names the customer who can collect the item. Only their own successful pickup adds it to their basket. A reassignment keeps the reservation behind the till. A live reservation made by handle belongs to that person even when a second customer has the same name. In `ddf9b7e2f` a clerk standing in an aisle cannot inspect or operate the till. A posted reservation may exist before opening. A fresh request cannot use a delivery that has yet to arrive.

### Results with the decision still open

Llama 3.2 3B on 06, 360 seconds. Each column is one development run. The control uses `e96db7818`, V94 uses `1dc744fe1` and V95 uses `960cdccaf`. V93 had an extra provider turn number on a local close and is excluded.

| Recorded | V92 | V94 | V95 |
| --- | ---: | ---: | ---: |
| Decisions opened and closed | 84 | 113 | 100 |
| Commands matched to responses | 116 | 114 | 142 |
| Refused commands | 1 | 1 | 1 |
| Spoken starts | 3 | 5 | 7 |
| Confirmed handling effects | 33 | 16 | 41 |
| Additional effects for one person in the same second | 13 | 0 | 0 |
| Pairs of effects one second apart | 0 | 0 | 17 |
| Direct offers | 9 | 0 | 13 |
| Offers with verified takes | 3 | 0 | 2 |
| Personal payments | 0 | 0 | 0 |

No blank or empty speech response occurred. No decision remained open at cutoff. No handling effect occurred in the final four seconds, so the end-of-run close is covered separately by a controlled test. V92 and V95 matched for 61 initial events and 28 frames. Twelve of the thirteen residents had different event histories by the end.

All four readers preferred V92 to V94, then a separate four preferred V95 to V92 with moderate confidence. This covers two presentations in both orders of the same six minutes. The readers noticed that Nico went to the dairy case two seconds after Lucía's request. What followed still needs attention. She offered him a drawing book and a card, then picked up milk herself. He offered cash and quoted $62 for the milk. She took another unit and later told him she already had it. A request and a relevant walk were real. Neither proves that he served her. All three runs still had speech without a listener.

On Qwen 02 the V95 control comparison produced the same 966 events, 360 frames, 130 commands and 88 spoken starts as the earlier pair. All eight presentation files matched the earlier files byte for byte. Retain the original four ties only once. There was no handling action to evaluate.

### A repeat can move across the clock boundary

On 06, Inés, Vale and Martín accounted for four unchanged repeats in both V92 and V95. In V95 Martín's three checks landed at seconds 310, 311 and 312. The old check reported zero repeats for V95.

[The new comparison](../packages/model/src/measure/immediate-retries.ts) requires a balance event, a successful matching command, a full display, the same device and consecutive numbered responses in one decision. Another person's command can intervene. A reset, a new decision or a different intervening command by this person ends the comparison. In the timeline select **Same display in consecutive responses**. A deliberate recheck is possible. The older same-time measure can overlap and the counts must stay separate.

For a mechanical check of the counter, a second implementation read 57 raw development recordings through V95 on 08, including the invalid V93 trial for parsing only. It agreed on 329 displays out of 330 checks, 61 matched pairs and which four crossed a tick. Mara was still walking when the remaining attempt was refused. The tests also change a debt while holding cash constant and check that the displays differ.

### Next check in the kitchen and shop

Keep V95 as the comparison for V96 on Llama 3.2 3B, using 06 and 08 for six minutes each. Leave the trial settings and the opportunities to check an account unchanged. A kitchen refusal should name a missing or occupied ingredient. A clerk can point to a product only while beside the viewer in the correct section. Review the first changed input or outcome, stock, gestures, what people did in response, inappropriate offers, waiting, repeated checks, payments and whether the conversation still makes sense. An unchanged case or an unvisited shop cannot support a claim of better service. Keep new seeds separate for the final integrated check.

### A second morning with the decision still open

Llama 3.2 3B on development case 08, V95 first. The first 65 events and 35 frames were identical. Lucía picked up Alma's pencils in both at second 35. Her next move came at 35 in V92 and 36 in V95.

| Six minutes | V92 | V95 |
| --- | ---: | ---: |
| Decisions opened and closed | 125 | 105 |
| Commands with matching responses | 188 | 134 |
| Confirmed handling effects | 71 | 30 |
| Extra effects by a resident in the same second | 29 | 0 |
| Adjacent seconds with handling by the same resident | 0 | 9 |
| Direct offers | 20 | 1 |
| Consecutive unchanged displays | 2 | 0 |
| Personal transfers | 1 | 0 |
| Spoken starts in each minute | 0, 1, 1, 1, 1, 5 | 0, 0, 1, 0, 0, 2 |

Neither side had a blank, empty speech attempt, refused command or unfinished decision. In V92 the 29 extra effects were all from separate responses in the same decision. Afterward we still see three different belongings left in three seconds. At 09:21:16 Tomás began by setting down a book. He then put down his phone and cash.

Both activity readers and both speech readers chose V95 with moderate confidence. They pointed out the coffee, the handover of hot water and the change of subject after Inés mentioned tea. In V92 Tomás repeated his account of having already eaten today's lunch, eight seconds after saying it the first time. The [meal report](../packages/model/src/measure/situation-claims.ts) catches both lines. The reader adds that the second line follows a new response from Inés.

In V95 only Lucía's line reached any confirmed listener. Diego and Alma each heard parts despite being out of sight. In the last minute Nico addressed Mara at the checkout while she was at home. Inés called to Tomás after he left. Both had already received a cue about seeing nobody within speaking range. An absent visible listener and an absent audible listener are different observations. This is weak evidence about sustained dialogue.

### Reproducing the second morning

On V95 a local completion for Tomás at second 79 must precede Julián's move. On V92 a draft from second 241 entered the mailbox at second 254, after Martín woke but before he moved. An immediate reply in the reconstruction let the move win the race and later changed Bruno's sight identifiers.

The [offline scheduler](../packages/noopolis/scripts/recorded-endpoint.ts) now yields an event loop turn and allows a pending send to settle before the first command on its tick when the recorded dispatch came first. This ordering aid alone establishes nothing. We still compare the world and frames byte for byte. Two fresh reconstructions per side reproduced all 701 events, 360 frames and 134 requests in V95 and the first 876 events, 348 frames and 184 requests in V92. The V92 reconstruction stops before private reflection. On each side the reconstructed requests also agreed with each other. The original prompts were not retained.

### Kitchen and shop results

On Llama 3.2 3B, case 08, V95 and V96 reproduced the same 701 events, 360 frames and 134 commands. The four counterbalanced readings showed identical material. No new votes.

On 06 they shared 225 events and 104 frames. At second 104 Tomás tried to make mate. The earlier response advised him to check the fridge. He did. The new response told him the kitchen was out of yerba. He chose to cook. This was the only refused command on either side. Replay repeated twice up to the first private reflection in V96, covering 465 events, 284 frames and 95 requests.

| Six minutes on 06 | V95 | V96 |
| --- | ---: | ---: |
| Decisions | 100 | 105 |
| Commands | 142 | 153 |
| Spoken lines | 7 | 6 |
| Confirmed handling effects | 41 | 51 |
| Extra effects within a second | 0 | 0 |
| Adjacent seconds with handling by the same resident | 17 | 22 |
| Consecutive unchanged displays | 4 | 6 |
| Direct offers | 13 | 18 |
| Basket additions | 2 | 1 |
| Checkout payments | 0 | 0 |

Both full readings and both speech readings favored V95 with moderate confidence. Nico quoted a price in V95 and Lucía corrected him. In V96 he asked for the milk like a shopper. Neither was satisfactory. In V95 Lucía picked up the same milk twice and Nico offered her cash. In V96 he offered her a book and she offered him a book, her phone and sanitizing spray. A factual improvement in the kitchen can coexist with poorer conversation later. The first change also precedes the shop, so this comparison cannot isolate the effect of a shelf gesture.

At second 271 in V96 Lucía put a bottle of milk in her basket. Nico's next observation at 272 mentioned her drawing book and debit card. The shelf choice to point out that milk was present at 272, 278, 279, 284, 285 and 286, but he never used it. The controller had not shown him that the customer next to him had just picked up the milk.

### Can clearer wording help without taking choices away?

Two separate diagnostic changes to the final line of the last user message. Only the applicable line changes. All action arguments, choices, contact names, sampling settings and earlier messages stay as reconstructed. The pair never acts on the world.

- At the opening decision with nobody visibly in speaking range, test “Choose one action. The names you know are contacts. Speaking aloud only carries nearby, even if you use someone's name. You can carry on or wait. Reply in JSON.”
- For the next response within a decision after a successful take, hand, personal transfer or balance lookup, test “You have the result of your action. If you still have something to do or say, choose it now. Otherwise wait. Reply in JSON.”

Use Llama 3.2 3B with the digest from the live observations. Start with V95 on 08 and 06 then V92 on 08 and 06. Use all qualifying requests through the last complete decision before the first missing reflection, respectively 360, 124, 348 and 120 seconds. Keep the first copy of an identical request. Alternate which version of the line is tried first within each group. Check that restoring the final line restores the full original request, then validate both replies against the original schema. Count every missed control reproduction and exclude it from attribution. Keep trial replies out of the recordings.

Separate directed speech, overheard calls, unaddressed speech, texts, waits, physical choices, personal offers, payments, repeated commands and invalid replies. Look for lost audible conversations, new gratuitous transfers or shutdown after a valid initial step. A changed action in a fixed context can justify a live check only. Do not adopt either change for reducing one count alone.

The four source runs supplied 211 qualifying requests with 55 duplicates. The 156 distinct unaltered requests all reproduced the original decision and all 156 alternatives were valid. The changed instruction preserved 24 of 68 opening decisions and 50 of 88 follow-ups exactly.

| Choice in the same past context | Original | Changed |
| --- | ---: | ---: |
| Opening speech with an addressee | 5 | 13 |
| Opening speech without an addressee | 0 | 3 |
| Opening messages | 1 | 4 |
| Opening personal transfers | 1 | 0 |
| Follow-up speech aloud | 7 | 16 |
| Follow-up offers | 13 | 11 |
| Follow-up balance lookups | 4 | 7 |
| Repeat of the exact preceding command | 5 | 7 |

In three opening cases someone heard the original words despite being out of sight. All three alternative choices lost the original addressee. The original unheard call from Nico kept its addressee. Inés's unheard call became a pickup. Alma's transfer became a move. On follow-ups, three new offers appeared, including two personal belongings, even as the total fell. One new offer replaced a line that a person had heard. All 32 alternative spoken choices used normal volume.

Retain the original cue. Neither change solved the observed problem. Only the original actions ran, so we have no hearing, acceptance or later outcomes for any of the alternatives.

### Telling the cashier what a customer did

V97 records who was next to the shopper and awake when a pickup or return succeeded. Each observer may see a brief, past-tense note on their next decision, up to four notes within 120 seconds in the same store. The observation includes the event and the item. It discloses no wallet or prior basket and triggers no decision. [The check](../packages/model/src/measure/basket-visibility.ts) requires both the recorded identifier and exact text, and separately reports later, misplaced or uninvited references.

On 06 the first 427 events and 284 frames matched V96. The next event was Lucía's milk pickup at second 271, now with one witness. Nico saw it at 272. He checked his balance and offered $600, then $1 in its place. At 280 he repeated Lucía's request. She took the same milk again. By 346 he had been shown all five additions, once each. His next action transferred $10 to Rosa. That was a personal transfer, separate from the till. The cashier did not quote a price or complete a sale.

Both orders of both readings favored V96. Three choices had low confidence, one moderate. The earlier answer could sound like confirming the specific milk, and the newer scene added an unexplained cash exchange. No experiment here established that withholding a public action leads to more natural behavior. Keep its visibility as a checkable observation and evaluate how it gets used.

### Can a person reach the shelf?

A customer announced a move from produce to dairy and took milk one second later in an earlier ten-minute run. Those sections are six metres apart. The [floor](../packages/model/src/bundles/grocery-floor.ts) already located them for sound. The new [movement check](../packages/model/src/measure/aisle-reach.ts) uses the city's default pace of 1.34 m/s as a reference. It is an assumption about the simulation. The trip starts at the recorded move and the result describes the pickup. A delay in picking up an item cannot establish an actual arrival time.

Before V97, 143 related one-second recordings yielded 576 pickups. Two independent calculations agreed on the start, distance and elapsed time of all 557 comparable pickups. The other 19 lacked a reliable origin or matching leg. With the reference pace, 67 were early across 29 recordings. With 2 m/s, 47 remained early across 21. With 3 m/s, 24 remained early across 13. Do not silently assign an entrance when the start is absent.

V98 advances the shopper between the known coordinates, with no access to the shelf, its stock or handoffs in advance. Direct speech can continue. The shelf is sampled when the shopper reaches it. [Arrival evidence](../packages/model/src/measure/aisle-trips.ts) separately pairs departures and arrivals regardless of whether anything was picked up. It checks the advertised duration, the layout and the first observable frame. It distinguishes a cut, an interruption, missing timing and a later arrival. Two spot records no longer read as two separate walks.

### What happened during the walk

On case 06 the first 379 events and 238 frames matched V97. Lucía left the entrance at second 238. The dairy case is about 10.63 metres away. She reached it eight seconds later and picked up milk at 265. All four pickups came after arrival. Nico stayed by the till, so none of the four pickups or two returns was shown to him. No one paid.

At 238 Lucía asked whether there was milk. Nico asked if she was ready to pay at 239, before he received her words at 240. She answered yes at 245, before reaching the shelf or taking anything. Only a voice was recorded for him on that answer. He checked his balance three times at 241–243. At 284 Lucía returned one milk and selected another, then took eggs at 312 and butter at 334. At 352 she returned the second milk and called out again.

Both full readings preferred V98. Both speech readings preferred V97. All four had moderate confidence. Avoiding an odd exchange in the aisle came with an unanswered question and an early claim of readiness. Two adjacent lines can sound like a question and answer even when the speaker has yet to hear the question.

| Six minutes on 06 | V96 | V97 | V98 |
| --- | ---: | ---: | ---: |
| Decisions opened and closed | 105 | 109 | 105 |
| Commands with matching responses | 153 | 162 | 150 |
| Spoken starts per minute | 0, 2, 0, 1, 3, 0 | 0, 2, 0, 1, 3, 0 | 0, 2, 0, 3, 1, 1 |
| Direct offers | 18 | 21 | 12 |
| Consecutive unchanged displays | 6 | 5 | 6 |
| Personal transfers | 0 | 1 | 0 |
| Pickups | 1 | 5 | 4 |
| Verified checkout payments | 0 | 0 | 0 |

Each had one refusal and one spoken line without a recorded listener. All responses were present. Repeating reconstruction twice through 284 frames recovered 472 events and 97 commands for V97, 445 and 89 for V98. Each stops before a private reflection.

The old handling count reported zero extra effects in one second in all three. It covered 51, 57 and 44 confirmed effects respectively. It missed that the shelf return and the next pickup at 284 came from separate responses inside a single second. [The audit](../packages/model/src/measure/handling-rounds.ts) now includes shelf pickups and returns. On the same recordings it confirms 52, 62 and 50 effects, with one extra effect in V98 at 284 and none in the other two. On these recordings the recorded and confirmed counts agree: 52 of 52, 62 of 62 and 50 of 50. The controller now gives [each shelf action its own second](../packages/builder/scripts/society-handling-pace.test.ts), between replies and inside one reply that asks for several. No recording has been made with that change yet.

What this check cannot show:

- It counts per person and per second. It misses one person returning a carton while another takes it in the same second.
- It sees a swap over two seconds only as adjacent, and only when a tick is one second. A longer gap shows nothing. With longer ticks only the same-second count works, and the controller adds no pause.
- After the change an ordinary swap is listed as one second apart. That is the expected pace and no failure.
- Two effects before one receipt, or a receipt in a later tick, stay unconfirmed. Report the recorded and the confirmed count together.
- A recording replays only with the engine that made it. With the current one V98 differs from second 284. Compare the new pace with new baselines.

### How many things can someone be holding out?

At second 280 of V97 Nico saw Lucía offering him a drawing book, debit card, phone, book and spray bottle simultaneously. At 346 he saw the same five and cash. She had used her phone at 300. An item's presence in a menu, an offer and a completed exchange are three different events.

[The display check](../packages/model/src/measure/offer-displays.ts) matches each displayed item to the latest offer with that label in the same place within 180 seconds. A pickup, withdrawal, move, sleep or new session can invalidate a match. It preserves unresolved displays where a name or identifier cannot be matched. In 144 related recordings through V97, 415 of 463 observed groups could be reconciled exactly. Twelve matched groups across eight recordings had more than two distinct items. These development recordings share scenarios and cannot estimate how common such behavior is in people.

V99 assumes a resident can extend two distinct objects at once. The same object can be visible to multiple people. A successful action requiring a free hand can withdraw the oldest offer. Using the offered phone withdraws it. A failed action preserves the offer, and drawing something back does not transfer it. A carried object can remain in inventory. This is a modeling convention. Check [the held objects](../packages/builder/scripts/society-offer-hands.test.ts) and account for the withdrawal when reviewing the outcome.

### Still to test

Compare V98 (`0710b0a5a`) with V99 (`bafd1415e`) on case 06 before changing how the options are described. Inspect both participants' views, completed transfers, repeated activity, and what actually followed their spoken commitments. Neither a pause between two commands nor the disappearance of an offer establishes better conversation.

Separately compare the same 220 distinct requests containing an offer option using the existing hand command and three explicit commands for an offer, a deposit or a return. Keep the available item and destination pairs, history and sampling fixed. Alternate presentation order within opening decisions and follow-ups. Exclude a pair from attribution if its control fails to reproduce. Report such misses and invalid replies. Check for losses of speech that someone heard, completed handoffs and new personal payments. Only the original choices have actual outcomes.

Keep cases 10 and 11 separate until the final integrated comparison. Repeat the full verification on the reviewed revision. The targeted suites and these observations cannot establish overall human realism.
