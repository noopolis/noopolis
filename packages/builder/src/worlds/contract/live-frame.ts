// A live frame is the whole input of a preview picture. Nothing here keeps time or draws chance.
import type { WeatherReading } from "@noopolis/model";
import { liveWeather } from "./live-weather.ts";
import { normalizeCrowdSample, normalizeFidelity, normalizeFlows, normalizeSeekState, normalizeWalkLinks, normalizeCycleLinks, type FlowSample, type LiveCrowdSample, type LiveFidelity, type LiveSeekState } from "./live-flows.ts";
import { isAgentSentiment, type LiveAgentSentiment } from "./live-sentiment.ts";
import type { Pose4, WalkPose } from "../shared/layout/indoor-walk.ts";
import type { Point3 } from "../shared/layout/street-turns.ts";
import type { Located, Placed, Anchor } from "../shared/layout/live-anchor-types.ts";
type Fields = Readonly<Record<string, unknown>>;
export type Vec3 = number[];

const fields = (v: unknown): Fields => (v && typeof v === "object" ? (v as Fields) : {});
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const unit = (n: unknown): number => (num(n) ? Math.max(0, Math.min(1, n)) : 0);
const text = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
const wrap = (n: number, size: number): number => ((n % size) + size) % size;

export interface LiveAgent {
  id: string; moving: boolean; offstage?: true; awaitingPlace?: true; navigation?: unknown;
  place?: string | undefined; from?: string; to?: string; progress?: number; bend?: number;
  mode?: string; group?: string; guide?: true; physicalWalk?: true; footMoving?: boolean;
  at?: Pose4; awaitingEntry?: true; footStage?: unknown; footProgress?: number; route?: unknown;
  departedAt?: number; stage?: string; stageProgress?: number;
  service?: string | undefined; board?: string | undefined; alight?: string | undefined;
  vehicleId?: unknown; driver?: string | undefined; fromParking?: string | undefined; toParking?: string | undefined;
}
// The six levels every forecast writes, and the climate generator's fog, gusts, deck, front and shower cells.
export type LiveWeather = WeatherReading;
export interface LiveDaylight { minute: number; light: number; phase: string | unknown }
export interface LiveAgentVitals { bodyId: string; energy: number; hunger: number; social: number; mood: number; budget?: number | undefined }
export interface LiveEconomySummary {
  bodyCount: number; monetary: boolean; totalCredits?: number | undefined; averageCredits?: number | undefined;
  averageEnergy: number; averageMood: number;
}
export interface NormalizedCrowd {
  at: Record<string, number>; travelling: number; groups?: number;
  byProfile?: Record<string, number>; byCorridor?: Record<string, number>;
}
export interface NormalizedFlows { byProfile: Record<string, number>; byCorridor: Record<string, number> }
export interface NormalizedLiveFrame {
  tick: number;
  physicalWalk?: true;
  localMinute?: number;
  renderTick: number;
  rainTime?: number; cloudSecPerTick?: number; tickSeconds?: number; skyEpoch?: number;
  loop: number;
  trafficDistance: number | undefined;
  agents: LiveAgent[];
  crowd?: LiveCrowdSample | undefined;
  flows?: FlowSample | undefined;
  /** Walkers per walk link, five numbers a link: from x, from z, to x, to z, walkers. */
  walkLinks?: number[] | undefined;
  /** Riders per cycle link, `CYCLE_ROW_STRIDE` numbers a link (street-cycle-riders.ts). */
  cycleLinks?: number[] | undefined;
  fidelity?: LiveFidelity | undefined;
  seeking?: LiveSeekState | undefined;
  parkedAt?: Record<string, Record<string, number>> | undefined;
  traffic?: unknown;
  vehicles?: unknown[];
  daylight?: LiveDaylight;
  weather: LiveWeather | null;
  vitals?: Readonly<Record<string, LiveAgentVitals>> | undefined;
  economy?: LiveEconomySummary | undefined;
  sentiments?: Readonly<Record<string, LiveAgentSentiment>> | undefined;
}

