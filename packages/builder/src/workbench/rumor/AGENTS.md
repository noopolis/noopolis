# rumor

The lockdown rumor cutaway (`?rumor=<replay.json url>`): a finished batch run of `@noopolis/model`'s rumor world
(`scripts/rumor-batch.ts` writes `replay.json`) drawn over the world view. It reads, never simulates.

| File | Holds |
|---|---|
| `RumorOverlay.tsx` | Fetches and indexes the replay, plays it, answers `noopolis:rumor-seek` for frame-stepped captures. |

## Rules

- What a moment shows comes from `replayAt` in the model; `worlds/shared/view/rumor-cutaway.ts` paints it (worlds keep
  their own palettes), and this folder only plays it.
- Text on the canvas states that the behavior is modeled, not validated.
