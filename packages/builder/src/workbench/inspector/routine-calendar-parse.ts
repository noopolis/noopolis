// Date, clock, spread, weekday and place-resolution helpers for the Routine calendar.
import {
  canonicalPlaceId,
  commonAreaGroup,
  entity,
  isHousehold,
  populationWeekdays,
  resolvePlaceAffordances,
  tripSites,
  type Society,
  type TimeSpread,
} from "@noopolis/model";
import type {
  RoutineBlockKind,
  RoutinePlaceRef,
  RoutineSessionSnapshot,
  RoutineWeekday,
} from "./routine-calendar-types.ts";

export interface ResolvedPlaceInfo extends RoutinePlaceRef {
  isHome: boolean;
  isWork: boolean;
  isSchool: boolean;
  isFood: boolean;
  isClinic: boolean;
  isLeisure: boolean;
  isWeekendVenue: boolean;
}

export const DEFAULT_BASE_DATE = "2026-06-01"; // Monday: dayIndex 0 aligns with Simfile weekday 0 ("mon").
export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

const WEEKEND_USES = new Set(["cafe", "restaurant", "cinema", "museum", "park", "temple", "church", "bar", "grocery", "mall"]);
const FOOD_USES = new Set(["cafe", "restaurant", "bakery"]);

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export const readProp = (obj: object, key: string): unknown => (key in obj ? Reflect.get(obj, key) : undefined);
export const strProp = (obj: object, key: string): string | undefined => {
  const v = readProp(obj, key);
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
};
export const numProp = (obj: object, key: string): number | undefined => {
  const v = readProp(obj, key);
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
};

export function formatClock(minutes: number): string {
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return String(Math.floor(wrapped / 60)).padStart(2, "0") + ":" + String(wrapped % 60).padStart(2, "0");
}

export function parseClockSafe(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
  if (typeof value !== "string") return undefined;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return undefined;
  const h = Number(match[1]), m = Number(match[2]);
  return h >= 0 && h <= 24 && m >= 0 && m < 60 ? h * 60 + m : undefined;
}

export function parseDurationMinutes(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, Math.round(value));
  if (typeof value === "string") {
    const m = /^(\d+(?:\.\d+)?)\s*(s|m|h|d)$/i.exec(value.trim());
    if (!m) return undefined;
    const n = Number(m[1]), u = (m[2] ?? "m").toLowerCase();
    return Math.round(u === "h" ? n * 60 : u === "d" ? n * 1440 : u === "s" ? n / 60 : n);
  }
  if (!isObj(value)) return undefined;
  if ("mean" in value) return parseDurationMinutes(value["mean"]);
  if ("from" in value && "to" in value) {
    const a = parseDurationMinutes(value["from"]), b = parseDurationMinutes(value["to"]);
    if (a !== undefined && b !== undefined) return Math.round((a + b) / 2);
  }
  if (Array.isArray(value["uniform"]) && value["uniform"].length === 2) {
    const a = parseDurationMinutes(value["uniform"][0]), b = parseDurationMinutes(value["uniform"][1]);
    if (a !== undefined && b !== undefined) return Math.round((a + b) / 2);
  }
  if (Array.isArray(value["normal"]) && value["normal"].length >= 1) return parseDurationMinutes(value["normal"][0]);
  return undefined;
}

export function parseTimeSpreadMinutes(spread: TimeSpread | unknown, offsetMinutes = 0): number | undefined {
  if (typeof spread === "string") {
    const m = parseClockSafe(spread);
    return m === undefined ? undefined : ((m + offsetMinutes) % 1440 + 1440) % 1440;
  }
  if (!isObj(spread)) return undefined;
  if ("mean" in spread) return parseTimeSpreadMinutes(spread["mean"], offsetMinutes);
  if ("from" in spread && "to" in spread) {
    const a = parseTimeSpreadMinutes(spread["from"], offsetMinutes), b = parseTimeSpreadMinutes(spread["to"], offsetMinutes);
    if (a !== undefined && b !== undefined) return Math.round((a + b) / 2);
  }
  if (Array.isArray(spread["uniform"]) && spread["uniform"].length === 2) {
    const a = parseTimeSpreadMinutes(spread["uniform"][0], offsetMinutes), b = parseTimeSpreadMinutes(spread["uniform"][1], offsetMinutes);
    if (a !== undefined && b !== undefined) return Math.round((a + b) / 2);
  }
  if (Array.isArray(spread["normal"]) && spread["normal"].length >= 1) return parseTimeSpreadMinutes(spread["normal"][0], offsetMinutes);
  return undefined;
}

export function parseWeekdays(value: unknown): RoutineWeekday[] | undefined {
  if (!value) return undefined;
  if (Array.isArray(value)) {
    const out: RoutineWeekday[] = [];
    for (const item of value) {
      if (typeof item === "string") {
        const lower = item.trim().toLowerCase().slice(0, 3) as RoutineWeekday;
        if ((populationWeekdays as readonly string[]).includes(lower) && !out.includes(lower)) out.push(lower);
      } else if (typeof item === "number" && Number.isInteger(item)) {
        const day = populationWeekdays[((item % 7) + 7) % 7];
        if (day && !out.includes(day)) out.push(day);
      }
    }
    return out.length ? out : undefined;
  }
  if (isObj(value) && Array.isArray(value["on"])) return parseWeekdays(value["on"]);
  return undefined;
}