function liveAgent(a: Fields, id: string, physicalWalk: boolean): LiveAgent {
  if (a.offstage || (a.awaitingPlace && !a.at))
    return { id, moving: !!a.awaitingPlace, offstage: true, ...(a.awaitingPlace ? { awaitingPlace: true, navigation: "crowded" } : {}) };
  const from = text(a.from),
    to = text(a.to),
    progress = unit(a.progress);
  // A trip that has not started or has ended is a stay at one of its ends.
  const stage = text(a.stage);
  const [ax, ay, az, ah] = Array.isArray(a.at) && a.at.length === 4 ? a.at : [];
  const at: Pose4 | undefined = num(ax) && num(ay) && num(az) && num(ah) ? [ax, ay, az, ah] : undefined;
  const moving = !!from && !!to && from !== to && (!!at || !!stage || !!a.awaitingEntry || (progress > 0 && progress < 1));
  if (!moving || !from || !to) return { id, place: text(a.place) || (progress >= 1 ? to || from : from || to), moving: false };
  const bend = num(a.bend) ? Math.max(-2, Math.min(2, a.bend)) : 0;
  const group = text(a.group);
  return { id, from, to, progress, bend, moving, mode: text(a.mode) || "walk",
    ...(group ? { group } : {}),
    ...(a.guide === true ? { guide: true } : {}),
    ...(physicalWalk ? { physicalWalk: true } : {}),
    ...(typeof a.footMoving === "boolean" ? { footMoving: a.footMoving } : {}),
    ...(at ? { at } : {}), ...(a.awaitingEntry ? { awaitingEntry: true } : {}),
    ...(a.navigation ? { navigation: a.navigation } : {}),
    ...(a.footStage ? { footStage: a.footStage, footProgress: unit(a.footProgress) } : {}),
    ...(text(a.route) ? { route: a.route } : {}), ...(num(a.departedAt) ? { departedAt: a.departedAt } : {}),
    ...(stage ? { stage, stageProgress: unit(a.stageProgress), service: text(a.service), board: text(a.board), alight: text(a.alight) } : {}),
    ...(text(a.vehicleId) ? { vehicleId: a.vehicleId, driver: text(a.driver), fromParking: text(a.fromParking),
      toParking: text(a.toParking) } : {}) };
}

// A tick's vitals ride on every drawn frame between it and the next: each record is read once. The result is
// read-only, so frames may share it.
const normalizedVitals = new WeakMap<object, Readonly<Record<string, LiveAgentVitals>> | undefined>();
function normalizeVitals(raw: unknown): Readonly<Record<string, LiveAgentVitals>> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  if (normalizedVitals.has(raw)) return normalizedVitals.get(raw);
  const out: Record<string, LiveAgentVitals> = {};
  let any = false;
  for (const [key, value] of Object.entries(raw)) {
    const v = fields(value);
    if (!num(v.energy) || !num(v.hunger) || !num(v.social) || !num(v.mood)) continue;
    out[key] = {
      bodyId: text(v.bodyId) ?? key,
      energy: v.energy,
      hunger: v.hunger,
      social: v.social,
      mood: v.mood,
      ...(num(v.budget) ? { budget: v.budget } : {}),
    };
    any = true;
  }
  normalizedVitals.set(raw, any ? out : undefined);
  return any ? out : undefined;
}

const normalizedSentiments = new WeakMap<object, Readonly<Record<string, LiveAgentSentiment>> | undefined>();
function normalizeSentiments(raw: unknown): Readonly<Record<string, LiveAgentSentiment>> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  if (normalizedSentiments.has(raw)) return normalizedSentiments.get(raw);
  const out: Record<string, LiveAgentSentiment> = {};
  let any = false;
  for (const [key, value] of Object.entries(raw)) {
    const s = fields(value);
    if (!isAgentSentiment(s.sentiment) || typeof s.visible !== "boolean") continue;
    const intensity = s.intensity === "strong" ? "strong" : "moderate";
    out[key] = {
      sentiment: s.sentiment,
      visible: s.visible,
      changedAtTick: num(s.changedAtTick) ? s.changedAtTick : 0,
      untilTick: num(s.untilTick) ? s.untilTick : 0,
      intensity,
      reason: text(s.reason) ?? "",
    };
    any = true;
  }
  normalizedSentiments.set(raw, any ? out : undefined);
  return any ? out : undefined;
}

function normalizeEconomy(raw: unknown): LiveEconomySummary | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const e = fields(raw);
  if (!num(e.bodyCount) || typeof e.monetary !== "boolean" || !num(e.averageEnergy) || !num(e.averageMood)) return undefined;
  return {
    bodyCount: e.bodyCount,
    monetary: e.monetary,
    ...(num(e.totalCredits) ? { totalCredits: e.totalCredits } : {}),
    ...(num(e.averageCredits) ? { averageCredits: e.averageCredits } : {}),
    averageEnergy: e.averageEnergy,
    averageMood: e.averageMood,
  };
}

