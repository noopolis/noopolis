// Says what the page's main thread did in its long tasks, from a Chrome trace with CPU samples (the probe's
// PROBE_TRACE): for every task over the limit, the trace events inside it and the functions its samples fell in.
// Usage: node scripts/perf-trace-blame.ts <trace.json> [limit ms, 50] [rows, 25]
import { readFile } from "node:fs/promises";

interface TraceEvent { name: string; ph: string; ts: number; dur?: number; pid: number; tid: number; id?: string; args?: Record<string, unknown> }
interface Node { id: number; parent?: number; callFrame: { functionName: string; url: string; lineNumber: number } }
interface Chunk { cpuProfile?: { nodes?: Node[]; samples?: number[] }; timeDeltas?: number[] }

const [file, limitText = "50", rowsText = "25"] = process.argv.slice(2);
if (!file) throw Error("Usage: perf-trace-blame.ts <trace.json> [limit ms] [rows]");
const limit = Number(limitText) * 1000, rows = Number(rowsText);
const parsed = JSON.parse(await readFile(file, "utf8")) as { traceEvents?: TraceEvent[] } | TraceEvent[];
const events = Array.isArray(parsed) ? parsed : parsed.traceEvents ?? [];

// The page's main thread is the renderer main thread with the most task time.
const names = new Map<string, string>();
for (const e of events) if (e.name === "thread_name") names.set(e.pid + ":" + e.tid, String((e.args as { name?: string })?.name));
const busy = new Map<string, number>();
for (const e of events) if (e.name === "RunTask" && names.get(e.pid + ":" + e.tid) === "CrRendererMain") busy.set(e.pid + ":" + e.tid, (busy.get(e.pid + ":" + e.tid) ?? 0) + (e.dur ?? 0));
const main = [...busy].sort((a, b) => b[1] - a[1])[0]?.[0];
if (!main) throw Error("no renderer main thread in the trace");
const onMain = (e: TraceEvent): boolean => e.pid + ":" + e.tid === main;
// The stretch each task fell in, by the last "lag:" mark the probe left before it.
const marks = events.filter((e) => e.name.startsWith("lag:") && e.ph !== "e").sort((a, b) => a.ts - b.ts);
const stretch = (ts: number): string => marks.filter((m) => m.ts <= ts).pop()?.name.slice(4) ?? "load";
// BLAME_STRETCH=<name> keeps only the tasks of that stretch.
const only = process.env["BLAME_STRETCH"];
const tasks = events.filter((e) => onMain(e) && e.name === "RunTask" && (e.dur ?? 0) > limit && (!only || stretch(e.ts) === only)).sort((a, b) => a.ts - b.ts);

// CPU samples of the main thread's profile, as [time, leaf node id].
const nodes = new Map<number, Node>(), samples: [number, number][] = [];
let profileId: string | undefined, clock = 0;
for (const e of events) {
  if (e.name === "Profile" && onMain(e)) { profileId = e.id; clock = Number((e.args?.["data"] as { startTime?: number })?.startTime ?? e.ts); }
  if (e.name !== "ProfileChunk" || e.id !== profileId) continue;
  const data = e.args?.["data"] as Chunk | undefined;
  for (const node of data?.cpuProfile?.nodes ?? []) nodes.set(node.id, node);
  const ids = data?.cpuProfile?.samples ?? [], deltas = data?.timeDeltas ?? [];
  ids.forEach((id, i) => { clock += deltas[i] ?? 0; samples.push([clock, id]); });
}
samples.sort((a, b) => a[0] - b[0]);
const label = (node: Node): string => {
  const { functionName, url, lineNumber } = node.callFrame;
  return (functionName || "(anonymous)") + " " + ((url ?? "").split("/").pop()?.split("?")[0] ?? "") + ":" + ((lineNumber ?? 0) + 1);
};
const idle = new Set(["(idle)", "(program)", "(root)"]);

// BLAME_FN=<name> also lists the call paths through that function, to find who asks for it.
const follow = process.env["BLAME_FN"], paths = new Map<string, number>();
const self = new Map<string, number>(), total = new Map<string, number>(), kinds = new Map<string, number>();
const add = (map: Map<string, number>, key: string, value: number): void => void map.set(key, (map.get(key) ?? 0) + value);
const step = samples.length > 1 ? (samples[samples.length - 1]![0] - samples[0]![0]) / samples.length / 1000 : 0;
console.log("main thread " + main + ", " + tasks.length + " tasks over " + limitText + " ms, " + samples.length + " samples (~" + step.toFixed(2) + " ms each)\n");
for (const task of tasks) {
  const end = task.ts + (task.dur ?? 0);
  const inside = events.filter((e) => onMain(e) && e.ph === "X" && e !== task && e.ts >= task.ts && e.ts < end && (e.dur ?? 0) > 2000);
  for (const e of inside) add(kinds, e.name, (e.dur ?? 0) / 1000);
  const local = new Map<string, number>();
  for (const [time, id] of samples) {
    if (time < task.ts || time >= end) continue;
    const leaf = nodes.get(id);
    if (!leaf || idle.has(leaf.callFrame.functionName)) continue;
    add(self, label(leaf), step);
    if (follow) {
      const chain: string[] = [];
      for (let node: Node | undefined = leaf; node; node = node.parent === undefined ? undefined : nodes.get(node.parent)) chain.push(node.callFrame.functionName || "?");
      const at = chain.indexOf(follow);
      if (at >= 0) add(paths, chain.slice(at, at + 9).join(" < "), step);
    }
    const seen = new Set<string>();
    for (let node: Node | undefined = leaf; node; node = node.parent === undefined ? undefined : nodes.get(node.parent)) {
      const key = label(node);
      if (seen.has(key) || idle.has(node.callFrame.functionName)) continue;
      seen.add(key); add(total, key, step); add(local, key, step);
    }
  }
  const top = [...local].sort((a, b) => b[1] - a[1]).filter(([, v]) => v < (task.dur ?? 0) / 1000 * 0.97).slice(0, 4)
    .map(([k, v]) => v.toFixed(0) + " " + k).join(" | ");
  console.log(((task.dur ?? 0) / 1000).toFixed(0).padStart(5) + " ms  " + stretch(task.ts).padEnd(12) + top);
}
const print = (title: string, map: Map<string, number>): void => {
  console.log("\n" + title);
  for (const [key, value] of [...map].sort((a, b) => b[1] - a[1]).slice(0, rows)) console.log(value.toFixed(0).padStart(7) + " ms  " + key);
};
print("trace events inside long tasks (inclusive)", kinds);
print("functions, self time inside long tasks", self);
print("functions, total time inside long tasks", total);
if (follow) print("paths through " + follow, paths);
