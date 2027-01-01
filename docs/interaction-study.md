# Run an interaction study

Start with one observable question. For instance, after a parent comes back from a shop, does the child respond to something they heard? Check the recording, what was available to the child and what a reader saw. Keep these three answers separate. A person can mishear something, ignore a question or change their mind.

For matched recordings, [find the first change in each person’s decisions](interaction-replay.md#where-did-two-runs-first-differ) with `pnpm eval:compare LEFT_RUN RIGHT_RUN` before interpreting a difference between versions.

## Inspect one recording

Use Node 26 in the installed Noopolis workspace. Set `RUN` to a sealed run directory, `DESIGN` to the original project JSON and `OUT` to a new private directory. Omit `--scene "$DESIGN"` when the design is unavailable. Household comparisons then have no roster.

```sh
umask 077
mkdir -p "$OUT"
pnpm --silent eval:timeline "$RUN" --scene "$DESIGN" --summary \
  --out "$OUT/minutes.html" > "$OUT/summary.jsonl"
node --conditions=noopolis-source packages/noopolis/bin/noopolis.ts eval "$RUN" \
  --scene "$DESIGN" --pack packages/registry/evals/cognitive-realism.eval.yaml \
  --out "$OUT/audit.json"
```

Open `minutes.html`. Follow one pair from the first minute to the last, including the quiet minutes. Search for an item, look at both ends of a transfer and read past an interruption. Compare what was attempted, who heard it, what changed and what is still open when recording stops. Repeat for somebody outside the main pair. Read the audit for the exact rule, time, numerator and missing evidence. A failed check returns exit status 1. A failure to read a file can also return 1, so confirm a fresh report was written. Keep audit files private.

Select an underlined time to compare the previous body frame with the event tick for everyone in the recording. A recorded move on that tick can follow the words. A location marked “Towards” is a destination on a timer. A missing frame stays blank or says “No frame”. This is the observer's view. To check the speaker's access, switch on **Show spoken words in the speaker’s prompt** and look at earlier receipts separately. Mentioning someone does not put that person in the room.

In **Review together**, search for `repeated` and a person's name, or words from a line. For a six-word repeat with two identifiable spoken lines, the view marks every shared passage of that length or longer. Search for `own future` or `repeated action phrase` for shorter and differently worded plans. A highlighted plan includes its subject and any earlier part of the same clause. Compare the two objects and look for new listeners or an update. For two different people taking on the same job, search for `two personal offers` and check what the second person could have heard. Punctuation and accents stay visible. Use **Earlier** or **Later** to go to that exact line even if someone else spoke at the same second. The marker compares spoken words. Read the receipt beside each listener before attributing a misunderstanding.

| Observation | First thing to check |
| --- | --- |
| A long silence | Body coverage, an ongoing task, sleep, travel, a chosen wait or a missing decision |
| A very fast reply | Start and estimated end, hearing range, words actually delivered, next decision and the older conversation |
| A promise or apology | What the person knew at the time, changed plans, an attempted action, a receipt and later follow-through |
| Repeating a question | Did both people receive the exchange? Was the earlier answer recalled with the right question? |
| Matching actions in two homes | Shared events, start time, default durations and comparisons after shifting one household's clock |
| A clean score | Whether the relevant situation occurred and the required evidence exists |

### Count a model response separately from the person's decision

Save the `noopolis run` console summary with the recording. Its **Body responses** line counts the replies the agent runtime received after parsing. Each counts once, even if a reply requests several tools. A deliberate wait counts as a tool, and a request to say something empty is a subset of replies with tools. A reply without calls or nonblank text counts as blank. Text alone can be malformed or an ordinary closing remark. An incomplete observer record counts as unknown. These counts exclude local skipped completions, HTTP retries and separate calls such as private reflections.

## Check the evaluator first

```sh
pnpm --silent eval:mutations "$RUN" > "$OUT/controls.jsonl"
```

This changes copies in memory. Inspect detected faults, misses and unchanged neutral edits. The command exits with status 1 if no fault could be tried, an injected fault escaped detection or a neutral edit changed the checks. A failure that was already present and a situation that never arose are both excluded from the detection count. Use [the calibration guide](interaction-calibration.md#reproduce-the-controls) for optional public-data checks. The ordinary audit works offline.

[Corpus Ameresco and CHiME-6](interaction-calibration.md#calibration-design) supply conversation timing. [CASAS and ARAS](interaction-calibration.md#calibration-design) help check activity intervals. [EPIC-KITCHENS](interaction-calibration.md#several-pickups-in-one-second) helps test handling measurements. None measures how this particular family should sound or how much they ought to talk. The previously inspected recordings are development evidence for any new method.

## Compare a change

Write down the intended change, what would count against it, the scenes, sample count, times, seeds, model, comparison rules and review order **before** reading a candidate. Keep the first complete runs, failures and unavailable opportunities. See the [live command](interaction-calibration.md#running-a-live-comparison). Use the same exported folder for both revisions. A seed cannot fix the model's words.

With `BASE` and `NEXT` set to two sealed recordings, keep the original assessment alongside a new assessment of **both** recordings. Store the source versions and retain the recorded manifests. Inspect the integrity results. The matched check compares the recorded scene, settings, clock, model and seed. Legacy recordings without those fields cannot verify a match.

```sh
pnpm --silent eval:timeline "$BASE" "$NEXT" --scene "$DESIGN" \
  --out "$OUT/comparison.html" --summary > "$OUT/pair.jsonl"
pnpm --silent eval:blind "$BASE" "$NEXT" --scene "$DESIGN" \
  --matched --counterbalance --out "$OUT/activity"
pnpm --silent eval:blind "$BASE" "$NEXT" --scene "$DESIGN" \
  --matched --counterbalance --speech-only --out "$OUT/speech"
```

For a shorter matched observation, add `--first-sec 1200` to both `eval:timeline` and `eval:blind` for the first twenty minutes. Pick the interval before viewing the candidate. Both original streams are still checked against each manifest. The reader rebuilds observations on complete ticks before the cut, excluding later receipts, prompts and task endings. The source files stay intact. Report that the results cover a prefix.

Give one new reader each of `activity/first`, `activity/second`, `speech/first` and `speech/second`. Keep the adjacent keys, prior findings and source paths away from the readers. Use the same question in both orders. A suggested brief follows.

> Read A then B as observations only. Which feels more like everyday interaction? Track quiet stretches, the work in progress, who could know what, and whether later behavior makes sense. In a speech-only record, starts establish neither hearing nor completed actions. Cite a short exact excerpt at a precise time in each file. Give the strongest objection to your preference and one thing the measurement might miss. Separate a contradiction from missing evidence. Choose A, B, tie or unclear.

To check a disputed interpretation, generate an additional complete panel with `--decision-inputs` on the `eval:blind` command. Keep it separate from the original two readings. Use fresh readers. This view inserts the first verified appearance of a spoken line for each listener in log order, including events within a second. It requires a timed receipt and the corresponding words in the recorded decision. It prints neither private inputs nor a second copy of the speech. If no marker appears, reserve judgment. An appearance can be earlier than the last decision, and a person might respond to a different remark.

For each view, put the two independent responses into a JSON object with `first` and `second` keys. An illustrative response for **one** reader follows. Replace excerpts with actual words inside speech quotes or action text. Include a reason. Use `unclear` with empty arrays when evidence is insufficient.

```json
{
  "choice": "B",
  "confidence": "moderate",
  "A": [["09:25:13", "Where are the keys?"]],
  "B": [["09:25:18", "They're by the door."]],
  "why": "The second exchange resolves an earlier question. I cannot see anyone picking up the keys."
}
```

```sh
pnpm --silent eval:blind "$OUT/activity" --votes "$OUT/activity.json" > "$OUT/activity-result.json"
pnpm --silent eval:blind "$OUT/speech" --votes "$OUT/speech.json" > "$OUT/speech-result.json"
```

The [ballot reader](../packages/noopolis/scripts/panel-ballots.ts) checks the two-file reversal, key consistency, timestamps and exact excerpts. It handles full activity and speech panels generated above. `samePosition: "B"` means both chose the file they saw second. With reversed files they chose different runs. Ties and insufficient evidence stay separate. An exact citation does not prove the explanation. Check each allegation against the full recording and report disagreements. Different reviews of one run still describe one run.

## Check what came before a request

```sh
pnpm --silent eval:groceries "$BASE" "$NEXT" --before-checkout --as-received --out "$OUT/requests"
```

Give `first.txt` and `second.txt` to different readers. Keep the key private. Ask each for one letter per specified item in ascending case ID order. Use R for asking or agreeing to have the other person obtain it, D for declining, O for another meaning and U for unclear. The received view limits context to words available to the speaker when they chose the line or began the draft. Leaving out `--as-received` gives the prior observer view. To score, supply both strings as `--first` and `--second` with `pnpm --silent eval:groceries --score "$OUT/requests.key.json"`.

## Read more

- [People who choose for themselves](personal-choice.md) explains personal choice, how to switch it on and its limits.
- [Replay a recording](interaction-replay.md) repeats a run exactly, tests one decision and finds the first difference between two runs.
- [Checking the evaluator](interaction-calibration.md) gives the public reference data, the controls, every field of the audit and all other commands.
- [Who decides where a resident goes](interaction-controller.md) explains travel, companions, doors and what the view shows.

Keep hard contradictions visible. Keep plausible oddities in the review queue. Add a failing example and an innocent counterexample for every new instrument, then test it on an unseen recording before making a broader claim.

### Read consecutive proposals

In the [timeline](#inspect-one-recording), search for `future wording` to see a sequence of three or more adjacent located turns with that wording. Each change of speaker takes place in the same recorded room within 30 seconds. The [reader](../packages/model/src/measure/future-sequences.ts) counts a few common English forms including “I'll”, “we can” and “let’s”. It separately counts conventional openings such as “Okay” and “Sounds good”. Quoting someone or talking about ability also qualifies. It misses proposals in other languages and many English paraphrases.

The numerator counts overlapping groups of three. An uninterrupted run of five contributes three groups and one review entry. Read the wording, the number of earlier lines shown in full before the next person spoke, and any explicit use, hand, take, move or leave requests by participants between the first and last spoken starts. A command can concern a different job. A tie in onset time does not establish that the second person heard the first. Check the rest of the recording for what happened next. Missing locations and silent participation are outside this comparison.
