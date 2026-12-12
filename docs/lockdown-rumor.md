# The lockdown rumor

A rumor in Palacio Raggio, Avenida Rivadavia 4498, Almagro, from Wednesday 25 March 2020: "the supermarket is
running out of toilet paper". 68 residents in 36 flats. Someone repeats it only after hearing it from k distinct
people within 24 hours (dose-threshold contagion, Dodds and Watts 2004; Centola and Macy 2007). The conditions are
k (1 or 2) by chat (off, a group broadcast, or one-to-one forwards to the other stair). Behavior is modeled, not
validated against people. No model calls.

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
