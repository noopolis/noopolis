// Seek-deterministic, body-keyed needs, optional budget and society vitals aggregates.
// Computes energy, hunger, social, mood and optional credits directly from (bodyId, tick, minute,
// place metadata, weather, transit state) with zero imperative accumulator drift and zero English regexes.
import { commonAreaGroup, isHousehold, placePurpose, tripSites, type Person, type PlaceKind, type Society, type Team } from "@noopolis/model";
import type { FrameAgent, LiveWeather } from "../../simulation/live/index.ts";
import type { LiveAgentVitals, LiveEconomySummary } from "../../worlds/contract/index.ts";
export { evaluateAgentUtility, type UtilityActionId, type UtilityContext, type UtilityDecision, type UtilityEvaluation } from "./agent-needs-utility.ts";

export interface NeedsWeatherInput {
  rain?: number | undefined; sun?: number | undefined; wet?: number | undefined; wind?: number | undefined;
  weather_rain?: number | undefined; weather_sun?: number | undefined; temperature?: number | undefined;
}
export type CoreNeedKey = "energy" | "hunger" | "social" | "mood";
export type NeedKey = CoreNeedKey | "budget";
export interface NeedEntry { key: CoreNeedKey; label: string; value: number; unit: "%"; inverted?: boolean | undefined }
export interface AgentBudgetSnapshot { balance: number; dailyAllowance: number; earnedToday: number; spentToday: number; currency: string }
export interface AgentNeedsSnapshot {
  bodyId: string; entries: readonly NeedEntry[];
  energy: number; hunger: number; social: number; mood: number;
  budget?: number | undefined; dailyAllowance?: number | undefined;
  earnedToday?: number | undefined; spentToday?: number | undefined;
  wallet?: AgentBudgetSnapshot | undefined;
}
export interface PlaceClassification {
  resolvedId?: string | undefined; isCommonArea: boolean;
  isHome: boolean; isFood: boolean; isCafe: boolean; isShop: boolean; isCare: boolean;
  isSocialVenue: boolean; isWork: boolean; isSchool?: boolean | undefined; needs: readonly string[];
}
export interface BodyNeedsInput {
  society?: Society | undefined; bodyId: string; tick: number; minute: number;
  weather?: LiveWeather | NeedsWeatherInput | undefined; agent?: FrameAgent | undefined;
  placeId?: string | undefined; placeKind?: PlaceKind | undefined;
  anchors?: Record<string, string> | undefined;
  nearbyCount: number; waitingTransit: boolean; inTransit: boolean; mode: string;
  monetary?: boolean | undefined; hasWorkplace?: boolean | undefined;
}
export interface LiveNeedsFrameInput {
  tick: number; localMinute?: number | undefined; daylight?: { minute: number } | undefined;
  weather?: LiveWeather | NeedsWeatherInput | undefined; agents: readonly FrameAgent[];
}
export interface BodyVitalsRecord {
  bodyId: string; personIds: string[]; needs: AgentNeedsSnapshot;
  exposedToRain: boolean; placeId?: string | undefined; moving: boolean;
}
export interface SocietyEconomySummary {
  bodyCount: number; monetary: boolean;
  totalCredits?: number | undefined; averageCredits?: number | undefined;
  earnedToday?: number | undefined; spentToday?: number | undefined;
  averageEnergy: number; averageHunger: number; averageSocial: number; averageMood: number;
}

const SHELTERED_MODES = new Set(["car", "bus", "train", "subway", "tram", "van", "taxi", "carriage", "drive", "rail"]);
const ACTIVE_MODES = new Set(["walk", "bicycle", "cycle", "foot"]);
const WAITING_STAGES = new Set(["waiting", "wait", "boarding", "board", "stop"]);
const SLEEP_START = 22 * 60 + 30;
const SLEEP_END = 6 * 60 + 30;

const clamp = (value: number, min = 0, max = 100): number => Math.max(min, Math.min(max, value));
const round1 = (value: number): number => Math.round(value * 10) / 10;
const normMode = (mode: string | undefined): string => (mode ?? "").trim().toLowerCase();
const readProp = (target: object, key: string): unknown => (key in target ? Reflect.get(target, key) : undefined);

