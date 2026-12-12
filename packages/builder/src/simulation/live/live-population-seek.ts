import type { LiveSession, LiveStep } from "./live-types.ts";

// The coarse schedule substitutes different stop queues and vehicle clearance rules. Even one
// coarse interval can change which train a group takes. Use the same clock, commands and full
// steps as live playback. Sampling changes only how many intermediate frames the caller sees.
export function populationSteps(advance: LiveSession["step"], tick: () => number, end: number, initial: (loop: number) => LiveStep) {
  let last: LiveStep | undefined;
  const step = (loop = 0): LiveStep => last = advance(loop);
  const seekCoarse: NonNullable<LiveSession["seekCoarse"]> = (target, loop, onSample, every = 1) => {
    const from = tick(), to = Math.min(end, Math.max(from, Math.floor(target)));
    if (!Number.isInteger(every) || every < 1) throw new RangeError("Invalid sample interval");
    while (tick() < to) {
      const current = step(loop);
      if (onSample && (tick() - from) % every === 0) onSample(current);
    }
    return last ??= initial(loop ?? 0);
  };
  return { step, seekCoarse };
}
