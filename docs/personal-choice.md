# People who choose for themselves

With personal choice on, each person picks every act alone. The choice rests on that person's own needs, habits, work and ties, and on what they can see, hear or remember at that moment. No rule reads two minds, plans for a group or asks for a number of conversations. The world settles only what is physical, such as one free seat.

The option is off by default, on the command line and on the page. While it is off, nobody chooses alone and nobody falls ill: a project's outbreak (`society.contagion`) plays on the page only while people decide for themselves.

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

## On the page

Open the city, go to Simulation and turn on "People decide for themselves". It is off by default and saved in the project. A change starts the session again.

- No model runs. Each person decides with the same rules as on the command line, so the same hour comes out on both.
- The world takes a step only after everybody thought on the last one. A slow computer changes the speed, never the result.
- A person's Mind sheet shows the last choice and the facts that spoke for it.
- The timeline shows a past moment with the poses of that moment.
- A reopened session goes on as if it had never stopped: the people live the recorded steps again, from what each of them saw. This takes longer for a longer day. If the people or the rules changed meanwhile, they start with a clean memory and the page says so.

## Read a decision

Each decision is recorded with the facts that person had, the options that were open and the reasons for the one taken. A run replays exactly with the rule that made it. Another rule version refuses the recording with a clear message.

## Where things are

| File in `packages/builder/scripts` | What it does |
| --- | --- |
| `personal-facts.ts` | What a person knows now |
| `personal-choice.ts` | How the facts are weighed |
| `personal-refusals.ts` | What a person learned from an act that did not work |
| `personal-types.ts` | The shapes that all of these share |
| `personal-why.ts` | A choice and its reasons in words for the page |
| `observed-steps.ts` | One thought for each step of the world on the page |
| `lived-tape.ts` | What people saw, kept so that a reopened session goes on |

## Limits

- The checks used one cast and mornings of six minutes.
- Speech comes from a limited set of English sentences.
- A shut door is learned at once, before the walk to it.
- On the page, a jump ahead in time leaves people where they stand. Nobody lives the time in between.
- Nobody changes or forgets an intention in these runs.
