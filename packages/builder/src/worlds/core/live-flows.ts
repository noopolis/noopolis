import type { PopulationDay } from "@noopolis/model";
// Flow, per-link load, temporal fidelity, and coarse-jump progress normalization for live frames.

/** Values per ridden cycle link and vehicle: from x, from z, to x, to z, riders, offset, held at the end (1/0), bridge (1/0), vehicle slot. */
export const CYCLE_ROW_STRIDE = 9;

export type LiveFidelity = "full" | "coarse" | "summary";

export interface LinkLoadSample {
  link: string;
  corridor: string;
  from: number;
  to: number;
  load: number;
  capacity: number;
  byProfile: Record<string, number>;
  /** Riders who entered the link this tick, by profile (worlds with riding profiles). */
  entered?: Record<string, number> | undefined;
}

export interface FlowSample {
  byProfile: Record<string, number>;
  byCorridor: Record<string, number>;
  byLink?: Record<string, LinkLoadSample> | undefined;
  /** Trips finished this tick, by main mode (worlds with flow groups). */
  trips?: Record<string, number> | undefined;
  through?: ThroughFlow | undefined;
}

/** Replay data for a collision decided by the simulation. Distances along lanes are world units, local offsets metres. */
export interface RoadAccident {
  readonly seed: number; readonly tick: number; readonly contact: number; readonly clear: number;
  readonly at: readonly [number, number]; readonly impact: readonly [number, number]; readonly section: string; readonly street: string; readonly mistake: string;
  /** Fixed-step positions, dents, rider motion and the following drivers from the simulation. */
  readonly motion: string;
  readonly queue: readonly { id: string; mode: "car" | "van" | "taxi"; distance: number; speed: number }[];
  readonly cars: readonly {
    readonly id: string; readonly mode: "car" | "van" | "taxi"; readonly route: number; readonly distance: number;
    readonly at: readonly [number, number]; readonly heading: number; readonly speed: number; readonly brakes?: number;
  }[];
}
/** Vehicles sent through the city since tick `from`, then in each stretch of `every` ticks before it. */
export interface ThroughFlow {
  from: number; every: number; counts: Record<string, number[]>;
  /** In sessions with accidents all road clocks start together, also on a replay. */
  road?: { seed: string; start: number; city: string; accidents: readonly RoadAccident[] };
}

function normalizeThrough(raw: unknown): ThroughFlow | undefined {
  const { from, every, counts, road } = (raw ?? {}) as Partial<ThroughFlow>;
  if (!num(from) || !num(every) || every <= 0 || !counts || typeof counts !== "object") return undefined;
  return { from, every, ...(road && text(road.seed) && num(road.start) && Array.isArray(road.accidents) && { road }), counts: Object.fromEntries(Object.entries(counts).filter(([, list]) => Array.isArray(list) && list.every(num))) };
}

export interface LiveSeekState {
  fromTick: number;
  toTick: number;
  currentTick: number;
  progress: number;
  fromMinute?: number | undefined;
  toMinute?: number | undefined;
}

export interface LiveCrowdSample {
  detail?: PopulationDay;
  at: Record<string, number>;
  travelling: number;
  groups?: number | undefined;
  byCohort?: Record<string, number> | undefined;
  byProfile?: Record<string, number> | undefined;
  byCorridor?: Record<string, number> | undefined;
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const text = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

export function normalizeCountsMap(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, number> = {};
  let any = false;
  for (const [key, value] of Object.entries(raw)) {
    if (!num(value) || value < 0) continue;
    out[key] = value;
    any = true;
  }
  return any ? out : undefined;
}

export function normalizeLinkLoads(raw: unknown): Record<string, LinkLoadSample> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, LinkLoadSample> = {};
  let any = false;
  for (const [key, value] of Object.entries(raw)) {
    if (!value || typeof value !== "object") continue;
    const rec = value as Readonly<Record<string, unknown>>;
    const corridor = text(rec["corridor"]);
    const link = text(rec["link"]) ?? key;
    if (!corridor || !num(rec["from"]) || !num(rec["to"]) || !num(rec["load"]) || !num(rec["capacity"])) continue;
    out[key] = {
      link,
      corridor,
      from: rec["from"],
      to: rec["to"],
      load: Math.max(0, rec["load"]),
      capacity: Math.max(1, rec["capacity"]),
      byProfile: normalizeCountsMap(rec["byProfile"]) ?? {},
    };
    any = true;
  }
  return any ? out : undefined;
}

const normalizedFlowsCache = new WeakMap<object, FlowSample | undefined>();

