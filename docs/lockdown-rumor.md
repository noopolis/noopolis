# The lockdown rumor

A rumor in Palacio Raggio, Avenida Rivadavia 4498, Almagro, from Wednesday 25 March 2020: "the supermarket is
running out of toilet paper". 68 residents in 36 upstairs flats and the caretaker's household. In the mechanical control,
someone repeats it only after hearing it from k distinct
people within 24 hours (dose-threshold contagion, Dodds and Watts 2004; Centola and Macy 2007). The conditions are
k (1 or 2) by chat (off, a group broadcast, or one-to-one forwards to the other stair). The controls make no model calls.

**Modeled behavior, not validated human behavior.**

The model is `packages/model/src/rumor/` (see its AGENTS.md). Simfile runs it as a dynamics provider.

## Set up Simfile once

The batch runs the Simfile checkout beside this repo (`noopolis-org/simfile`), built with npm:

```sh
cd ../simfile && npm ci && npm run build
```

Simfile refuses a pnpm-linked toolchain, so use npm there. To run another build, set `SIMFILE_CLI` or pass
`--simfile=<path to dist/cli/index.js>`.

## Run the batch

From the repo root:

```sh
pnpm --filter @noopolis/model build
pnpm --filter @noopolis/builder rumor:batch
```

This runs the 6 conditions with 10 seeds each (60 runs, about 4 minutes) into `.sim/lockdown-rumor/`. Flags:
`--out=<dir>`, `--k=1,2`, `--chat=off,group,forwards` and `--seeds=10`. For one pilot run, pass
`--k=1 --chat=group --seeds=1`.

Each condition folder holds its `Simfile` and a copy of the provider source. Each seed folder holds:

- `sim/`: the Simfile run (causal ledger, frames, provenance).
- `events.jsonl` and `curves.csv`: the provider events and the share who heard and who repeat, per 5-minute tick.
- `replay.json`: the browser replay. Its frames come from Simfile and are checked against the model.
- `receipt.json`: the condition, the seed, the config hash, the noopolis and simfile commits, the event hash, and the
  check against a direct run of the model. It also gives the result and the two predictions, stated before the run.

The batch ends with `batch.json` and the chart (`chart.svg`, `chart.html` with a table, `chart.png`). To redraw the
chart alone: `node --conditions=noopolis-source packages/builder/scripts/rumor-chart.ts --out=<dir>`.

## Record one condition and replay it

Only the explicit recording command can contact an inference server. Set `OPENAI_BASE_URL` to the chosen
OpenAI-compatible endpoint and supply its key through `OPENAI_API_KEY` when needed. The default model is
Qwen3-14B-AWQ with thinking disabled. The recorder writes each answer locally. Run this from the repository root
with `BASELINE` set to the existing mechanical batch folder and `SIMFILE_CLI` set when using a separate worktree.

```sh
set -eu
: "${OPENAI_BASE_URL:?Set the inference endpoint}" "${BASELINE:?Set the existing batch folder}"
out=$(mktemp -d)
node --conditions=noopolis-source packages/builder/scripts/rumor-record.ts --out="$out" --chat=group --seed=seed-1
node --conditions=noopolis-source packages/builder/scripts/rumor-replay.ts --recording="$out/recording.json" --out="$out/run"
node --conditions=noopolis-source packages/builder/scripts/rumor-compare.ts --run="$out/run/seed-1" --baseline="$BASELINE" --out="$out"
printf '%s\n' "$out"
```

All 68 residents use the same policy. Only people reached by the rumor need a response. The three initial
carriers still start at tick -1. They choose their belief and opening line. Each listener gets one decision for all
deliveries in a five-minute tick. They see the actual speakers, their original warnings, the channels, recent
sources, distinct count and their own last reaction. There is no view of the shelf, future events or others' beliefs.

Both policies choose whether to start repeating. Belief alone has no effect on shopping or transmission.
The existing 24-hour repeat period, seeded tell and post chances, encounters, chat audience and purchases apply
to both. A later reaction can change belief but cannot restart the period. Every delivery stays in the ledger.
The last delivery per listener per tick carries the joint decision. The model's line on adoption travels with
the rumor. Other replies do not create new exposures.

`calls.jsonl` contains the exact messages, prompt hashes, observations, answers, attempt counts and token usage.
A failed request never selects a default action. After an interruption, repeat the recording command in the same
directory to reuse completed answers. A completed recording refuses to restart. Keep the calls log private.

For offline reruns use only `rumor-replay.ts` with the saved recording and a fresh output directory.
The command checks the seed, configuration, observations and event hash, then embeds only the fixed inputs in
a local provider. Simfile owns the clock, frames and ledger. Each receipt counts calls during replay only.
The recording holds the inference totals. The comparison checks the saved ledgers, all frame positions, contact
schedules and per-tick counts, then writes `curves.html`, `paired.csv` and `comparison.json`.

## Watch a run

Open the scene with `?rumor=<replay url>` to draw the building cutaway over the world. Optional parameters:
`rumorSpeed`, `rumorFrom` (a tick) and `rumorPaused`.

`packages/builder/scripts/rumor-shots.ts` records a run headless, frame by frame, against a dev server. The 3D scene
clock follows the replay, so one recording shows the cutaway and the street at the same minute:

```sh
node --conditions=noopolis-source packages/builder/scripts/rumor-shots.ts --origin=http://127.0.0.1:<port>/ \
  --replay=.sim/lockdown-rumor/k1-group/seed-1/replay.json --out=<dir> --seconds=30 --fps=30
```

Each session step is 5 seconds of scene time, so a clip of all three days steps the session about 52,000 times:
about 16 minutes on the 4090. Run browser jobs there with `remote-run.sh`. It has no ffmpeg, so encode the frames
locally.
