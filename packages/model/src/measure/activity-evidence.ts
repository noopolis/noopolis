import type { BehaviorTrace, BodyRecord, BodySpan, TaskEvent } from "./behavior-types.ts";

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => typeof v === "string" ? v : "";

/** Stream frames into constant-state intervals. Never interpolate through missing observations. */
export function bodyRecorder() {
  const record: BodyRecord = { frames: 0, spans: [] };
  const last = new Map<string, BodySpan>();
  let previousTick = -1;
  return {
    record,
    ingest(input: unknown) {
      if (!obj(input)) throw Error("Invalid body frame");
      const frame = obj(input.frame) ? input.frame : input;
      const tick = frame.tick ?? input.tick;
      if (typeof tick !== "number" || !Number.isSafeInteger(tick) || tick <= previousTick || !Array.isArray(frame.agents)) {
        throw Error("Invalid or unordered body frame");
      }
      previousTick = tick;
      record.frames++;
      for (const a of frame.agents as unknown[]) {
        if (!obj(a) || typeof a.id !== "string") throw Error("Missing body id");
        const prev = last.get(a.id);
        if (prev && prev.end > tick) throw Error("Duplicate body in frame");
        const place = str(a.place), room = str(a.room), activity = str(a.activity), sleeping = a.sleeping === true, taskId = str(a.taskId);
        if (prev && prev.end === tick && prev.place === place && prev.room === room && prev.activity === activity
            && prev.sleeping === sleeping && prev.taskId === taskId) {
          prev.end++;
          continue;
        }
        const span = { agent: a.id, place, room, activity, sleeping, taskId, begin: tick, end: tick + 1 };
        record.spans.push(span);
        last.set(a.id, span);
      }
    },
  };
}

export function taskEvent(ev: Record<string, unknown>, at: Pick<TaskEvent, "agent" | "place" | "room" | "t" | "clock" | "seq">): TaskEvent {
  const duration = ev.durationSec;
  return {
    ...at, label: [str(ev.action), str(ev.prop) || str(ev.thing)].filter(Boolean).join(" "), taskId: str(ev.taskId),
    kind: ev.status === "completed" || ev.status === "interrupted" ? ev.status : "start",
    ...(typeof duration === "number" && Number.isFinite(duration) && duration > 0 && { durationSec: duration }),
    ...(str(ev.reason) && { reason: str(ev.reason) }),
  };
}

export const traceStart = (trace: BehaviorTrace): number => trace.startSec ?? Math.min(
  trace.state[0]?.t ?? Infinity, trace.sense[0]?.t ?? Infinity, trace.action[0]?.t ?? Infinity,
  trace.speech[0]?.t ?? Infinity, trace.mind[0]?.t ?? Infinity,
);

export const ATTEMPT_VERBS: ReadonlySet<string> = new Set(["take", "hand", "use", "go", "say"]);
export interface IdleGap { agent: string; place: string; clock: string; fromSec: number; seconds: number }

