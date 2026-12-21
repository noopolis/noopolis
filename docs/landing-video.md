# Landing video workflow

One typed shot list drives both the headless capture scripts and the static website slideshow. Use this guide to preview, re-record, verify and rebuild the 12-shot landing reel after a renderer or shot change.

## Clean-checkout quick start

### Prerequisites

- **Node.js and pnpm**: Node.js `^22.23.4 || ^24 || >=26` (`.nvmrc` pins `22.23.5`) and `pnpm@11.22.0` (`corepack enable`).
- **Headless Chrome**: Google Chrome installed on the machine (`channel: "chrome"`). On Linux GPU runners set `NOOPOLIS_GPU=1`; for software WebGL set `NOOPOLIS_SWIFTSHADER=1`.
- **Media tools on `PATH`**:
  - `ffmpeg` with `libsvtav1` (AV1 `.webm`) and `libx264` (H.264 `.mp4`) encoders
  - `ffprobe` (stream, resolution and frame cadence checks)
  - `avifenc` (`.avif` posters) and `cwebp` (`.webp` posters)

### Install and build once

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm --filter '@noopolis/builder...' build
```

Verify the shot list and CLI without launching Chrome:

```sh
pnpm landing:list
pnpm landing:validate
```

## Change one shot: edit, preview, record, check, rebuild

1. **Edit the shot**: update keyframes, timing, weather or caption in `packages/builder/scripts/landing-flyover-shots.ts` (aerials) or `packages/builder/scripts/landing-scene-shots.ts` (street passes), or reorder slides in `packages/builder/scripts/landing-reel-order.ts`.
2. **Validate and dry-run** (no browser, no files written):

```sh
pnpm landing:validate --shot=paris-eiffel
pnpm landing:record --dry-run --shot=paris-eiffel
```

3. **Preview 5 frames** into git-ignored scratch (`.local/landing-capture/preview/`) without touching `website/public/landing/` or existing traces:

```sh
pnpm landing:preview --shot=paris-eiffel
```

4. **Record and verify atomically**: captures all frames, encodes `.webm`, `.mp4`, `.avif` and `.webp`, runs `check-landing-media.ts` on the staged output, and commits the batch to `website/public/landing/` only if every selected shot passes:

```sh
pnpm landing:record --shot=paris-eiffel
```

5. **Run standalone checks** on recorded media when needed:

```sh
pnpm landing:check --shot=paris-eiffel
```

6. **Rebuild the static website** so `website/src/pages/index.astro` picks up any order, caption or timing changes:

```sh
pnpm --filter @noopolis/website build
```

## When to rebuild the renderer

- **Renderer, city map, lighting, weather, vehicle or Builder code changed**: rebuild the Builder and its workspace dependencies with `pnpm --filter '@noopolis/builder...' build` before previewing or recording. `capture-landing-media.ts` serves the built static bundle from `packages/builder/dist/`. To avoid racing on shared `packages/builder/dist/`, build to an isolated folder and set `NOOPOLIS_DIST=<dir>`.
- **Only shot files changed** (`landing-*-shots.ts`, `landing-reel-order.ts`): no builder rebuild is needed; the landing scripts read those TypeScript files directly.
- **Metadata, reel order, `portraitFocusX` or timing changed**: run a site-only rebuild (`pnpm --filter @noopolis/website build`, or pass an isolated `--outDir`) with no re-recording.

## Traffic and station trace files

Three street shots declare live motion promises verified by `packages/builder/scripts/check-landing-media.ts`:

- `berlin-alexanderplatz` (`expectIntersectionTraffic`)
- `berlin-friedrichstrasse-platform` (`expectTrainStation`; supports locked or moving cameras)
- `berlin-alexanderplatz-crossing` (`expectIntersectionTraffic`, `lockedCamera`)

Pixels alone cannot verify world-space displacement or train arrival, dwell and exit boundaries. During recording, `capture-landing-media.ts` writes `<shot>-traffic.jsonl` into `<scratch>/` (default `.local/landing-capture/`, git-ignored). Running `pnpm landing:check` on any of these three shots requires that saved trace in the matching `--scratch` directory.

Keep traces and scratch runs isolated and out of git by using the default `.local/landing-capture` folder or passing a dedicated scratch path to both commands:

```sh
pnpm landing:record --shot=berlin-friedrichstrasse-platform \
  --scratch=.local/landing-check-run
