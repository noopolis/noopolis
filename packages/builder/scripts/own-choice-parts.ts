// What a worker needs besides the society itself for people who decide for themselves: one thought for each step they
// see, the tape of the run, and the morning before it.
import { livedStore } from "../src/simulation/live/index.ts";
import { livedMorning, morningElsewhere } from "./lived-morning.ts";
import { livedStamp, openLived, type LivedHead, type LivedRow } from "./lived-tape.ts";
import { observedSteps } from "./observed-steps.ts";
import { startSociety } from "./society-mind.ts";

type Run = Parameters<typeof livedStamp>[0] & Pick<Parameters<typeof openLived>[0], "seeds" | "resumeAt"> & { seed: string };
const openTape = (run: Run, post: Parameters<typeof openLived>[0]["post"]) => openLived({ project: run.seed, stamp: livedStamp(run),
  seeds: run.seeds, resumeAt: run.resumeAt, post, store: livedStore<LivedHead, LivedRow>(run.seed) });

export const ownChoiceParts = { livedMorning, morningElsewhere, observedSteps, openTape, startSociety };
export type OwnChoiceParts = typeof ownChoiceParts;
