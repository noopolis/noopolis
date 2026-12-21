import { z } from "zod";
import { clockMinute } from "./run-clock.ts";
interface SceneClock { ticks?: number | undefined; simSecondsPerTick?: number | undefined; startMinute?: number | undefined; date?: string | undefined }

const id = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u).max(64);
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u, "Use a 24-hour time such as 09:02.");
const count = z.number().int().min(0).max(1_000_000_000);
const source = z.strictObject({
  people: id.optional(), items: id.optional(),
  at: z.array(time).min(1).max(1440).optional(),
  every: z.string().regex(/^[1-9]\d{0,6}[smh]$/u, "Use a duration such as 5m.").optional(),
  perHour: z.record(time, count).optional(),
  days: z.partialRecord(z.enum(["sun", "mon", "tue", "wed", "thu", "fri", "sat"]), count).optional(),
  batch: z.union([count, z.strictObject({ uniform: z.tuple([count, count]) })]).optional(),
});
const comparison = z.union([count, z.strictObject({ above: count }), z.strictObject({ below: count })]);
const condition = z.record(id, comparison);
const action = z.strictObject({
  from: id.optional(), to: id.optional(), max: count.optional(), take: id.optional(), give: id.optional(), add: id.optional(),
});
export const sceneDynamicsSchema = z.strictObject({
  stocks: z.record(id, count).default({}),
  queues: z.record(id, z.strictObject({ at: id, open: z.tuple([time, time]).optional(), offer: id.optional() })).default({}),
  sources: z.record(id, source).default({}),
  rules: z.array(z.strictObject({ when: z.union([z.literal("tick"), condition]), then: action })).max(128).default([]),
  probes: z.record(id, z.strictObject({ when: condition, atLeast: count.optional(), atEnd: z.literal(true).optional() })).default({}),
});
export type SceneDynamics = z.infer<typeof sceneDynamicsSchema>;
export type SceneSource = z.infer<typeof source>;
export type SceneCondition = z.infer<typeof condition>;
export const secondsOf = (time: string): number => clockMinute(time) * 60;
export const intervalOf = (every: string): number => Number(every.slice(0, -1)) * (every.endsWith("h") ? 3600 : every.endsWith("m") ? 60 : 1);

// Conservative integer bounds for the input channel. No session simulation during validation.
export function supply(s: SceneSource, ticks: number, seconds: number): { peak: number; total: number } {
  if (s.perHour) {
    const rate = Math.max(0, ...Object.values(s.perHour)) * Math.max(1, ...Object.values(s.days ?? {}));
    return { peak: Math.ceil(rate * seconds / 3600), total: Math.floor(rate * seconds * ticks / 3600) };
  }
  const peak = typeof s.batch === "object" ? s.batch.uniform[1] : s.batch ?? 1;
  const times = s.every ? Math.ceil(ticks * seconds / intervalOf(s.every)) : (s.at?.length ?? 0) * Math.ceil(ticks * seconds / 86400);
  return { peak, total: peak * Math.min(ticks, times) };
}

