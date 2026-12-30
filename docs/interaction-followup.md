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