pnpm landing:check --shot=berlin-friedrichstrasse-platform \
  --scratch=.local/landing-check-run
```

## Visual review checklist

Inspect `<scratch>/preview/` contact sheets and recorded clips for these checks before committing media:

- **Portrait crop (mobile)**: the landing stage uses `object-fit: cover; object-position: center`, cropping left and right edges on phones. Confirm the main landmark, street crossing or S-Bahn train stays centered and clear of the top bar and bottom wordmark. To shift horizontal framing in portrait viewports without re-recording, set optional `portraitFocusX` (`0`..`100`, default `50`) on the shot (for example, `30` on `tokyo-marunouchi` and `38` on `new-york-midtown`); both the poster and video adopt it after a site-only rebuild (`pnpm --filter @noopolis/website build`).
- **First and last frames**: frame 0 is encoded as the `.avif` and `.webp` poster (checked to within 8 luma of clip frame 0, <= 110 KB AVIF, and <= 12 luma WebM/MP4 parity across 5 sample points). Moving fly-overs must progress cleanly (> 9 luma start-to-end difference, zero duplicate adjacent frames).
- **Dissolve and hold timing**: `website/src/pages/index.astro` emits `data-hold-ms` and `data-dissolve-ms` (default `1600` ms). Omitted `holdMs` resolves to `round(durationSec * 1000) - dissolveMs - 400`, leaving at least 200 ms of playback tail after the fade so clips never freeze mid-dissolve.
- **Train visibility and dwell (`berlin-friedrichstrasse-platform`)**: verified by `packages/builder/scripts/landing-train-dwell.ts` from the saved `<shot>-traffic.jsonl` trace (preventing static or offscreen spoofs). `TrafficCapture` measures true rendered pixel coverage every 6th frame and on the final frame (`frame % 6 === 0 || frame === lastFrame`). World distances convert city units by `CITY_UNIT` (`2.4 m`):
  - Frame 0 and final frame coverage `<= 0.2%` (`0.002`).
  - Locked cameras (`lockedCamera: true`) also require `>= 100 px` screen span; moving cameras omit the 100 px screen check and rely on world-metre travel.
  - Approach `>= 12 m` with `>= 1%` onscreen moving visibility on approach cadence frames.
  - Stable stopped dwell for at least `1 s` (`shot.fps` consecutive frames, `<= 0.12 m` per-frame step, `<= 0.36 m` total drift) with `>= 15%` stopped coverage.
  - Departure `>= 2.4 m` (final sample moving) with `>= 1%` moving visibility on departure cadence frames (or, if shorter than 6 frames, `>= 2` departing frames plus `>= 1%` dwell visibility near exit).
- **Intersection traffic (`berlin-alexanderplatz`, `berlin-alexanderplatz-crossing`)**: at least 3 passing vehicles, >= 65% visible pedestrian crossing progress, and tram/road coverage above threshold (measured in `CITY_UNIT` world metres on moving-camera `berlin-alexanderplatz` so camera pan cannot fake motion).

## Per-shot cast and eye-height tracking

- **Person-only cast (`bodyLooks`)**: any shot can opt into a capture-only `bodyLooks` mix on its `LandingShot` entry without changing production societies (most production shots keep their default cast). For a human-only cast on one shot, add:

```ts
bodyLooks: { mix: [{ look: "person", share: 1 }] },
```

  When all entries use `look: "person"` (or `"people"`), `societyForCity()` also clears non-`"person"` per-person overrides on the captured clone. Check `robots` and `bodyLooks` in `<scratch>/preview/preview-receipt.json` to confirm the rendered cast.
- **Eye-height tracking with independent clocks**: omit `lockedCamera`, author moving `keyframes` (`anchor`, `yaw`, `tilt`, `zoom`, optional `captureFov`) along the street or platform, and pair `clocks.simulationSpeed` (keeping trains and walkers at natural pace) with independent `clocks.daylight` and `clocks.weather`.
- **Framing people on mobile**: inspect `<scratch>/preview/` contact sheets for center-crop safety and set optional `portraitFocusX` (`0`..`100`, default `50`) so both poster and video keep people and trains centered in portrait viewports (site-only rebuild, no re-recording).

## Source of truth

- Reel order (`LANDING_REEL_ORDER`): `packages/builder/scripts/landing-reel-order.ts`
- Shared export (`@noopolis/builder/landing-shots`): `packages/builder/scripts/landing-shots.ts`
- Fly-over shots: `packages/builder/scripts/landing-flyover-shots.ts`
- Street and intersection scenes: `packages/builder/scripts/landing-scene-shots.ts`
- Shared types and timing defaults: `packages/builder/scripts/landing-shot-types.ts`
- Independent clock and weather evaluation: `packages/builder/scripts/landing-shot-clocks.ts`
- Sequence validation and slide projection: `packages/builder/scripts/landing-shot-validation.ts`
- Media checks: `packages/builder/scripts/check-landing-media.ts`, `packages/builder/scripts/landing-media-verify.ts` and `packages/builder/scripts/landing-train-dwell.ts`
- Website projection: `website/src/data/landing-slides.ts` -> `website/src/pages/index.astro`

## Independent clocks and separate day-to-night example

Any shot can declare an optional `clocks` block (`simulationSpeed`, `daylight`, `weather`) so traffic, daylight and weather advance at independent rates inside the real renderer (no overlays or post-grading). Crossing midnight in `daylight` wraps forward cleanly (`23:15 -> 00:45`).

`packages/builder/scripts/landing-example-shots.ts` provides a separate runnable example, `berlin-friedrichstrasse-dusk-rain` (1x `08:01` S-Bahn trains paired with a `16:30 -> 20:30` daylight sweep and a 12x `sun -> cloud -> rain -> cloud` shower). It is **not** part of the 12-shot production reel. Pass `--examples` with an isolated `--out` and `--scratch` directory; recording an example into `website/public/landing/` is blocked:

```sh
pnpm landing:list --examples --shot=berlin-friedrichstrasse-dusk-rain
pnpm landing:record --dry-run --examples \
  --shot=berlin-friedrichstrasse-dusk-rain \
  --out=.local/landing-example/out \
  --scratch=.local/landing-example/scratch
pnpm landing:preview --examples \
  --shot=berlin-friedrichstrasse-dusk-rain \
  --scratch=.local/landing-example/scratch
pnpm landing:record --examples \
  --shot=berlin-friedrichstrasse-dusk-rain \
  --out=.local/landing-example/out \
  --scratch=.local/landing-example/scratch
pnpm landing:check --examples \
  --shot=berlin-friedrichstrasse-dusk-rain \
  --media=.local/landing-example/out \
  --scratch=.local/landing-example/scratch
```

## Safety guarantees

- `--preview` writes only under `<scratch>/preview/` and never modifies `website/public/landing/` or prior `<shot>-traffic.jsonl` traces.
- Recording stages frames, traces and media inside `<scratch>/pending/run-<pid>-<ts>/` and commits the batch to `website/public/landing/` atomically only after every selected shot passes `--check`.
- Example shots (`--examples`) require an isolated `--out=<dir>` and cannot overwrite production media.
- Set `NOOPOLIS_DIST=<dir>` to capture against an isolated builder build directory.
