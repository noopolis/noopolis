import type { activityEvidence } from "./activity-evidence.ts";

type Activity = ReturnType<typeof activityEvidence>;
type RecordRow = Activity["records"][number];

/** Nearest ranks, also used for the human label controls. Keep the count beside every estimate. */
function summary(values: number[]) {
  const sorted = values.sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.ceil(sorted.length * q) - 1] ?? null;
  const counts = new Map<number, number>();
  for (const sec of sorted) counts.set(sec, (counts.get(sec) ?? 0) + 1);
  const common = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return { n: values.length, distinct: counts.size, p25: at(0.25), p50: at(0.5), p75: at(0.75), p90: at(0.9),
    commonSec: common?.[0] ?? null, commonCount: common?.[1] ?? 0 };
}

/** Count completed activities once, adding only the time worked before each explicit
 * resumption. A broken or missing link cannot establish a complete activity. */
function activeSeconds(rows: RecordRow[]) {
  const partial = new Map<string, number>();
  const times: number[] = [];
  for (const row of rows) {
    const spent = row.resumedFrom ? partial.get(row.resumedFrom) : 0;
    if (row.elapsedSec === null || spent === undefined) continue;
    const total = spent + row.elapsedSec;
    if (row.status === "interrupted" && row.taskId) partial.set(row.taskId, total);
    if (row.status === "completed") times.push(total);
  }
  return summary(times);
}

/** A work period can end in an interruption or keep going beyond the recording.
 * Include its original budget. Never turn either outcome into a completed duration.
 * Remaining time is a continuation, not a fresh choice. */
export function taskDurations({ records, errors }: Activity) {
  const invalid = new Set(errors.map(e => e.taskId));
  const groups = new Map<string, RecordRow[]>();
  for (const row of records) {
    const group = groups.get(row.label) ?? [];
    group.push(row);
    groups.set(row.label, group);
  }
  return [...groups].map(([label, rows]) => {
    const valid = rows.filter(r => !invalid.has(r.taskId));
    const budget = (timing?: RecordRow["timing"]) =>
      summary(valid.flatMap(r => r.timing === timing && r.declaredSec !== null ? [r.declaredSec] : []));
    const elapsed = (status: "completed" | "interrupted") =>
      summary(valid.flatMap(r => r.status === status && r.elapsedSec !== null ? [r.elapsedSec] : []));
    return { label, starts: rows.length, people: new Set(rows.map(t => t.agent)).size,
      default: budget("default"), choice: budget("choice"), remaining: budget("remaining"), unspecified: budget(),
      completed: elapsed("completed"), completedActive: activeSeconds(valid), interrupted: elapsed("interrupted"),
      censored: valid.filter(r => r.status === "censored").length,
      excluded: rows.length - valid.filter(r => ["censored", "completed", "interrupted"].includes(r.status)).length,
      fullyDepicted: valid.filter(r => r.status === "completed" && r.elapsedSec === r.depictedSec && r.depictedSec > 0).length };
  });
}
