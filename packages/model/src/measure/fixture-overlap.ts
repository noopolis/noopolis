import { EXCLUSIVE_HOME_PROPS } from "../bundles/home-equipment.ts";
import type { activityEvidence } from "./activity-evidence.ts";
import type { BehaviorTrace } from "./behavior-types.ts";
import { formatClock } from "./trace-clock.ts";

/** At the same fixture label, not necessarily using the same physical
 * object. The hard constraint for exclusive equipment lives in activityEvidence. */
export function fixtureOverlap(trace: BehaviorTrace, evidence: ReturnType<typeof activityEvidence>) {
  const invalid = new Set(evidence.errors.map(t => t.taskId));
  const records = new Map(evidence.records.map(r => [r.taskId, r]));
  const work: { agent: string; place: string; room: string; prop: string; zone: string | undefined; label: string;
    tool: string | null; material: string | null; t: number; until: number; depicted: boolean }[] = [];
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
    const depicted = record.depictedSec === record.expectedSec;
    for (const a of work) {
      if (a.prop !== prop || a.agent === agent || a.place !== place || a.room !== room ||
          (zone && a.zone && zone !== a.zone) || a.until <= t || until <= a.t) continue;
      const from = Math.max(a.t, t), stop = Math.min(a.until, until);
      overlaps.push({ earlier: Math.min(a.t, t), t: from, clock: formatClock(from), until: stop, seconds: stop - from,
        first: a.agent, second: agent, firstTask: a.label, secondTask: label, place, room, zone: zone && a.zone ? zone : null,
        tool: tool && a.tool ? tool === a.tool ? "same" : "different" : null,
        material: material && a.material ? material === a.material ? "same" : "different" : null,
        prop, exclusive: EXCLUSIVE_HOME_PROPS.has(prop), bothDepicted: depicted && a.depicted });
    }
    work.push({ prop, agent, label, place, room, zone, tool, material, t, until, depicted });
  }
  return { usableStarts: work.length, skipped, overlaps };
}
