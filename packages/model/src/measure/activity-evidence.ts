import { formatClock } from "./trace-clock.ts";
import { EXCLUSIVE_HOME_PROPS, requiresBothHands } from "../bundles/home-equipment.ts";
import type { BehaviorTrace, BodyRecord, BodySpan, TaskEvent } from "./behavior-types.ts";

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => typeof v === "string" ? v : "";

/** Stream frames into constant-state intervals. Never interpolate through missing observations. */
export function bodyRecorder() {
  const record: BodyRecord = { frames: 0, spans: [] };
  const last = new Map<string, BodySpan>();
  const progress = new Map<string, number>(), positions = new Map<string, number[]>();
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
        const fraction = typeof a.progress === "number" && Number.isFinite(a.progress) ? a.progress : undefined;
        const progressObserved = activity === "walking" && prev?.end === tick && fraction !== undefined && progress.has(a.id);
        const before = positions.get(a.id);
        const point = Array.isArray(a.at) ? (a.at as unknown[]).slice(0, 3).filter((v): v is number => typeof v === "number" && Number.isFinite(v)) : [];
        const samePoint = !before || point.length !== 3 || point.every((v, i) => v === before[i]);
        const stationary = progressObserved && progress.get(a.id) === fraction && samePoint;
        const advancing = progressObserved && fraction !== undefined && fraction > (progress.get(a.id) ?? fraction);
        const navigation = str(a.navigation), zone = str(a.zone) || undefined;
        if (point.length === 3) positions.set(a.id, point);
        else positions.delete(a.id);
        if (fraction !== undefined) progress.set(a.id, fraction);
        else progress.delete(a.id);
        if (prev && prev.end === tick && prev.navigation === navigation && prev.stationary === stationary && prev.progressObserved === progressObserved && prev.advancing === advancing && prev.place === place && prev.room === room && prev.zone === zone && prev.activity === activity
            && prev.sleeping === sleeping && prev.taskId === taskId) {
          prev.end++;
          continue;
        }
        const span = { agent: a.id, place, room, ...(zone && { zone }), activity, sleeping, taskId, advancing, progressObserved, stationary, navigation, begin: tick, end: tick + 1 };
        record.spans.push(span);
        last.set(a.id, span);
      }
    },
  };
}

export function taskEvent(ev: Record<string, unknown>, at: Pick<TaskEvent, "agent" | "place" | "room" | "t" | "clock" | "seq">): TaskEvent {
  const duration = ev.durationSec, action = str(ev.action), prop = str(ev.prop) || str(ev.thing);
  return {
    ...((ev.timing === "remaining" || ev.timing === "choice" || ev.timing === "default") && { timing: ev.timing }),
    ...(str(ev.ingredient) && { ingredient: str(ev.ingredient) }),
    ...(str(ev.toolId) && { toolId: str(ev.toolId) }),
    ...(str(ev.zone) && { zone: str(ev.zone) }),
    ...(str(ev.resumedFrom) && { resumedFrom: str(ev.resumedFrom) }),
    ...(ev.expectsUnpack === true && { expectsUnpack: true }),
    ...at, ...(action && { action }), ...(prop && { prop }), label: [action, prop].filter(Boolean).join(" "), taskId: str(ev.taskId),
    kind: ev.status === "completed" || ev.status === "interrupted" ? ev.status : "start",
    ...(typeof duration === "number" && Number.isFinite(duration) && duration > 0 && { durationSec: duration }),
    ...(str(ev.reason) && { reason: str(ev.reason) }),
  };
}

export const traceStart = (trace: BehaviorTrace): number => {
  if (trace.startSec !== undefined) return trace.startSec;
  const first = Math.min(
    trace.state[0]?.t ?? Infinity, trace.sense[0]?.t ?? Infinity, trace.action[0]?.t ?? Infinity,
    trace.speech[0]?.t ?? Infinity, trace.mind[0]?.t ?? Infinity, trace.tasks?.[0]?.t ?? Infinity,
  );
  return Number.isFinite(first) ? first : 0;
};

export const ATTEMPT_VERBS: ReadonlySet<string> = new Set(["take", "hand", "use", "go", "say"]);
export interface IdleGap { agent: string; place: string; clock: string; fromSec: number; seconds: number }

