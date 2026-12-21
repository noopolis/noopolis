# Landing video workflow

One typed shot list drives both the headless capture scripts and the static website slideshow.

## Source of truth

- Fly-over shots: `packages/builder/scripts/landing-flyover-shots.ts`
- Street and intersection scenes: `packages/builder/scripts/landing-scene-shots.ts`
- Shared types and timing defaults: `packages/builder/scripts/landing-shot-types.ts`
- Sequence validation and slide projection: `packages/builder/scripts/landing-shot-validation.ts`
- Package export (`@noopolis/builder/landing-shots`): `packages/builder/scripts/landing-shots.ts`
- Website projection: `website/src/data/landing-slides.ts` -> `website/src/pages/index.astro`

Edit a shot's order, label, caption, keyframes (`anchor` XYZ, `zoom`, `yaw`, `tilt`), `durationSec`, `seed`, `targetTime`, `weather`, `dissolveMs`, or optional `holdMs` in the shot list. Both capture and the website build read that same entry.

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

List all shots, coordinates, and resolved timings without launching Chrome:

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

Capture a fast 5-frame preview contact sheet into `.local/landing-capture/` without touching `website/public/landing/`:

```sh
pnpm landing:preview --shot=paris-eiffel
```

Re-record one or more shots into staging, run `check-landing-media.ts` on the staged files, and commit to `website/public/landing/` only if capture, encoding, and checks all pass:

```sh
pnpm landing:record --shot=paris-eiffel
```

Run media checks standalone on existing footage (or a custom directory):

```sh
pnpm landing:check --shot=paris-eiffel
pnpm landing:check --media=.local/landing-capture/staging/paris-eiffel --shot=paris-eiffel
```

Rebuild the static website after editing metadata, order, or fade timings:

```sh
pnpm --filter @noopolis/website build
```

## Safety guarantees

- `--preview` (and `--scout`) never creates or modifies `website/public/landing/`.
- Recording encodes `.avif`, `.webp`, `.webm`, and `.mp4` into `.local/landing-capture/staging/<shot-id>/`.
- With `pnpm landing:record` (`--check`), quality, cadence, size (<= 1.5 MB), and traffic checks run against the staged directory before files are renamed into `website/public/landing/`.
- If capture, encoding, or verification fails, existing production footage stays untouched.
