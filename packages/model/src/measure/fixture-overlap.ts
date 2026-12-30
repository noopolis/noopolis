import { fixtureChanges } from "./fixture-changes.ts";
import { EXCLUSIVE_HOME_PROPS } from "../bundles/home-equipment.ts";
import { traceStart, type activityEvidence } from "./activity-evidence.ts";
import type { BehaviorTrace, BodySpan, TaskEvent } from "./behavior-types.ts";
import { formatClock } from "./trace-clock.ts";

// The audit has already removed ambiguous frames. Intersect only the
// spans within this meeting. A gap earlier in a long task is irrelevant.
function sightings(trace: BehaviorTrace) {
  const start = traceStart(trace), step = trace.simSecondsPerTick;
  const spans = new Map<string, BodySpan[]>();
  for (const s of trace.body?.spans ?? []) {
    if (!s.taskId || s.sleeping) continue;
    const list = spans.get(s.taskId) ?? [];
    list.push(s);
    spans.set(s.taskId, list);
  }
  return (task: TaskEvent) => !trace.body?.frames || !step ? null
    : (spans.get(task.taskId) ?? []).filter(s => s.agent === task.agent && s.activity === task.label
      && s.place === task.place && s.room === task.room && (!task.zone || s.zone === task.zone))
      .map(s => ({ from: start + s.begin * step, to: start + s.end * step }));
}

type Spans = ReturnType<ReturnType<typeof sightings>>;

function jointSeconds(a: Spans, b: Spans, from: number, stop: number) {
  if (!a || !b) return null;
  let seconds = 0, i = 0, j = 0;
  while (i < a.length && j < b.length) {
    const x = a[i], y = b[j];
    if (!x || !y) break;
    seconds += Math.max(0, Math.min(x.to, y.to, stop) - Math.max(x.from, y.from, from));
    if (x.to <= y.to) i++;
    if (y.to <= x.to) j++;
  }
  return seconds;
}

/** At the same fixture label, not necessarily using the same physical
 * object. The hard constraint for exclusive equipment lives in activityEvidence. */
export function fixtureOverlap(trace: BehaviorTrace, evidence: ReturnType<typeof activityEvidence>) {
  const invalid = new Set(evidence.errors.map(t => t.taskId));
  const records = new Map(evidence.records.map(r => [r.taskId, r]));
  const work: { agent: string; place: string; room: string; prop: string; zone: string | undefined; label: string;
    tool: string | null; material: string | null; t: number; until: number; depicted: Spans }[] = [];
  const spans = sightings(trace);
  const overlaps = [];
  let skipped = 0;
  for (const task of trace.tasks ?? []) {
    if (task.kind !== "start") continue;
    const { prop, taskId, t, place, room, zone, agent, label } = task;
    const record = records.get(taskId);
    if (!prop || !taskId || !place || !room || !agent || invalid.has(taskId) || !record ||
        record.status === "unverified" || record.expectedSec <= 0) {
      skipped++;
      continue;
    }
    const until = t + record.expectedSec, tool = task.toolId || null, material = task.materialId || null;
    const depicted = spans(task);
    for (const a of work) {
      if (a.prop !== prop || a.agent === agent || a.place !== place || a.room !== room ||
          (zone && a.zone && zone !== a.zone) || a.until <= t || until <= a.t) continue;
      const from = Math.max(a.t, t), stop = Math.min(a.until, until);
      const jointSec = jointSeconds(a.depicted, depicted, from, stop);
      overlaps.push({ earlier: Math.min(a.t, t), t: from, clock: formatClock(from), until: stop, seconds: stop - from,
        first: a.agent, second: agent, firstTask: a.label, secondTask: label, place, room, zone: zone && a.zone ? zone : null,
        tool: tool && a.tool ? tool === a.tool ? "same" : "different" : null,
        material: material && a.material ? material === a.material ? "same" : "different" : null,
        prop, exclusive: EXCLUSIVE_HOME_PROPS.has(prop), jointSec, bothDepicted: jointSec === stop - from });
    }
    work.push({ prop, agent, label, place, room, zone, tool, material, t, until, depicted });
  }
  return { changes: fixtureChanges(trace, evidence), usableStarts: work.length, skipped, overlaps };
}
