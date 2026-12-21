# Landing video workflow

One typed shot list drives both the headless capture scripts and the static website slideshow.

## Source of truth

- Reel order (`LANDING_REEL_ORDER`): `packages/builder/scripts/landing-reel-order.ts`
- Shared export (`@noopolis/builder/landing-shots`): `packages/builder/scripts/landing-shots.ts`
- Fly-over shots: `packages/builder/scripts/landing-flyover-shots.ts`
- Street and intersection scenes: `packages/builder/scripts/landing-scene-shots.ts`
- Runnable independent-clock example shots: `packages/builder/scripts/landing-example-shots.ts`
- Shared types and timing defaults: `packages/builder/scripts/landing-shot-types.ts`
- Independent clock and weather evaluation: `packages/builder/scripts/landing-shot-clocks.ts`
- Sequence validation and slide projection: `packages/builder/scripts/landing-shot-validation.ts`
- Website projection: `website/src/data/landing-slides.ts` -> `website/src/pages/index.astro`

Edit slide order in `LANDING_REEL_ORDER` (`packages/builder/scripts/landing-reel-order.ts`). Edit a shot's label, caption, keyframes (`anchor` XYZ, `zoom`, `yaw`, `tilt`), `durationSec`, `seed`, `targetTime`, `weather`, `dissolveMs`, optional `holdMs`, or optional `clocks` in its shot entry. Both capture and the website build read that same entry.

## Independent simulation, daylight and weather clocks

Any shot can add an optional `clocks` block so simulation traffic, daylight, and weather progress at independent rates through the real renderer (no overlays or post-grading):

```ts
clocks: {
  simulationSpeed: 1, // ordinary 1x real-time trains, vehicles and walkers
  daylight: {
    startTime: "16:30",
    endTime: "20:30", // wraps forward across midnight when endTime < startTime (e.g. 23:15 -> 00:45)
  },
  weather: {
    speed: 12, // accelerated cloud drift and rain fall while traffic stays 1x
    states: ["sun", "cloud", "rain", "cloud"], // deterministic physical weather waypoints
    windTurnDeg: 28,
  },
}
```

- `clocks.simulationSpeed`: simulated seconds per real second (`(0, 300]`).
- `clocks.daylight`: optional `startTime` (defaults to `targetTime`) plus at most one of `endTime`, `sweepMinutes`, or `minutesPerSec`. Crossing midnight wraps forward cleanly (`23:15 -> 00:45` sweeps 90 minutes through `00:00`).
- `clocks.weather`: optional `speed` (`(0, 300]`), deterministic `states` (`sun`, `cloud`, `wind`, `rain`, `haze`, `overcast`, `drizzle`, `fog`, `lowcloud`), and `windTurnDeg`.
- Previews and full captures sample the exact same deterministic clock and weather waypoints at matching `t` values, and record honest rendered endpoint receipts.

## Runnable dusk and weather example

`packages/builder/scripts/landing-example-shots.ts` ships `berlin-friedrichstrasse-dusk-rain`: ordinary 1x S-Bahn trains at `08:01` rush hour paired with an independent `16:30 -> 20:30` day-to-dusk-to-dark sweep and a 12x `sun -> cloud -> rain -> cloud` shower. Pass `--examples` to list, validate, preview, record, or check it without changing the 12 production slides. Recording an example requires an isolated `--out` directory so example media never enters `website/public/landing/`:

```sh
pnpm landing:list --examples --shot=berlin-friedrichstrasse-dusk-rain
pnpm landing:record --dry-run --examples --shot=berlin-friedrichstrasse-dusk-rain --out=.local/landing-example/out --scratch=.local/landing-example/scratch
pnpm landing:preview --examples --shot=berlin-friedrichstrasse-dusk-rain --scratch=.local/landing-example/scratch
pnpm landing:record --examples --shot=berlin-friedrichstrasse-dusk-rain --out=.local/landing-example/out --scratch=.local/landing-example/scratch
pnpm landing:check --examples --shot=berlin-friedrichstrasse-dusk-rain --media=.local/landing-example/out --scratch=.local/landing-example/scratch
```

## Transition timing contract

`website/src/pages/index.astro` emits two timing attributes on every `.slide` element:

- `data-hold-ms`: duration in milliseconds before the slide begins fading out.
- `data-dissolve-ms`: duration in milliseconds of the outgoing dissolve (default `1600`, or 1.6 s) while handing off to the incoming clip.

When `holdMs` is omitted on a shot, it is derived automatically as:

```text
holdMs = round(durationSec * 1000) - dissolveMs - 400
```

Validation rejects any video shot where `holdMs + dissolveMs` leaves less than 200 ms of playback tail before the clip ends.

## Everyday commands

List all shots, coordinates, clocks, and resolved timings without launching Chrome:

```sh
pnpm landing:list
pnpm landing:list --shot=paris-eiffel,rome-forum
pnpm landing:list --json
```

Validate the shot list and check shot name filters (typos and mixed valid/invalid names fail immediately):

```sh
pnpm landing:validate
pnpm landing:validate --shot=paris-eiffel
```

Inspect the exact capture, staging, and check plan without launching Chrome or writing files:

```sh
pnpm landing:record --dry-run --shot=paris-eiffel
```

Capture a fast 5-frame preview contact sheet and `preview-receipt.json` into `.local/landing-capture/preview/` without touching `website/public/landing/` or prior full-recording traces:

```sh
pnpm landing:preview --shot=paris-eiffel
```

Re-record one or more shots in an isolated pending batch, run `check-landing-media.ts` on every staged shot, and commit the whole batch atomically to `website/public/landing/` only after every selected shot succeeds:

```sh
pnpm landing:record --shot=paris-eiffel
```

Run media checks standalone on existing footage (or a custom directory):

```sh
pnpm landing:check --shot=paris-eiffel
pnpm landing:check --media=.local/landing-capture/pending/run-1/staging/paris-eiffel --shot=paris-eiffel
```

Rebuild the static website after editing metadata, order, or fade timings:

```sh
pnpm --filter @noopolis/website build
```

## Safety guarantees

- `--preview` (and `--scout`) writes only under `<scratch>/preview/` and never touches `website/public/landing/` or prior full-recording `<shot>-traffic.jsonl` traces.
- Recording writes frames, traces, and staged `.avif`, `.webp`, `.webm`, and `.mp4` files inside an isolated `<scratch>/pending/run-<pid>-<ts>/` folder.
- Every selected shot in a batch must capture, encode, and pass `--check`, and its contact sheet, traces, and `media-report.json` must stage cleanly before media and scratch artifacts are committed together in one rollback-safe transaction.
- Example shots (`--examples`) cannot be recorded into `website/public/landing/` and require an isolated `--out=<dir>`. Omitting `--examples` fails cleanly on example shot IDs.
- Point `NOOPOLIS_DIST=<dir>` at an isolated builder build directory when testing runtime capture changes without racing on `packages/builder/dist/`.