export function normalizeFlows(raw: unknown): FlowSample | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  if (normalizedFlowsCache.has(raw)) return normalizedFlowsCache.get(raw);
  const rec = raw as Readonly<Record<string, unknown>>;
  const byProfile = normalizeCountsMap(rec["byProfile"]) ?? {};
  const byCorridor = normalizeCountsMap(rec["byCorridor"]) ?? {};
  const byLink = normalizeLinkLoads(rec["byLink"]);
  const through = normalizeThrough(rec["through"]);
  const hasAny = Object.keys(byProfile).length > 0 || Object.keys(byCorridor).length > 0 || byLink !== undefined || !!through;
  const result: FlowSample | undefined = hasAny ? { byProfile, byCorridor, ...(byLink ? { byLink } : {}), ...(through && { through }) } : undefined;
  normalizedFlowsCache.set(raw, result);
  return result;
}

export function normalizeFidelity(raw: unknown): LiveFidelity | undefined {
  return raw === "full" || raw === "coarse" || raw === "summary" ? raw : undefined;
}

const verified = new WeakSet<object>();
function isPopulationDay(raw: unknown): raw is PopulationDay {
  if (!raw || typeof raw !== "object") return false;
  if (verified.has(raw)) return true;
  const day = raw as Partial<PopulationDay>;
  const strings = (row: unknown) => row && typeof row === "object" && Object.values(row).every(v => typeof v === "string");
  if (day.version !== 1 || !Array.isArray(day.places) || !strings(day.places) || !strings(day.stays)
    || !day.bindings || !Object.values(day.bindings).every(strings) || !Array.isArray(day.walks)
    || !day.walks.every(w => w && text(w.to) && text(w.start) && Array.isArray(w.members) && w.members.every(text)
      && Array.isArray(w.path) && w.path.length >= 4 && w.path.length % 2 === 0 && w.path.every(num)
      && Array.isArray(w.approach) && w.approach.length % 2 === 0 && w.approach.every(num))) return false;
  if (day.clock && (!num(day.clock.minute) || typeof day.clock.seed !== "string" || !strings(day.clock.roles)
    || (day.clock.purposes !== undefined && !strings(day.clock.purposes)) || !strings(day.clock.uses))) return false;
  verified.add(raw);
  return true;
}

export function normalizeCrowdSample(raw: unknown): LiveCrowdSample | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const rec = raw as Readonly<Record<string, unknown>>;
  const atRaw = rec["at"];
  if (!num(rec["travelling"]) || !atRaw || typeof atRaw !== "object" || Array.isArray(atRaw)) return undefined;
  const byCohort = normalizeCountsMap(rec["byCohort"]);
  const byProfile = normalizeCountsMap(rec["byProfile"]);
  const byCorridor = normalizeCountsMap(rec["byCorridor"]);
  return {
    at: Object.fromEntries(Object.entries(atRaw).filter((entry): entry is [string, number] => num(entry[1]))),
    travelling: rec["travelling"],
    ...(isPopulationDay(rec["detail"]) && { detail: rec["detail"] }),
    ...(num(rec["groups"]) ? { groups: Math.max(0, Math.round(rec["groups"])) } : {}),
    ...(byCohort ? { byCohort } : {}),
    ...(byProfile ? { byProfile } : {}),
    ...(byCorridor ? { byCorridor } : {}),
  };
}

export function normalizeSeekState(raw: unknown): LiveSeekState | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const rec = raw as Readonly<Record<string, unknown>>;
  if (!num(rec["fromTick"]) || !num(rec["toTick"]) || !num(rec["currentTick"]) || !num(rec["progress"])) return undefined;
  return {
    fromTick: rec["fromTick"],
    toTick: rec["toTick"],
    currentTick: rec["currentTick"],
    progress: Math.max(0, Math.min(1, rec["progress"])),
    ...(num(rec["fromMinute"]) ? { fromMinute: rec["fromMinute"] } : {}),
    ...(num(rec["toMinute"]) ? { toMinute: rec["toMinute"] } : {}),
  };
}

/** Walk link rows (from x, from z, to x, to z, walkers) when the array is whole and finite; otherwise none. */
/** Riders per cycle link (`CYCLE_ROW_STRIDE` numbers a link), when the frame carries them. */
export function normalizeCycleLinks(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length % CYCLE_ROW_STRIDE !== 0) return undefined;
  return raw.every(num) ? raw : undefined;
}

export function normalizeWalkLinks(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length % 5 !== 0) return undefined;
  return raw.every(num) ? raw : undefined;
}
