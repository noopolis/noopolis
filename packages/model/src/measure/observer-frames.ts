import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, BodySpan } from "./behavior-types.ts";
import type { indoorApproaches } from "./indoor-approaches.ts";
import { formatClock } from "./trace-clock.ts";

export type FramePair = { current: number; previous: number | null };

function at(rows: BodySpan[], tick: number) {
  let left = 0, right = rows.length;
  while (left < right) {
    const i = Math.floor((left + right) / 2);
    if ((rows[i]?.end ?? -1) <= tick) left = i + 1;
    else right = i;
  }
  const row = rows[left];
  return row && row.begin <= tick ? row : undefined;
}

/** Use only the single-owner intervals returned by bodyCoverage. A frame can
 * follow a move in the same tick. Keep its predecessor separate, with no
 * interpolation through gaps. Share samples between events on the same tick. */
export function observerFrames(trace: BehaviorTrace, cast: string[], approaches: ReturnType<typeof indoorApproaches>) {
  const start = traceStart(trace), step = trace.simSecondsPerTick;
  const known = new Map<number, number>();
  const frames: { clock: string; positions: (string | null)[] }[] = [];
  const byPerson = new Map(cast.map(agent => [agent, {
    spans: [] as BodySpan[], approaching: [] as { t: number; until: number }[],
  }]));
  for (const span of trace.body?.spans ?? []) byPerson.get(span.agent)?.spans.push(span);
  for (const walk of approaches) {
    const windows = byPerson.get(walk.agent)?.approaching;
    if (windows) for (const w of walk.windows) windows.push(w);
  }
  const people = [...byPerson.values()];
  const sample = (tick: number, t: number) => {
    const existing = known.get(tick);
    if (existing !== undefined) return existing;
    const positions = people.map(({ spans, approaching }) => {
      const b = at(spans, tick);
      if (!b) return null;
      const place = [b.place, b.zone || b.room].filter(Boolean).join(" / ");
      if (approaching.some(w => w.t <= t && t < w.until)) return "Towards " + place + " (timer)";
      const activity = b.sleeping ? "asleep" : b.stationary && b.activity === "walking" ? "stopped en route" : b.activity;
      return [place, activity].filter(Boolean).join(" · ") || "Location unrecorded";
    });
    const id = frames.length;
    frames.push({ clock: formatClock(t), positions });
    known.set(tick, id);
    return id;
  };
  const pair = (t: number): FramePair | undefined => {
    if (!trace.body?.spans.length || !step || step <= 0 || t < start || t >= start + trace.durationSec) return;
    const tick = (t - start) / step;
    if (!Number.isSafeInteger(tick)) return;
    const previous = tick === 0 ? null : sample(tick - 1, t - step);
    return { previous, current: sample(tick, t) };
  };
  return { frames, pair };
}
