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