export function normalizeLiveFrame(input: unknown): NormalizedLiveFrame | null {
  if (!input || typeof input !== "object") return null;
  const frame = fields(input);
  const seen = new Set<string>(),
    agents: LiveAgent[] = [];
  for (const entry of Array.isArray(frame.agents) ? frame.agents : []) {
    const a = fields(entry), id = text(a.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    agents.push(liveAgent(a, id, !!frame.physicalWalk));
  }
  const w = frame.weather && typeof frame.weather === "object" ? fields(frame.weather) : null;
  const daylight = fields(frame.daylight);
  const vitals = normalizeVitals(frame.vitals);
  const sentiments = normalizeSentiments(frame.sentiments);
  const economy = normalizeEconomy(frame.economy);
  const crowd = normalizeCrowdSample(frame.crowd);
  const flows = normalizeFlows(frame.flows);
  const walkLinks = normalizeWalkLinks(frame.walkLinks), cycleLinks = normalizeCycleLinks(frame.cycleLinks);
  const fidelity = normalizeFidelity(frame.fidelity);
  const seeking = normalizeSeekState(frame.seeking);
  const rawParked = frame.parkedAt && typeof frame.parkedAt === "object" ? fields(frame.parkedAt) : undefined;
  let parkedAt: Record<string, Record<string, number>> | undefined;
  if (rawParked) {
    const out: Record<string, Record<string, number>> = {};
    for (const [place, row] of Object.entries(rawParked)) {
      if (!row || typeof row !== "object") continue;
      const entries = Object.entries(row as Fields).filter((e): e is [string, number] => num(e[1]));
      if (entries.length) out[place] = Object.fromEntries(entries);
    }
    if (Object.keys(out).length) parkedAt = out;
  }
  return {
    tick: num(frame.tick) ? frame.tick : 0,
    ...(frame.physicalWalk ? { physicalWalk: true } : {}),
    ...(num(frame.localMinute) ? { localMinute: wrap(frame.localMinute, 1440) } : {}),
    renderTick: num(frame.renderTick) ? frame.renderTick : num(frame.tick) && frame.tick ? frame.tick : 0,
    ...(num(frame.rainTime) ? { rainTime: frame.rainTime } : {}), ...(num(frame.cloudSecPerTick) ? { cloudSecPerTick: frame.cloudSecPerTick } : {}), ...(num(frame.tickSeconds) ? { tickSeconds: frame.tickSeconds } : {}), ...(num(frame.skyEpoch) ? { skyEpoch: frame.skyEpoch } : {}),
    loop: num(frame.loop) ? frame.loop : 0,
    trafficDistance: num(frame.trafficDistance) ? frame.trafficDistance : undefined,
    agents, ...(crowd ? { crowd } : {}), ...(flows ? { flows } : {}), ...(walkLinks ? { walkLinks } : {}), ...(cycleLinks ? { cycleLinks } : {}), ...(fidelity ? { fidelity } : {}), ...(seeking ? { seeking } : {}),
    ...(parkedAt ? { parkedAt } : {}), ...(frame.traffic && typeof frame.traffic === "object" ? { traffic: frame.traffic } : {}),
    ...(Array.isArray(frame.vehicles) ? { vehicles: frame.vehicles } : {}),
    ...(num(daylight.minute) && num(daylight.light)
      ? { daylight: { minute: wrap(daylight.minute, 1440), light: unit(daylight.light), phase: daylight.phase } } : {}),
    weather: w && liveWeather(w),
    ...(vitals ? { vitals } : {}),
    ...(sentiments ? { sentiments } : {}),
    ...(economy ? { economy } : {}),
  };
}

export function mix(a: Point3, b: Point3, t: number): Point3;
export function mix(a: Vec3, b: Vec3, t: number): Vec3;
export function mix(a: Vec3, b: Vec3, t: number): Vec3 {
  return a.map((v, i) => v + ((b[i] ?? 0) - v) * t);
}

// The waypoint sits beside the midpoint, on the ground plane, at bend times the trip length.
// A positive bend lies to the right of the direction of travel when seen from above.
export function routeWaypoint(a: Vec3, b: Vec3, bend = 0): Vec3 {
  const [ax = 0, ay = 0, az = 0] = a, [bx = 0, by = 0, bz = 0] = b;
  const dx = bx - ax,
    dz = bz - az;
  return [(ax + bx) / 2 - dz * bend, (ay + by) / 2, (az + bz) / 2 + dx * bend];
}

// A quadratic curve that starts at a, passes through the waypoint at one half and ends at b.
export function routePoint(a: Point3, b: Point3, progress: unknown, bend?: number): Point3;
export function routePoint(a: Vec3, b: Vec3, progress: unknown, bend?: number): Vec3;
export function routePoint(a: Vec3, b: Vec3, progress: unknown, bend = 0): Vec3 {
  const t = unit(progress),
    way = routeWaypoint(a, b, bend);
  const k = 2 * t * (1 - t);
  return a.map((v, i) => {
    const end = b[i] ?? 0;
    const control = 2 * (way[i] ?? 0) - (v + end) / 2;
    return (1 - t) * (1 - t) * v + k * control + t * t * end;
  });
}

// Stable scatter for rain, puddles and visitors. The same inputs always give the same picture.
export function liveNoise(...keys: unknown[]): number {
  let hash = 2166136261;
  for (const key of keys)
    for (const ch of String(key)) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  hash = Math.imul(hash ^ (hash >>> 12), 0x297a2d39);
  return ((hash ^ (hash >>> 15)) >>> 0) / 4294967296;
}

export const smooth = (lo: number, hi: number, n: number): number => {
  const t = unit((n - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};

// Where a locator puts an agent: the anchors the live locators give back.
export type PlacePose = Placed;
export type { Anchor, Located };
// What the walk adds to a place when an agent is travelling.
type Loose<T> = { [K in keyof T]?: T[K] | undefined };
export type AgentPose = Loose<Omit<Placed, "offstage">> & Partial<Pick<WalkPose, "stride" | "scale" | "surface">> &
  { id: string; moving: boolean; offstage?: true | undefined; trail?: Point3[]; footFlow?: string | undefined };
type Step = Omit<AgentPose, "id" | "moving">;

// A place an agent can be drawn at: an anchor that has a point, with only the fields a point carries.
const placed = (anchor: Anchor): Placed | undefined => (anchor.offstage ? anchor.at && { at: anchor.at } : anchor);

// Where an agent is now. A trip between buildings leaves by one door and enters by the other.
export function agentPose(agent: LiveAgent, locate: Located): AgentPose {
  if (agent.offstage) return { id: agent.id, offstage: true, moving: false };
  if (!agent.moving) {
    const here = locate(agent.place, agent.id);
    return { ...here, id: agent.id, moving: false };
  }
  const from = locate(agent.from, agent.id),
    to = locate(agent.to, agent.id);
  const t = agent.progress ?? 0,
    id = agent.id;
  if (agent.awaitingEntry && !agent.at)
    return { ...from, id, moving: false, trail: [] };
  const a = placed(from), b = placed(to);
  if (!a || !b) return { id, offstage: true, moving: false };
  if (a.indoor && a.inside && a.inside.id === b.inside?.id) {
    const route = a.indoor(a, b);
    const native = agent.physicalWalk && agent.at && route.observed(agent.at, 1, true);
    return { ...(native || route(t)), id, door: a.door, moving: true, seated: false, trail: [] };
  }
  const along = (u: number): Step => {
    if (a.inside && b.inside && a.inside.id === b.inside.id)
      return { at: routePoint(a.at, b.at, u, agent.bend), inside: u < 0.5 ? a.inside : b.inside, door: a.door };
    const lead = a.inside ? 0.14 : 0,
      tail = b.inside ? 0.14 : 0;
    const start = a.door || a.at,
      end = b.door || b.at;
    if (u < lead) return a.indoor ? { ...a.indoor(a)(u / lead), door: a.door } :
      { at: mix(a.at, start, u / lead), inside: a.inside, door: a.door };
    if (u > 1 - tail) return b.indoor ? { ...b.indoor(undefined, b)((u - 1 + tail) / tail), door: b.door } :
      { at: mix(end, b.at, (u - 1 + tail) / tail), inside: b.inside, door: b.door };
    return { at: routePoint(start, end, (u - lead) / (1 - lead - tail), agent.bend) };
  };
  const trail = [0.045, 0.09, 0.135].map((back) => along(Math.max(0, t - back))).filter((p) => !p.inside);
  return { ...along(t), id, moving: true, seated: false, trail: trail.flatMap((p) => (p.at ? [p.at] : [])) };
}

function level(n: number, words: [number, string][]): string {
  for (const [limit, word] of words) if (n >= limit) return word;
  return "";
}

export interface CrowdCounts { readonly total: number; readonly moving: number; readonly riding: number; readonly groups?: number | undefined; readonly driving?: number | undefined }

const isCohortId = (id: string): boolean => id.includes(".");
const DRIVING_PROFILES = new Set(["car", "drive", "van", "taxi"]);

export function liveCounts(frame: Pick<NormalizedLiveFrame, "agents">): { moving: number; staying: number } {
  let moving = 0, staying = 0;
  for (const agent of frame.agents) {
    if (isCohortId(agent.id)) continue;
    if (agent.moving) moving++;
    else staying++;
  }
  return { moving, staying };
}

type CrowdFrame = Pick<NormalizedLiveFrame, "crowd" | "flows" | "agents" | "vehicles">;
// A frame is never changed once normalized, and the layer and its figures both count the same one.
const countedFrames = new WeakMap<CrowdFrame, CrowdCounts | null>();

/** Non-agent crowd totals from a live frame: total members, moving members, riding and driving counts. */
export function crowdCounts(frame: CrowdFrame): CrowdCounts | null {
  if (countedFrames.has(frame)) return countedFrames.get(frame)!;
  const counts = countCrowd(frame);
  countedFrames.set(frame, counts);
  return counts;
}

function countCrowd(frame: CrowdFrame): CrowdCounts | null {
  const crowd = frame.crowd;
  if (!crowd) return null;
  let resting = 0;
  for (const count of Object.values(crowd.at)) resting += count;
  const moving = crowd.travelling;
  const total = resting + moving;
  const riderIds = new Set<string>();
  const activeAgentGroups = new Set<string>();
  let recordedDriving = 0;
  for (const agent of frame.agents) {
    if (agent.moving && agent.group) activeAgentGroups.add(agent.group);
    if (!isCohortId(agent.id)) continue;
    if (agent.moving && agent.mode && DRIVING_PROFILES.has(agent.mode)) recordedDriving++;
    if (agent.stage === "riding" || (agent.vehicleId !== undefined && agent.mode !== "walk")) riderIds.add(agent.id);
  }
  let extraRiders = 0;
  for (const raw of frame.vehicles ?? []) {
    if (!raw || typeof raw !== "object") continue;
    const v = raw as Fields;
    let listedCrowd = 0;
    if (Array.isArray(v.passengers)) {
      for (const p of v.passengers) if (typeof p === "string" && isCohortId(p)) { riderIds.add(p); listedCrowd++; }
    }
    const crowdRiders = num(v.crowdRiders) ? Math.max(0, Math.round(v.crowdRiders)) : undefined;
    const riderCount = num(v.riderCount) ? Math.max(0, Math.round(v.riderCount)) : undefined;
    const listedAll = Array.isArray(v.passengers) ? v.passengers.length : 0;
    if (crowdRiders !== undefined && crowdRiders > listedCrowd) extraRiders += crowdRiders - listedCrowd;
    else if (riderCount !== undefined && riderCount > listedAll) extraRiders += riderCount - listedAll;
  }
  const groups = crowd.groups ?? (activeAgentGroups.size > 0 ? activeAgentGroups.size : undefined);
  const byProfile = frame.flows?.byProfile ?? crowd.byProfile;
  const driving = byProfile ? (byProfile.car ?? 0) + (byProfile.van ?? 0) + (byProfile.taxi ?? 0) : recordedDriving;
  const hasTraffic = frame.flows !== undefined || crowd.byProfile !== undefined || recordedDriving > 0;
  return { total, moving, riding: Math.min(total, riderIds.size + extraRiders), ...(groups !== undefined && { groups }), ...(hasTraffic && { driving }) };
}

export function liveSummary(frame: Pick<NormalizedLiveFrame, "agents" | "daylight" | "weather">): string {
  const { moving, staying } = liveCounts(frame);
  const count = (n: number, word: string): string => n + " " + (n === 1 ? "agent" : "agents") + " " + word;
  const parts = ["Live preview", count(moving, "travelling"), count(staying, "in place")];
  const phase = frame.daylight?.phase;
  if (typeof phase === "string" && phase) parts.push(phase);
  const w = frame.weather;
  if (w) {
    const sky = [
      level(w.cloud, [[0.6, "overcast"], [0.2, "partly cloudy"], [0, w.sun >= 0.4 && phase !== "night" ? "sunny" : "clear"]]),
      level(w.rain, [[0.7, "heavy rain"], [0.35, "rain"], [0.05, "light rain"]]),
      w.rain < 0.05 && w.wet >= 0.3 ? "wet ground" : "",
      level(w.wind, [[0.6, "strong wind"], [0.25, "breeze"]]),
    ];
    parts.push(sky.filter(Boolean).join(", "));
  }
  return parts.join(". ") + ".";
}
