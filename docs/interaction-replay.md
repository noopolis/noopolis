# Replay a recording and test one decision

A replay runs the recorded decisions again through the same rules. It passes only when every world event and every body frame is the same, byte for byte. Nothing leaves the machine.

## Replay

Use a sealed run in which every model response has a recorded action. Give the original project folder and the original mind, clock and body options.

```sh
pnpm --silent eval:replay "$RUN" "$PROJECT" \
  --start-minute 560 --beat-ticks 1 --llm-agents all --history-wakes 4 \
  --mind-preset deep --psyche jungian --deliberation adaptive
```

- The seed, model label, tick scale and action temperature come from the recording.
- `--engine-root` loads the code of another installed checkout. Use it when the current source differs from the run.
- `--ticks N` replays only the start. The whole recording is still verified first.
- `--sample` lists decisions for a later comparison. Keep that output private.
- For a recording made with [personal choice](personal-choice.md), add the same `--personal-choice` and `--personal-expression` options.

A request without a recorded command, an extra reflection or a different temperature stops the replay. Two responses in the same second can arrive in another order on a busy machine, which also stops it. A pass does not prove that unrecorded prompts were the same.

## Compare two wordings of one decision

`eval:decisions` keeps everything before a decision fixed and asks a local model twice, with the old and the new final line. `--dry-run` prepares and checks the cases without contacting a model.

```sh
CUE='Choose one action for this moment. Act directly when you can, or wait. If you speak, use the words you would actually say to this person now. A short reply can be enough. Reply in JSON.'
pnpm --silent eval:decisions "$RUN" "$PROJECT" --engine-root "$ORIGINAL" \
  --start-minute 560 --beat-ticks 1 --llm-agents all --history-wakes 4 \
  --mind-preset deep --psyche jungian --deliberation adaptive \
  --cue "$CUE" --batches 2 --slot T --dry-run
```

For a local inference run, replace `--dry-run` with `--local-port "$PORT" --digest "$DIGEST" --out "$TRIAL"`. Choose a local model server on 127.0.0.1 with local weights, its full model digest, and a new output directory. The model tag comes from the recording. The runner checks the digest before and after. The previous default cue must match the entire final line of each request. Use `--original` for a different original line. The default `--batches 1` selects up to 18 cases. `--slot H` or `--slot T` selects the corresponding position in the balanced orders. All other settings and the seed are identical in each pair. None of these submissions enters a live trajectory.

Treat the directory as private. The program saves counts and command positions, both reader sheets and their key. The sheets include local utterances and attempted actions. Nonlocal messages, private deliberation, hidden words, full requests and failed replies are omitted. A result lacks a usable pair if either response is empty, invalid, unfinished or unavailable. Preserve these failures in the denominator. Count identical decisions separately and read the number of exact matches to the original even for the baseline. A low match rate casts doubt on an interpretation about those particular decisions.

Give `first.txt` and `second.txt` to separate readers. Each votes in case order with A, B, T for a tie or U for unclear, one letter per case without spaces. The order of cases stays fixed. The alternatives reverse. To check both complete ballots against the saved sheets and key, run `pnpm --silent eval:decisions --score "$TRIAL" --first "$VOTES_ONE" --second "$VOTES_TWO"`. Score only a completed trial with `result.json`. Review disagreements, the strongest objection and omitted evidence separately.

## Observe choices during a local run

Use the [local observer](../packages/noopolis/scripts/interaction-observe.ts) with an installed engine and a local model whose digest is known. It starts inference and writes a normal recording. It never starts a server or downloads a model.

```sh
umask 077
pnpm --silent eval:observe "$PROJECT" --engine-root "$ORIGINAL" \
  --out "$NEW_RUN" --model "$MODEL" --local-port "$PORT" --digest "$DIGEST" \
  --seed "$SEED" --ticks 600 --sim-seconds-per-tick 1 --beat-ticks 1 \
  --start-minute 560 --llm-agents all --history-wakes 4 --mind-preset deep \
  --psyche jungian --deliberation adaptive --choices > "$REPORT"
```

Use an unused recording path and a separate new report path outside it. The report is local evidence. It includes the run settings and world digests, usage, request coverage and pickup results. Omit `--choices` to suppress the per-command physical menus. The observer uses the specified loopback port, drops credentials, rejects redirects and checks the model digest before and after the run. It passes the message body to the local model and leaves each response intact for the engine. No request text or private replies are copied to the report. The recording itself still contains sensitive events.

For the matching step, require one successful request seed per recorded structured command. A successful response without a corresponding command increments `extra`. A failed transport attempt is separate, even if a retry succeeds. Other successful calls such as reflections count toward `other`. An unexpected destination, duplicated successful decision seed, missing request or inconsistent usage prevents a report. A recording may already have been sealed at that point.

With `--serial-seeded` the observer finishes one request before it starts the next and gives each unseeded call a fixed seed. Two such runs can match byte for byte. This is a diagnostic setting, separate from ordinary play.

## Where did two runs first differ?

Use `pnpm --silent eval:compare LEFT_RUN RIGHT_RUN` on two sealed structured runs, optionally with `--ticks N` to compare a common prefix. Both files in each recording must pass their manifest checks including the unused tail. Require matching scene, recorded settings, background, seed, model name and time window. Compare the actual model digests and engine commits separately.

- `world.common` counts identical parsed events in order up to the first difference. `frames.common` counts the shared prefix of frame lines, ignoring line endings. `frames.different` counts all differing frames. Changes to task identifiers can change a frame even if people look the same.
- `observations` compares each person's wake time, schedule, place and room when supplied, and observation text. `actions` compares time, verb, arguments, round and success. Read these independently of the global order. An insertion can shift a whole sequence, so only the first change per person is shown. Inspect the affected rows in the original recording. Event numbers start at one and ticks start at zero.
- `sameWakeText` compares only the observation text from the open decision in that same tick. An absent or ambiguous link is unknown. Check the incomplete row counts. Equal observation text cannot establish equal history, private reasoning, available actions or final model inputs.
