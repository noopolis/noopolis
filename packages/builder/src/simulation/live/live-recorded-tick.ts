// One playback line per tick: what the timeline replays and a downloaded session holds.
import type { LiveStep } from "./live-types.ts";

export function recordedTick({ frame, sample, events, actions, messages, actResults }: LiveStep): string {
  // A recording keeps where each vehicle is, not how it moved there.
  const vehicles = frame.vehicles?.map((car) => {
    const vehicle = { ...car };
    for (const key of ["at", "trail", "motion", "arrivalMotion"] as const) delete vehicle[key];
    return vehicle;
  });
  return JSON.stringify({ sample, events, actions, messages, actResults, ...(vehicles?.length && { vehicles }) }) + "\n";
}