export interface DynamicsIssue { path: string; code: string; message: string; fix: string; choices?: string[]; value?: string }
export function dynamicsIssues(d: SceneDynamics, session: SceneClock = {}, places: string[] = [], ids: string[] = []): DynamicsIssue[] {
  const issues: DynamicsIssue[] = [];
  const issue = (path: string, code: string, message: string, fix: string): void => { issues.push({ path, code, message, fix }); };
  const ref = (path: string, value: string | undefined, kind: string, choices: string[]): void => {
    if (value !== undefined && !choices.includes(value)) issues.push({ path, code: "unknown_" + kind, value, choices,
      message: '"' + value + '" is not a declared ' + kind + ".", fix: "Name a declared " + kind + "." });
  };
  const ticks = session.ticks ?? 0, seconds = session.simSecondsPerTick ?? 5, start = 60 * (session.startMinute ?? 420);
  if (!Number.isInteger(ticks) || ticks < 1 || ticks > 100000)
    issue("/liveSession/ticks", "finite_session", "Dynamics needs a finite session.", "Set ticks from 1 to 100000.");
  if (!Number.isInteger(seconds) || seconds < 1 || 86400 % seconds || !Number.isInteger(start))
    issue("/liveSession/simSecondsPerTick", "invalid_clock", "Daily times need whole seconds and equal ticks each day.", "Use 60 seconds per tick.");
  const aligned = (path: string, offset: number): void => {
    if (offset % seconds) issue(path, "unaligned_time", "Time falls between ticks.", "Choose a time on a session tick.");
  };
  const stocks = Object.keys(d.stocks), queues = Object.keys(d.queues), sources = Object.keys(d.sources);
  const counters = [...stocks, ...queues, ...sources], taken = new Set(["exit", ...ids]);
  for (const section of ["stocks", "queues", "sources", "probes"] as const) {
    for (const name of Object.keys(d[section])) {
      if (taken.has(name)) issue("/dynamics/" + section + "/" + name, "duplicate_id", name + " is already in use.", "Choose a unique id.");
      taken.add(name);
    }
  }
  for (const [name, q] of Object.entries(d.queues)) {
    const p = "/dynamics/queues/" + name;
    ref(p + "/at", q.at, "place", places);
    ref(p + "/offer", q.offer, "stock", stocks);
    q.open?.forEach((time, i) => aligned(p + "/open/" + i, secondsOf(time) - start));
    if (q.open && q.open[0] === q.open[1]) issue(p + "/open", "empty_window", "Opening and closing times match.", "Omit open for all day.");
  }
  let peak = 0, total = 0;
  for (const [name, s] of Object.entries(d.sources)) {
    const p = "/dynamics/sources/" + name;
    ref(p + "/people", s.people, "queue", queues);
    ref(p + "/items", s.items, "stock", stocks);
    if (!!s.people === !!s.items) issue(p, "destination", "Each source needs one destination.", "Choose people or items.");
    if ([s.at, s.every, s.perHour].filter(Boolean).length !== 1 || (s.perHour && !Object.keys(s.perHour).length))
      issue(p, "timing", "Each source needs one schedule.", "Choose at, every or a nonempty perHour curve.");
    if (s.at && new Set(s.at).size !== s.at.length) issue(p + "/at", "duplicate_time", "A time occurs twice.", "Use batch for several units.");
    s.at?.forEach((time, i) => aligned(p + "/at/" + i, secondsOf(time) - start));
    if (s.every) aligned(p + "/every", intervalOf(s.every));
    for (const key of Object.keys(s.perHour ?? {})) aligned(p + "/perHour/" + key, secondsOf(key) - start);
    if (s.days && !s.perHour) issue(p + "/days", "invalid_days", "Weekday factors require perHour.", "Remove days or use perHour.");
    if (s.days && (!session.date || !Number.isFinite(Date.parse(session.date)) || !new Date(session.date).toISOString().startsWith(session.date)))
      issue("/liveSession/date", "missing_date", "Weekday factors need a calendar date.", "Use a valid YYYY-MM-DD date.");
    if (s.perHour && s.batch !== undefined) issue(p + "/batch", "rate_batch", "perHour already counts units.", "Remove batch.");
    if (typeof s.batch === "object" && s.batch.uniform[0] > s.batch.uniform[1])
      issue(p + "/batch/uniform", "invalid_range", "The bounds are reversed.", "Put the smaller number first.");
    const bound = supply(s, ticks, seconds);
    peak += Math.max(1, bound.peak);
    total += bound.total;
    if (peak > 1000 || total > 100000)
      issue(p, "input_limit", "Inputs may exceed 1000 units per tick or 100000 per run.", "Reduce rates, batches or session length.");
  }
  const check = (when: SceneCondition, p: string): void => {
    if (Object.keys(when).length !== 1) issue(p, "condition", "A condition tests one counter.", "Name one stock, queue or source.");
    for (const name of Object.keys(when)) ref(p + "/" + name, name, "counter", counters);
  };
  const transfers = new Set<string>();
  for (const { then } of d.rules) for (const stock of [then.take, then.give]) if (stock) transfers.add(stock);
  for (const s of Object.values(d.sources)) if (s.items) transfers.add(s.items);
  d.rules.forEach(({ when, then }, i) => {
    const p = "/dynamics/rules/" + i, a = p + "/then/";
    if (when === "tick") {
      if (!then.from || !then.to || then.add) issue(p + "/then", "transfer", "Tick rules move people.", "Specify from and to without add.");
      ref(a + "from", then.from, "queue", queues);
      ref(a + "to", then.to, "queue", [...queues, "exit"]);
      ref(a + "take", then.take, "stock", stocks);
      ref(a + "give", then.give, "stock", stocks);
    } else {
      check(when, p + "/when");
      if (!then.add || Object.keys(then).length !== 1) issue(p + "/then", "reaction", "A crossing adds one.", "Use add with a dedicated stock.");
      ref(a + "add", then.add, "stock", stocks);
      if (then.add && transfers.has(then.add)) issue(a + "add", "shared_stock", "A reaction needs a separate counter.", "Declare a new stock.");
    }
  });
  for (const [name, probe] of Object.entries(d.probes)) {
    const p = "/dynamics/probes/" + name;
    check(probe.when, p + "/when");
    if ((probe.atLeast !== undefined) === !!probe.atEnd) issue(p, "expectation", "A probe needs one expectation.", "Choose atLeast or atEnd.");
  }
  return issues;
}

/** Counts and FIFO rank bounds from one completed tick, independent of the camera. */
export interface QueueObservation { id: string; seed: string; waiting: number; departed: number; before: number; left: number }
export interface SceneObservation {
  minute: number;
  counts: Record<string, number>;
  queues: QueueObservation[];
  probes?: { probeId: string; passed: boolean; count: number; evidence: string[] }[];
}