export function formatDaysLabel(days: readonly RoutineWeekday[] | undefined): string {
  if (!days || days.length === 0 || days.length === 7) return "Every day";
  const set = new Set(days);
  if (days.length === 5 && ["mon", "tue", "wed", "thu", "fri"].every((d) => set.has(d as RoutineWeekday))) return "Mon-Fri";
  if (days.length === 2 && set.has("sat") && set.has("sun")) return "Sat-Sun";
  return days.map((d) => d.charAt(0).toUpperCase() + d.slice(1)).join(", ");
}

export function needToBlockKind(need: string, id = ""): RoutineBlockKind {
  const key = (need + " " + id).toLowerCase();
  if (/sleep|rest/.test(key)) return "sleep";
  if (/home/.test(key)) return "home";
  if (/eat|lunch|dinner|breakfast|meal|food|cafe|hunger/.test(key)) return "meal";
  if (/work|shift|office|school|class|teach|study/.test(key)) return "work";
  if (/meeting|delivery|appointment|clinic|care/.test(key)) return "event";
  return "visit";
}

export function parseIsoDate(iso: string): { year: number; month: number; day: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  return m ? { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) } : { year: 2026, month: 6, day: 1 };
}

export function toIsoDate(year: number, month: number, day: number): string {
  const d = new Date(Date.UTC(year, month - 1, day));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function addDaysIso(baseIso: string, delta: number): string {
  const { year, month, day } = parseIsoDate(baseIso);
  return toIsoDate(year, month, day + delta);
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const a = parseIsoDate(fromIso), b = parseIsoDate(toIso);
  return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000);
}

export function weekdayOfIso(iso: string): RoutineWeekday {
  const { year, month, day } = parseIsoDate(iso);
  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return populationWeekdays[(utcDay + 6) % 7] ?? "mon";
}

export function buildPlaceResolver(society: Society, session: RoutineSessionSnapshot | null): (raw: string | undefined) => ResolvedPlaceInfo | undefined {
  const teams = new Map(society.teams.map((t) => [t.id, t]));
  const outdoors = new Map((society.outdoorPlaces ?? []).map((p) => [p.id, p]));
  const sites = tripSites(society);
  const knownIds = new Set([...teams.keys(), ...outdoors.keys(), ...(society.places ?? []).map((p) => p.id)]);
  const anchors = { ...society.liveSession?.anchors, ...session?.anchors };

  const makeInfo = (placeId: string, placeName: string, placeTargetId: string | undefined, extra?: {
    isHome?: boolean | undefined; use?: string | undefined; mapSymbol?: string | undefined; isOutdoor?: boolean | undefined;
  }): ResolvedPlaceInfo => {
    const affordances = resolvePlaceAffordances(society, placeId);
    const needs = new Set(affordances.flatMap((a) => [a.kind, ...a.satisfies]));
    const use = (extra?.use ?? "").toLowerCase();
    const isHome = Boolean(extra?.isHome) || needs.has("home");
    const isSchool = use === "school" || extra?.mapSymbol === "school" || needs.has("school") || needs.has("teach");
    const isFood = FOOD_USES.has(use) || needs.has("eating");
    const isClinic = use === "clinic" || needs.has("care");
    const isWork = !isHome && (needs.has("work") || isSchool || (!extra?.isOutdoor && !isFood && !needs.has("leisure")));
    const isLeisure = Boolean(extra?.isOutdoor) || needs.has("leisure") || needs.has("worship") || needs.has("social");
    const isWeekendVenue = Boolean(extra?.isOutdoor) || WEEKEND_USES.has(use) || isFood || needs.has("worship") || needs.has("leisure");
    return {
      placeId, placeName,
      placeTargetId: placeTargetId && entity(society, placeTargetId) ? placeTargetId : undefined,
      isHome, isWork, isSchool, isFood, isClinic, isLeisure, isWeekendVenue,
    };
  };

  return (raw: string | undefined): ResolvedPlaceInfo | undefined => {
    if (!raw || !raw.trim()) return undefined;
    const trimmed = raw.trim();
    const canonical = canonicalPlaceId(anchors[trimmed] ?? trimmed, knownIds);
    const lower = canonical.toLowerCase();
    const team = teams.get(canonical) ?? society.teams.find((t) => t.id.toLowerCase() === lower || t.name.toLowerCase() === lower);
    if (team) return makeInfo(team.id, team.name, team.id, { isHome: isHousehold(team), use: team.buildingUse, mapSymbol: team.mapSymbol });
    const outdoor = outdoors.get(canonical) ?? (society.outdoorPlaces ?? []).find((p) => p.id.toLowerCase() === lower || p.name.toLowerCase() === lower);
    if (outdoor) return makeInfo(outdoor.id, outdoor.name, outdoor.district, { use: outdoor.kind, isOutdoor: true });
    const site = sites.find((s) => s.id.toLowerCase() === lower || s.anchor?.toLowerCase() === lower || s.name.toLowerCase() === lower);
    if (site) {
      const parentTeam = teams.get(commonAreaGroup(site.anchor) ?? site.id);
      if (parentTeam) return makeInfo(site.id, site.name, parentTeam.id, { isHome: isHousehold(parentTeam), use: parentTeam.buildingUse, mapSymbol: parentTeam.mapSymbol });
    }
    const label = session?.placeLabels[trimmed] ?? session?.placeLabels[canonical] ?? trimmed;
    return makeInfo(canonical, label, undefined);
  };
}