/** Body frames cover the whole cast at each tick in headless society runs. */
export function bodyCoverage(trace: BehaviorTrace) {
  const ticks = trace.simSecondsPerTick ? Math.ceil(trace.durationSec / trace.simSecondsPerTick) : null;
  const agents = new Map<string, { begin: number; end: number }[]>();
  for (const stream of [trace.state, trace.sense, trace.action, trace.speech, trace.tasks ?? [], trace.transfers ?? [],
    trace.drafts ?? [], trace.textPresentations ?? []]) {
    for (const row of stream) if (row.agent) agents.set(row.agent, []);
  }
  // Pantry rows without a particular actor use the household as the ledger owner.
  for (const event of trace.mind) if (event.agent && (event.kind !== "pantry" || event.agent !== event.place)) agents.set(event.agent, []);
  for (const line of trace.speech) {
    for (const listener of Object.keys(line.heardBy ?? {})) if (listener) agents.set(listener, []);
  }
  for (const e of trace.transfers ?? []) {
    const other = e.kind === "hand" ? e.to : e.kind === "take" ? e.from : "";
    if (other) agents.set(other, []);
  }
  for (const span of trace.body?.spans ?? []) {
    const intervals = agents.get(span.agent) ?? [];
    intervals.push(span);
    agents.set(span.agent, intervals);
  }
  const incomplete: { agent: string; frames: number }[] = [];
  if (ticks !== null) for (const [agent, intervals] of agents) {
    let frames = 0, end = 0, invalid = false;
    for (const span of intervals.sort((a, b) => a.begin - b.begin)) {
      if (!Number.isSafeInteger(span.begin) || !Number.isSafeInteger(span.end)
          || span.begin < end || span.end <= span.begin || span.end > ticks) invalid = true;
      frames += Math.max(0, Math.min(ticks, span.end) - Math.max(end, span.begin));
      end = Math.max(end, span.end);
    }
    if (invalid || frames !== ticks) incomplete.push({ agent, frames });
  }
  return { ticks, cast: agents.size, incomplete };
}

type TaskError = TaskEvent & { issue: string };