function seedHash(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const hashOffset = (hash: number, shift: number, span: number): number => ((hash >>> shift) % span) - Math.floor(span / 2);
export const isSleepingAtHome = (bodyId: string, minuteOfDay: number, commuting: boolean, isHome: boolean): boolean =>
  !commuting && isHome && (minuteOfDay >= SLEEP_START || minuteOfDay < SLEEP_END + (seedHash(bodyId) % 24));

// Collapses nested groupType: "Mind" archetypes onto one shared physical body id.
export function bodyIdFor(society: Society, person: Person | string): string {
  const personObj = typeof person === "string" ? society.people.find((p) => p.id === person) : person;
  if (!personObj) return typeof person === "string" ? person : "";
  if (!personObj.teamIds.length || !society.teams.length) return personObj.id;
  return bodyIdIn(new Map<string, Team>(society.teams.map((t) => [t.id, t])), personObj);
}

function bodyIdIn(byId: ReadonlyMap<string, Team>, personObj: Person): string {
  let outermostMind: string | undefined;
  for (const teamId of personObj.teamIds) {
    const seen = new Set<string>();
    let cur = byId.get(teamId);
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (cur.groupType === "Mind") outermostMind = cur.id;
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    if (outermostMind) return outermostMind;
  }
  return personObj.id;
}

export function hasMonetaryBudget(society: Society): boolean {
  if (readProp(society, "monetary") === false || readProp(society, "budget") === false) return false;
  if (society.liveSession && readProp(society.liveSession, "budget") === false) return false;
  const realm = readProp(society, "realm");
  if (realm && typeof realm === "object") {
    if (readProp(realm, "monetary") === false) return false;
    const realmKind = readProp(realm, "kind");
    if (realmKind === "non-monetary" || realmKind === "mind") return false;
  }
  if (society.sceneRenderer === "mind") return false;
  const roots = society.teams.filter((t) => t.parentId === null);
  return !(roots.length > 0 && roots.every((t) => t.groupType === "Mind" || t.sceneRenderer === "mind"));
}

export function declaredNeeds(society: Society): readonly NeedKey[] {
  return hasMonetaryBudget(society) ? ["energy", "hunger", "social", "mood", "budget"] : ["energy", "hunger", "social", "mood"];
}

export function resolveWeatherSignals(weather?: LiveWeather | NeedsWeatherInput): { rain: number; sun: number; temperature: number } {
  if (!weather) return { rain: 0, sun: 0.6, temperature: 20 };
  const input = weather as NeedsWeatherInput;
  const rain = clamp(input.weather_rain ?? input.rain ?? 0, 0, 1);
  const sun = clamp(input.weather_sun ?? input.sun ?? Math.max(0, 1 - rain), 0, 1);
  const temperature = typeof input.temperature === "number" && Number.isFinite(input.temperature) ? input.temperature : 20 - rain * 6 + sun * 4;
  return { rain, sun, temperature };
}

export function isExposedToRain(ctx: Pick<BodyNeedsInput, "weather" | "waitingTransit" | "inTransit" | "mode">): boolean {
  const { rain } = resolveWeatherSignals(ctx.weather);
  if (rain < 0.25) return false;
  return ctx.waitingTransit || (ctx.inTransit && !SHELTERED_MODES.has(normMode(ctx.mode)));
}

function classifyFromNeeds(
  needs: readonly string[],
  resolvedId: string | undefined,
  isCommonArea: boolean,
  isHomeFlag: boolean,
  isCafeFlag: boolean,
): PlaceClassification {
  const isHome = isHomeFlag || needs.includes("home");
  const isFood = needs.includes("eating");
  const isShop = needs.includes("shopping");
  const isCare = needs.includes("care");
  const isSocialVenue = needs.includes("leisure") || isFood || needs.includes("worship") || isCommonArea;
  const isSchool = !isHome && needs.includes("school");
  const isWork = !isHome && (needs.includes("work") || isSchool);
  return { resolvedId, isCommonArea, isHome, isFood, isCafe: isCafeFlag, isShop, isCare, isSocialVenue, isWork, isSchool, needs };
}

function resolvePlaceId(society: Society | undefined, placeId: string | undefined, anchors?: Record<string, string>): {
  resolvedId?: string | undefined;
  isCommonArea: boolean;
} {
  if (!placeId) return { resolvedId: undefined, isCommonArea: false };
  const mapped = anchors?.[placeId] ?? society?.liveSession?.anchors?.[placeId] ?? placeId;
  const directGroup = commonAreaGroup(mapped);
  if (directGroup !== null) return { resolvedId: directGroup, isCommonArea: true };
  if (placeId.startsWith("shared_room_")) {
    if (society) {
      const site = tripSites(society).find((s) => s.id === placeId);
      if (site?.anchor) {
        const fromAnchor = commonAreaGroup(site.anchor);
        if (fromAnchor !== null) return { resolvedId: fromAnchor, isCommonArea: true };
      }
      let candidate = placeId.slice("shared_room_".length);
      const teamIds = new Set(society.teams.map((t) => t.id));
      while (candidate.endsWith("_area") && !teamIds.has(candidate)) candidate = candidate.slice(0, -"_area".length);
      return { resolvedId: candidate, isCommonArea: true };
    }
    return { resolvedId: placeId.slice("shared_room_".length), isCommonArea: true };
  }
  return { resolvedId: mapped, isCommonArea: false };
}

// The needs a place serves. Explicit affordances (including []) are authoritative: nothing is inferred from the
// household flag, building use or kind, and a shared room of a place that offers nothing is no social venue.
function placeNeedsOf(place: PlaceKind, household: boolean, cafe: boolean, resolvedId: string, isCommonArea: boolean): PlaceClassification {
  const needs = placePurpose(place).needs;
  if (place.affordances !== undefined) return classifyFromNeeds(needs, resolvedId, isCommonArea && needs.length > 0, false, false);
  return classifyFromNeeds(needs, resolvedId, isCommonArea, household, cafe);
}

// Classifies a place solely from the society's declared places, groups and outdoor places and @noopolis/model placePurpose.
export function classifyPlace(
  society: Society | undefined,
  placeId: string | undefined,
  anchors?: Record<string, string>,
  fallbackKind?: PlaceKind,
): PlaceClassification {
  const { resolvedId, isCommonArea } = resolvePlaceId(society, placeId, anchors);
  if (society && resolvedId) {
    const team = society.teams.find((t) => t.id === resolvedId);
    if (team) {
      const household = isHousehold(team);
      return placeNeedsOf({ use: team.buildingUse, kind: household ? "house" : team.mapSymbol, affordances: team.affordances },
        household, team.buildingUse === "cafe", team.id, isCommonArea);
    }
    const outdoor = society.outdoorPlaces?.find((p) => p.id === resolvedId);
    if (outdoor) return placeNeedsOf({ kind: outdoor.kind, affordances: outdoor.affordances }, false, outdoor.kind === "cafe", outdoor.id, isCommonArea);
    const declared = society.places?.find((p) => p.id === resolvedId);
    if (declared) return placeNeedsOf(declared, declared.kind === "house", declared.use === "cafe" || declared.kind === "cafe", declared.id, isCommonArea);
  }
  if (fallbackKind && (fallbackKind.use || fallbackKind.kind)) {
    const purpose = placePurpose(fallbackKind);
    const isCafe = fallbackKind.use === "cafe" || fallbackKind.kind === "cafe";
    return classifyFromNeeds(purpose.needs, resolvedId, isCommonArea, fallbackKind.kind === "house", isCafe);
  }
  return { resolvedId, isCommonArea, isHome: false, isFood: false, isCafe: false, isShop: false, isCare: false, isSocialVenue: isCommonArea, isWork: false, isSchool: false, needs: [] };
}

function circadianEnergy(m: number): number {
  if (m < 420) return 56 + (m / 420) * 30;
  if (m < 1320) return 86 - ((m - 420) / 900) * 48;
  return 38 + ((m - 1320) / 120) * 18;
}

function mealCycleHunger(m: number): number {
  if (m < 450) return 18 + (m / 450) * 40;
  if (m < 510) return 58 - ((m - 450) / 60) * 38;
  if (m < 750) return 20 + ((m - 510) / 240) * 52;
  if (m < 825) return 72 - ((m - 750) / 75) * 48;
  if (m < 1125) return 24 + ((m - 825) / 300) * 52;
  if (m < 1200) return 76 - ((m - 1125) / 75) * 54;
  return 22 + ((m - 1200) / 240) * 10;
}

export function computeBodyNeeds(ctx: BodyNeedsInput): AgentNeedsSnapshot {
  const hash = seedHash(ctx.bodyId);
  const minuteOfDay = ((ctx.minute % 1440) + 1440) % 1440;
  const dayIndex = Math.max(0, Math.floor(ctx.minute / 1440));
  const commuting = ctx.inTransit || ctx.waitingTransit;
  const modeKey = normMode(ctx.mode);
  const exposed = isExposedToRain(ctx);
  const { rain, sun, temperature } = resolveWeatherSignals(ctx.weather);
  const place = classifyPlace(ctx.society, ctx.placeId, ctx.anchors, ctx.placeKind);
  const sleeping = isSleepingAtHome(ctx.bodyId, minuteOfDay, commuting, place.isHome);

  let energy = circadianEnergy(minuteOfDay) + hashOffset(hash, 0, 10);
  if (!commuting && place.isHome) energy += sleeping ? 14 : 7;
  else if (!commuting && place.isCafe) energy += 5;
  else if (!commuting && place.isCare) energy += 6;
  else if (commuting) energy -= ACTIVE_MODES.has(modeKey) ? 10 : exposed ? 11 : 5;
  else if (place.isWork) energy -= 4;
  // The night curve is a sleep curve. Someone at work or out drinking is awake, so they stay above the Zz band.
  const outAtNight = !commuting && !place.isHome && (place.isWork || place.isCafe || place.isSocialVenue || place.isFood);
  if (outAtNight && energy < 58) energy = 58;
  energy = clamp(round1(energy));

  const hungerPhase = ((minuteOfDay + hashOffset(hash, 5, 24)) % 1440 + 1440) % 1440;
  let hunger = mealCycleHunger(hungerPhase);
  if (!commuting && place.isFood) hunger -= 28;
  else if (!commuting && place.isHome) hunger -= 18;
  else if (commuting) hunger += 6;
  else if (place.isWork) hunger += 3;
  hunger = clamp(round1(hunger));

  let social = 58 + Math.sin(((minuteOfDay - 360) / 1440) * Math.PI * 2) * 5 + hashOffset(hash, 10, 14);
  if (ctx.nearbyCount > 0) social += Math.min(ctx.nearbyCount, 5) * 6;
  if (!commuting && place.isSocialVenue) social += 14;
  if (ctx.nearbyCount === 0 && (commuting || !place.isSocialVenue)) social -= commuting ? 8 : sleeping ? 1 : 4;
  social = clamp(round1(social));

  let mood = 68 + hashOffset(hash, 15, 10) + (energy - 55) * 0.25 - Math.max(0, hunger - 45) * 0.3 + (social - 50) * 0.22;
  if (hunger < 30) mood += 4;
  if (exposed) mood -= 14 + rain * 12;
  else if (sun >= 0.5 && rain < 0.1) mood += 4;
  if (temperature < 4 || temperature > 33) mood -= 5;
  if (ctx.waitingTransit) mood -= 8;
  if (!commuting && (place.isFood || place.isSocialVenue || place.isCare)) mood += 5;
  mood = clamp(round1(mood));

  const entries: NeedEntry[] = [
    { key: "energy", label: "Energy", value: energy, unit: "%" },
    { key: "hunger", label: "Hunger", value: hunger, unit: "%", inverted: true },
    { key: "social", label: "Social", value: social, unit: "%" },
    { key: "mood", label: "Mood", value: mood, unit: "%" },
  ];

  const monetary = ctx.monetary ?? (ctx.society ? hasMonetaryBudget(ctx.society) : true);
  if (!monetary) return { bodyId: ctx.bodyId, entries, energy, hunger, social, mood };

  const dailyAllowance = 50;
  const base = dailyAllowance + hashOffset(hash, 20, 16);
  const earns = ctx.hasWorkplace ?? (!place.isSchool && place.isWork);
  const workProgress = clamp((minuteOfDay - 480) / 570, 0, 1);
  const earnedToday = earns ? round1(Math.floor(workProgress * 9) * 4) : 0;
  const routineSpend = (minuteOfDay >= 750 ? 8 : 0) + (minuteOfDay >= 1110 ? 6 : 0);
  let liveSpend = 0;
  if (!commuting && place.isCafe) liveSpend += 6;
  else if (!commuting && place.isFood) liveSpend += 12;
  else if (!commuting && place.isShop) liveSpend += 10;
  const spentToday = round1(routineSpend + liveSpend);
  const budget = Math.max(0, round1(base + dayIndex * 10 + earnedToday - spentToday));

  return {
    bodyId: ctx.bodyId, entries, energy, hunger, social, mood,
    budget, dailyAllowance, earnedToday, spentToday,
    wallet: { balance: budget, dailyAllowance, earnedToday, spentToday, currency: "cr" },
  };
}

// Holds ONLY the latest observed live frame pointer (zero accumulated vitals state).
let cachedLive: { projectId: string; frame: LiveNeedsFrameInput; anchors?: Record<string, string> | undefined } | null = null;
export function setLiveNeedsFrame(projectId: string, frame: LiveNeedsFrameInput | null, anchors?: Record<string, string>): void {
  cachedLive = frame ? { projectId, frame, anchors } : null;
}

const isWaiting = (fa: FrameAgent | undefined): boolean =>
  Boolean(fa?.awaitingEntry || (fa?.stage && WAITING_STAGES.has(fa.stage.toLowerCase())));

function bodyHasWorkplace(byId: ReadonlyMap<string, Team>, members: readonly Person[]): boolean {
  return members.some((p) => p.householdRole !== "child" && p.teamIds.some((tid) => {
    const team = byId.get(tid);
    return Boolean(team && !isHousehold(team) && team.groupType !== "Mind"
      && placePurpose({ use: team.buildingUse, kind: team.mapSymbol, affordances: team.affordances }).needs.includes("work"));
  }));
}

export function getAllAgentVitals(society: Society, frame?: LiveNeedsFrameInput | null, anchors?: Record<string, string>): Map<string, BodyVitalsRecord> {
  const active = frame !== undefined ? frame : cachedLive?.projectId === society.id ? cachedLive.frame : null;
  const activeAnchors = anchors ?? (cachedLive?.projectId === society.id ? cachedLive.anchors : undefined) ?? society.liveSession?.anchors;
  const tick = active?.tick ?? 0;
  const minute = active?.daylight?.minute ?? active?.localMinute ?? society.liveSession?.startMinute ?? 540;
  const monetary = hasMonetaryBudget(society);
  const teamById = new Map<string, Team>(society.teams.map((t) => [t.id, t]));
  const bodies = new Map<string, Person[]>();
  for (const person of society.people) {
    const bodyId = person.teamIds.length && society.teams.length ? bodyIdIn(teamById, person) : person.id;
    const list = bodies.get(bodyId);
    if (list) list.push(person);
    else bodies.set(bodyId, [person]);
  }
  const byAgentId = new Map<string, FrameAgent>(active ? active.agents.map((a) => [a.id, a]) : []);
  const bodyFrames = new Map<string, { members: Person[]; fa?: FrameAgent | undefined; placeId?: string | undefined; inTransit: boolean; waitingTransit: boolean }>();
  const placeOccupancy = new Map<string, number>();
  for (const [bodyId, members] of bodies) {
    const mindTeam = teamById.get(bodyId);
    const fa = byAgentId.get(bodyId)
      ?? (mindTeam?.leadId ? byAgentId.get(mindTeam.leadId) : undefined)
      ?? members.map((m) => byAgentId.get(m.id)).find((found): found is FrameAgent => Boolean(found));
    const inTransit = Boolean(fa?.to && (fa.progress ?? 1) < 0.99);
    const waitingTransit = isWaiting(fa);
    const placeId = fa?.place || fa?.from;
    bodyFrames.set(bodyId, { members, fa, placeId, inTransit, waitingTransit });
    if (placeId && !inTransit) placeOccupancy.set(placeId, (placeOccupancy.get(placeId) ?? 0) + 1);
  }
  const result = new Map<string, BodyVitalsRecord>();
  for (const [bodyId, { members, fa, placeId, inTransit, waitingTransit }] of bodyFrames) {
    const mode = fa?.mode || (fa?.footMoving ? "Walk" : inTransit ? "Walk" : "At place");
    const nearbyCount = placeId && !inTransit ? Math.max(0, (placeOccupancy.get(placeId) ?? 1) - 1) : 0;
    const exposedToRain = isExposedToRain({ weather: active?.weather, waitingTransit, inTransit, mode });
    const needs = computeBodyNeeds({
      society, bodyId, tick, minute, weather: active?.weather, agent: fa, placeId, anchors: activeAnchors,
      nearbyCount, waitingTransit, inTransit, mode, monetary, hasWorkplace: bodyHasWorkplace(teamById, members),
    });
    result.set(bodyId, { bodyId, personIds: members.map((m) => m.id), needs, exposedToRain, placeId, moving: inTransit || waitingTransit });
  }
  return result;
}

function summarizeVitals(all: ReadonlyMap<string, BodyVitalsRecord>, monetary: boolean): SocietyEconomySummary {
  const bodyCount = all.size;
  if (bodyCount === 0) {
    return {
      bodyCount: 0, monetary,
      ...(monetary ? { totalCredits: 0, averageCredits: 0, earnedToday: 0, spentToday: 0 } : {}),
      averageEnergy: 0, averageHunger: 0, averageSocial: 0, averageMood: 0,
    };
  }
  let energySum = 0, hungerSum = 0, socialSum = 0, moodSum = 0, creditsSum = 0, earnedSum = 0, spentSum = 0;
  for (const { needs } of all.values()) {
    energySum += needs.energy; hungerSum += needs.hunger; socialSum += needs.social; moodSum += needs.mood;
    if (monetary) { creditsSum += needs.budget ?? 0; earnedSum += needs.earnedToday ?? 0; spentSum += needs.spentToday ?? 0; }
  }
  return {
    bodyCount, monetary,
    ...(monetary ? { totalCredits: round1(creditsSum), averageCredits: round1(creditsSum / bodyCount), earnedToday: round1(earnedSum), spentToday: round1(spentSum) } : {}),
    averageEnergy: round1(energySum / bodyCount), averageHunger: round1(hungerSum / bodyCount),
    averageSocial: round1(socialSum / bodyCount), averageMood: round1(moodSum / bodyCount),
  };
}

export function getSocietyEconomySummary(society: Society, frame?: LiveNeedsFrameInput | null, anchors?: Record<string, string>): SocietyEconomySummary {
  return summarizeVitals(getAllAgentVitals(society, frame, anchors), hasMonetaryBudget(society));
}

/** The frame's vitals by body and person, and the economy, from vitals already worked out. */
export function vitalsPayload(society: Society, all: ReadonlyMap<string, BodyVitalsRecord>): { vitals: Record<string, LiveAgentVitals>; economy: LiveEconomySummary } {
  const vitals: Record<string, LiveAgentVitals> = {};
  for (const record of all.values()) {
    const item: LiveAgentVitals = {
      bodyId: record.bodyId, energy: record.needs.energy, hunger: record.needs.hunger,
      social: record.needs.social, mood: record.needs.mood,
      ...(record.needs.budget !== undefined ? { budget: record.needs.budget } : {}),
    };
    vitals[record.bodyId] = item;
    for (const pid of record.personIds) vitals[pid] = item;
  }
  const summary = summarizeVitals(all, hasMonetaryBudget(society));
  const economy: LiveEconomySummary = {
    bodyCount: summary.bodyCount, monetary: summary.monetary,
    ...(summary.totalCredits !== undefined ? { totalCredits: summary.totalCredits } : {}),
    ...(summary.averageCredits !== undefined ? { averageCredits: summary.averageCredits } : {}),
    averageEnergy: summary.averageEnergy, averageMood: summary.averageMood,
  };
  return { vitals, economy };
}
