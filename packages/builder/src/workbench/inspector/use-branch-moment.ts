// The moment the live clock stands at, for a What if: its last acknowledged tick, settled only while paused and not
// stepping, with the clock minute and the people of the frame drawn for that very tick.
import * as React from "react";
import { momentDigest, type LiveMoment } from "../../simulation/live/index.ts";
import { subscribePlayback, subscribeViewFrames, type PlaybackNote } from "../shared/index.ts";

export interface Moment {
  tick: number;
  minute: number | undefined;
  settled: boolean;
  live: LiveMoment | undefined;
  /** Who stood in a place, by place id, in the paused frame. */
  present: Record<string, string[]> | undefined;
}

type DrawnAgent = { id: string; place?: string; at?: number[] };
const isDrawnAgent = (agent: unknown): agent is DrawnAgent => !!agent && typeof agent === "object" && typeof (agent as { id?: unknown }).id === "string";

/** Who stood in each place, sorted, in a drawn frame. */
export function presentIn(agents: readonly DrawnAgent[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const agent of agents) if (typeof agent.place === "string") (out[agent.place] ??= []).push(agent.id);
  for (const ids of Object.values(out)) ids.sort();
  return out;
}

export function useMoment(projectId: string): Moment | null {
  const [clock, setClock] = React.useState<PlaybackNote | null>(null);
  const [drawn, setDrawn] = React.useState<{ tick: number; minute: number | undefined; agents: unknown[] | undefined } | null>(null);
  React.useEffect(() => subscribePlayback(projectId, setClock), [projectId]);
  React.useEffect(() => subscribeViewFrames(projectId, (note) => {
    const frame = note?.frame as { tick?: unknown; daylight?: { minute?: unknown }; agents?: unknown } | undefined;
    if (typeof frame?.tick !== "number") return;
    const tick = frame.tick, minute = typeof frame.daylight?.minute === "number" ? frame.daylight.minute : undefined;
    const agents = Array.isArray(frame.agents) ? frame.agents : undefined;
    setDrawn((was) => (was?.tick === tick && was.minute === minute && was.agents === agents ? was : { tick, minute, agents }));
  }), [projectId]);
  return React.useMemo(() => {
    if (!clock || clock.tick === undefined) return null;
    const settled = !clock.running && !clock.busy && drawn?.tick === clock.tick;
    // The drawn frame of the paused tick, digested as arm A's frame at the moment is: who stands where, to the coordinate.
    const agents = settled ? drawn?.agents : undefined;
    const valid = agents && agents.every(isDrawnAgent) ? agents : undefined;
    return { tick: clock.tick, minute: drawn?.tick === clock.tick ? drawn.minute : undefined, settled,
      live: valid ? { tick: clock.tick, digest: momentDigest({ tick: clock.tick, agents: valid }) } : undefined, present: valid ? presentIn(valid) : undefined };
  }, [clock, drawn]);
}