export function activityEvidence(trace: BehaviorTrace) {
  const start = traceStart(trace), end = start + trace.durationSec, step = trace.simSecondsPerTick ?? 1;
  const origins = new Map<string, TaskEvent>(), finishes = new Map<string, TaskEvent>();
  const tasks = trace.tasks ?? [], errors: TaskEvent[] = [];
  for (const task of tasks) {
    if (!task.taskId) continue;
    const map = task.kind === "start" ? origins : finishes;
    if (map.has(task.taskId) || (task.kind !== "start" && origins.get(task.taskId)?.agent !== task.agent)) errors.push(task);
    else map.set(task.taskId, task);
  }
  const spans = new Map<string, BodySpan[]>();
  for (const span of trace.body?.spans ?? []) {
    if (!span.activity || span.sleeping || span.activity === "walking") continue;
    const key = span.taskId || [span.agent, span.place, span.room, span.activity].join("|");
    const prev = spans.get(key) ?? [];
    prev.push(span);
    spans.set(key, prev);
  }
  const busy: { agent: string; from: number; to: number; place: string }[] = [];
  const starts = tasks.filter(t => t.kind === "start");
  const records = starts.map(task => {
    const finish = task.taskId ? finishes.get(task.taskId) : undefined;
    const due = task.durationSec === undefined ? undefined : task.t + task.durationSec;
    const key = task.taskId || [task.agent, task.place, task.room, task.label].join("|");
    const expectedEnd = Math.min(end, finish?.t ?? Infinity, due === undefined ? Infinity : task.t + Math.ceil((due - task.t) / step) * step);
    let depictedSec = 0;
    for (const span of spans.get(key) ?? []) {
      const begin = start + span.begin * step, stop = start + span.end * step;
      if (span.agent !== task.agent || span.place !== task.place || span.room !== task.room || (!task.taskId && (begin > task.t || stop <= task.t))) continue;
      const from = Math.max(begin, task.t), to = Math.min(stop, expectedEnd);
      if (to <= from) continue;
      busy.push({ agent: task.agent, from, to, place: task.place });
      depictedSec += to - from;
    }
    if (finish && (finish.t < task.t || (due !== undefined && (finish.t >= due + step || (finish.kind === "completed" && finish.t < due))))) errors.push(finish);
    if (finish && finish.t > task.t && finish.agent === task.agent && due !== undefined && !errors.includes(finish)) {
      busy.push({ agent: task.agent, from: task.t, to: Math.min(finish.t, end), place: task.place });
    }
    const status = finish?.kind ?? (due !== undefined && due >= end ? "censored" : task.taskId && due !== undefined ? "missing-end" : "unverified");
    if (status === "missing-end") errors.push(task);
    return { agent: task.agent, clock: task.clock, label: task.label, status, depictedSec,
      declaredSec: task.durationSec ?? null, elapsedSec: finish ? finish.t - task.t : null };
  });
  return { records, busy, errors };
}

/** Longest awake span without observed movement, speech, action or a supported task.
 * Silence has many explanations. An internal wake, wait, refused action or a timer alone supplies no evidence. */
export function awakeIdleGaps(trace: BehaviorTrace): IdleGap[] {
  type Mark = { t: number; kind: string; place: string; clock: string; until?: number };
  const byAgent = new Map<string, Mark[]>();
  const add = (row: { t: number; agent: string; place: string; clock: string }, kind: string, until?: number): void => {
    const list = byAgent.get(row.agent) ?? [];
    list.push({ t: row.t, kind, place: row.place, clock: row.clock, ...(until !== undefined && { until }) });
    byAgent.set(row.agent, list);
  };
  const start = traceStart(trace), end = start + trace.durationSec;
  for (const row of trace.state) if (row.kind !== "dwell" && row.kind !== "encounter") add(row, row.kind);
  for (const row of trace.sense) add(row, "perception");
  for (const row of trace.action) if (row.ok && ["use", "take", "hand", "pick", "bank"].includes(row.verb)) add(row, "act");
  for (const row of trace.speech) add(row, "act");
  for (const row of trace.tasks ?? []) if (row.kind === "start") add(row, "act");
  for (const row of activityEvidence(trace).busy) add({ ...row, t: row.from, clock: "" }, "active", row.to);
  const worst: IdleGap[] = [];
  for (const [agent, rows] of byAgent) {
    if (rows.every(row => row.kind === "arrive" || row.kind === "sleep")) continue;
    rows.sort((a, b) => a.t - b.t);
    let asleep = trace.asleepAtStart?.includes(agent) ?? false, moving = false, since = start, place = rows[0]?.place ?? "";
    let best: IdleGap | undefined;
    for (const row of [...rows, { t: end, place: "", clock: "", kind: "end", until: end }]) {
      if (row.kind === "perception") continue;
      if (!asleep && !moving && row.t - since > (best?.seconds ?? 0)) {
        const clock = new Date(((since % 86400 + 86400) % 86400) * 1000).toISOString().slice(11, 19);
        best = { agent, place, clock, fromSec: since, seconds: row.t - since };
      }
      if (row.kind === "sleep") asleep = true;
      if (row.kind === "wake-up") asleep = false;
      if (row.kind === "go") moving = true;
      if (row.kind === "arrive") moving = false;
      since = Math.max(since, row.until ?? row.t);
      place = row.place;
    }
    if (best) worst.push(best);
  }
  return worst.sort((a, b) => b.seconds - a.seconds || a.agent.localeCompare(b.agent));
}
