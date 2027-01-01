# People who choose for themselves

With personal choice on, each person picks every act alone. The choice rests on that person's own needs, habits, work and ties, and on what they can see, hear or remember at that moment. No rule reads two minds, plans for a group or asks for a number of conversations. The world settles only what is physical, such as one free seat.

The option is off by default. It works for runs from the command line. The browser editor has no switch for it yet.

## Switch it on

Without a language model:

```sh
noopolis run <folder> --test-model --personal-choice plain --personal-expression personal \
  --beat-ticks 1 --sim-seconds-per-tick 1 --start-minute 560 --ticks 360
```

With a language model for the wording only:

```sh
noopolis run <folder> --endpoint <url> --model <id> --structured-actions \
  --personal-choice words --personal-expression personal \
  --beat-ticks 1 --sim-seconds-per-tick 1 --start-minute 560 --ticks 360
```

Both play six minutes from 09:20. In `words` mode the model picks one of the lines that the facts support. It never picks an act. If it fails or is late, the person uses a plain line. The clock does not wait for it.

## Read a decision

Each decision is recorded with the facts that person had, the options that were open and the reasons for the one taken. A run replays exactly with the rule that made it. Another rule version refuses the recording with a clear message.

## Where things are

| File in `packages/builder/scripts` | What it does |
| --- | --- |
| `personal-facts.ts` | What a person knows now |
| `personal-choice.ts` | How the facts are weighed |
| `personal-refusals.ts` | What a person learned from an act that did not work |
| `personal-types.ts` | The shapes that all of these share |

## Limits

- The checks used one cast and mornings of six minutes.
- Speech comes from a limited set of English sentences.
- A shut door is learned at once, before the walk to it.
- Nobody changes or forgets an intention in these runs.