export function activityEvidence(trace: BehaviorTrace) {
  const start = traceStart(trace), end = start + trace.durationSec, step = trace.simSecondsPerTick ?? 1;
  const origins = new Map<string, TaskEvent>(), finishes = new Map<string, TaskEvent>();
  const tasks = trace.tasks ?? [], errors: TaskError[] = [];
  const error = (row: TaskEvent, issue: string) => {
    if (!errors.some(e => e.seq === row.seq && e.issue === issue)) errors.push({ ...row, issue });
  };
  for (const task of tasks) {
    if (!task.taskId) {
      if (task.kind !== "start") error(task, "terminal without a task id");
      continue;
    }
    const map = task.kind === "start" ? origins : finishes;
    if (map.has(task.taskId)) { error(task, "duplicate task boundary"); continue; }
    if (task.kind !== "start" && origins.get(task.taskId)?.agent !== task.agent) {
      error(task, "no matching start for this actor");
      continue;
    }
    map.set(task.taskId, task);
  }
  const resumed = new Set<string>();
  for (const task of tasks) {
    if (task.kind !== "start" || (task.timing !== "remaining" && !task.resumedFrom)) continue;
    const previous = origins.get(task.resumedFrom ?? ""), stop = previous && finishes.get(previous.taskId);
    const atStart = previous && stop && previous.t === stop.t && previous.seq < stop.seq;
    const deferred = atStart && stop.reason === "typing a text" && stop.t < task.t
      && requiresBothHands(previous.prop ?? "", previous.action ?? "")
      && trace.drafts?.some(d => d.kind === "phone-draft" && d.agent === task.agent && d.t === stop.t && d.seq > stop.seq && d.seq < task.seq);
    const continued = atStart && previous.timing === "remaining" && !!previous.resumedFrom && resumed.has(previous.resumedFrom);
    if (!task.taskId || task.timing !== "remaining" || !previous || !stop || stop.kind !== "interrupted"
        || previous.agent !== task.agent || !task.place || previous.place !== task.place || !task.room || previous.room !== task.room
        || previous.toolId !== task.toolId || previous.zone !== task.zone || !task.label || previous.label !== task.label || stop.seq >= task.seq || stop.t > task.t || (previous.t >= stop.t && !deferred && !continued)
        || !previous.durationSec || !task.durationSec || resumed.has(previous.taskId)
        || Math.abs(previous.durationSec - (stop.t - previous.t) - task.durationSec) > 1e-6) {
      error(task, "resumption inconsistent with interrupted work");
    } else resumed.add(previous.taskId);
  }
  // A switch may log the replacement first. Compare half-open lifetimes after pairing both boundaries.
  const occupiedUntil = new Map<string, number>();
  const equipment = new Map<string, { agent: string; until: number }>();
  for (const task of origins.values()) {
    const until = finishes.get(task.taskId)?.t ?? Math.min(end, task.t + (task.durationSec ?? Infinity));
    const prev = occupiedUntil.get(task.agent) ?? -Infinity;
    if (until > task.t && prev > task.t) error(task, "overlapping tasks");
    occupiedUntil.set(task.agent, Math.max(prev, until));
    if (!task.prop || !task.place || !EXCLUSIVE_HOME_PROPS.has(task.prop) || until <= task.t) continue;
    if (!finishes.has(task.taskId) && task.durationSec === undefined) continue;
    const key = JSON.stringify([task.place, task.prop]), held = equipment.get(key);
    if (held && held.agent !== task.agent && held.until > task.t) error(task, "overlapping use of exclusive " + task.prop);
    if (!held || held.until <= until) equipment.set(key, { agent: task.agent, until });
  }
  // Typing ends when entry finishes, even if sending takes longer. Do not
  // extrapolate an old text without a draft or a task without boundaries.
  const typing = [];
  for (const draft of trace.drafts ?? []) {
    if (draft.kind !== "phone-draft" || !draft.durationSec || !draft.messageId) continue;
    const cancelled = trace.drafts?.find(d => d.kind === "phone-cancel" && d.agent === draft.agent && d.messageId === draft.messageId);
    const until = Math.min(end, draft.t + draft.durationSec, cancelled?.t ?? Infinity);
    for (const task of origins.values()) {
      if (task.agent !== draft.agent || task.t > until || !task.durationSec) continue;
      const from = Math.max(draft.t, task.t), stop = finishes.get(task.taskId);
      const to = Math.min(until, task.t + task.durationSec, stop?.t ?? Infinity);
      const exclusive = requiresBothHands(task.prop ?? "", task.action ?? "");
      if (to <= from) {
        // A failed ordering has no measurable length. Completion deadlines
        // are exclusive, but a same-tick cancellation has a sequence number.
        const seq = Math.max(task.seq, draft.seq);
        if (exclusive && to === from && from < Math.min(end, task.t + task.durationSec, draft.t + draft.durationSec)
            && (cancelled?.t !== from || cancelled.seq > seq) && (stop?.t !== from || stop.seq > seq))
          error({ ...task, t: from, clock: formatClock(from), seq }, "two-handed work and typing started out of order");
        continue;
      }
      typing.push({ earlier: Math.min(task.t, draft.t), agent: task.agent, taskId: task.taskId, label: task.label, messageId: draft.messageId,
        from, to, seconds: to - from, exclusive });
      if (exclusive) error({ ...task, t: from, clock: formatClock(from), seq: Math.max(task.seq, draft.seq) },
        "two-handed work overlaps text composition");
    }
  }
  const orphanTaskIds = new Set<string>();
  const spans = new Map<string, BodySpan[]>();
  for (const span of trace.body?.spans ?? []) {
    const list = spans.get(span.agent) ?? [];
    list.push(span);
    spans.set(span.agent, list);
    const origin = origins.get(span.taskId);
    if (!origin) { if (span.taskId) orphanTaskIds.add(span.taskId); continue; }
    const until = finishes.get(span.taskId)?.t ?? end;
    if (span.agent !== origin.agent || start + span.begin * step < origin.t || start + span.end * step > until) {
      error(origin, "task id depicted on another body or outside its lifetime");
    }
  }
  const busy: { agent: string; from: number; to: number; place: string }[] = [];
  const records = tasks.filter(t => t.kind === "start").map(task => {
    const finish = task.taskId ? finishes.get(task.taskId) : undefined;
    const due = task.durationSec === undefined ? undefined : task.t + Math.ceil(task.durationSec / step) * step;
    const expectedEnd = Math.min(end, finish?.t ?? Infinity, due ?? Infinity);
    const status = finish?.kind ?? (due !== undefined && due >= end ? "censored" : task.taskId && due !== undefined ? "missing-end" : "unverified");
    if (status === "missing-end") error(task, "missing terminal");
    if (finish) {
      if (finish.t < task.t || (due !== undefined && (finish.t > due || (finish.kind === "completed" && finish.t !== due)))) {
        error(finish, "terminal time inconsistent with duration");
      }
      if ((finish.place && task.place && finish.place !== task.place) || (finish.room && task.room && finish.room !== task.room)
          || (finish.zone && task.zone && finish.zone !== task.zone) || (finish.label && finish.label !== task.label) || (finish.durationSec !== undefined && finish.durationSec !== task.durationSec)) {
        error(finish, "task details changed at terminal");
      }
    }
    let depictedSec = 0;
    for (const span of spans.get(task.agent) ?? []) {
      const begin = start + span.begin * step, stop = start + span.end * step;
      const from = Math.max(begin, task.t), to = Math.min(stop, expectedEnd);
      if (to <= from) continue;
      if (!task.taskId && (begin > task.t || stop <= task.t)) continue;
      const incompatible = span.sleeping || span.activity === "walking" || (span.place && task.place && span.place !== task.place)
        || (span.zone && task.zone && span.zone !== task.zone) || (span.room && task.room && span.room !== task.room) || (span.taskId && span.taskId !== task.taskId)
        || (task.taskId && span.activity && span.activity !== task.label);
      if (incompatible) {
        if (task.taskId) error(task, "body contradicts task");
        continue;
      }
      if (!span.activity || span.activity !== task.label || (task.taskId && span.taskId !== task.taskId)
          || span.place !== task.place || span.room !== task.room) continue;
      busy.push({ agent: task.agent, from, to, place: task.place });
      depictedSec += to - from;
    }
    // Event-only recordings provide weaker support. Never fill holes in an actual frame stream.
    if (!trace.body?.frames && finish && due !== undefined && !errors.some(e => e.taskId === task.taskId)) {
      busy.push({ agent: task.agent, from: task.t, to: expectedEnd, place: task.place });
    }
    return { ...(task.timing && { timing: task.timing }), ...(task.resumedFrom && { resumedFrom: task.resumedFrom }),
      agent: task.agent, clock: task.clock, label: task.label, status, depictedSec, taskId: task.taskId,
      expectedSec: Math.max(0, expectedEnd - task.t), declaredSec: task.durationSec ?? null, elapsedSec: finish ? finish.t - task.t : null };
  });
  return { records, busy, errors, typing, orphanTaskIds: [...orphanTaskIds] };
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
  const step = trace.simSecondsPerTick ?? 1;
  for (const span of trace.body?.spans ?? []) {
    const t = start + span.begin * step;
    const mark = { agent: span.agent, place: span.place, t, clock: "" };
    if (span.sleeping || span.advancing) add(mark, "active", Math.min(end, start + span.end * step));
    else add(mark, "perception");
  }
  for (const row of trace.action) if (row.ok && ["use", "take", "hand", "pick", "bank"].includes(row.verb)) add(row, "act");
  for (const row of trace.speech) add(row, "act");
  for (const row of trace.tasks ?? []) if (row.kind === "start") add(row, "act");
  for (const row of activityEvidence(trace).busy) add({ ...row, t: row.from, clock: "" }, "active", row.to);
  const worst: IdleGap[] = [];
  for (const [agent, rows] of byAgent) {
    if (rows.every(row => row.kind === "arrive" || row.kind === "sleep")) continue;
    rows.sort((a, b) => a.t - b.t);
    // For event-only archives a recorded arrival supports the trip. A departure alone cannot prove progress.
    if (!trace.body?.frames) {
      let trip: Mark | undefined;
      for (const row of rows) {
        if (row.kind === "go") trip = row;
        if (row.kind === "arrive" && trip) { trip.until = row.t; trip = undefined; }
      }
    }
    let asleep = trace.asleepAtStart?.includes(agent) ?? false, since = start, place = rows[0]?.place ?? "";
    let best: IdleGap | undefined;
    for (const row of [...rows, { t: end, place: "", clock: "", kind: "end", until: end }]) {
      if (row.kind === "perception") continue;
      if (!asleep && row.t - since > (best?.seconds ?? 0)) {
        const clock = new Date(((since % 86400 + 86400) % 86400) * 1000).toISOString().slice(11, 19);
        best = { agent, place, clock, fromSec: since, seconds: row.t - since };
      }
      if (row.kind === "sleep") asleep = true;
      if (row.kind === "wake-up") asleep = false;
      since = Math.max(since, row.until ?? row.t);
      place = row.place;
    }
    if (best) worst.push(best);
  }
  return worst.sort((a, b) => b.seconds - a.seconds || a.agent.localeCompare(b.agent));
}
