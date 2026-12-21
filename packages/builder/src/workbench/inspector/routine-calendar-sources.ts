// Extracts single-source-of-truth routine data for an agent from trips, population group routines,
// Simfile actors/cohorts/goals/rules/generators, person.schedule, civics laws and road changes.
import {
  isHousehold,
  livesAt,
  minuteOf,
  nativeWorld,
  projectPopulation,
  resolvePlaceAffordances,
  resolvePopulationGroups,
  ruleSentence,
  tickMinutes,
  tripsOf,
  meetingLegs,
  worksAt,
  type CivicRule,
  type DurationSpread,
  type LawChange,
  type Person,
  type PopulationActivity,
  type ResolvedLeafGroup,
  type SimWorld,
  type Society,
  type Trip,
} from "@noopolis/model";
import { populations } from "../../worlds/contract/index.ts";
import {
  buildPlaceResolver,
  DEFAULT_BASE_DATE,
  formatClock,
  formatDaysLabel,
  isObj,
  needToBlockKind,
  numProp,
  parseClockSafe,
  parseDurationMinutes,
  parseTimeSpreadMinutes,
  parseWeekdays,
  readProp,
  strProp,
  type ResolvedPlaceInfo,
} from "./routine-calendar-parse.ts";
import type {
  RoutineBlockKind,
  RoutineGoalItem,
  RoutineSessionSnapshot,
  RoutineSpecialEvent,
  RoutineSpecialEventKind,
  RoutineWeekday,
} from "./routine-calendar-types.ts";

export interface ParsedTripSource {
  trip: Trip;
  days?: readonly RoutineWeekday[] | undefined;
  dateIso?: string | undefined;
  dayIndex?: number | undefined;
  specialKind?: RoutineSpecialEventKind | undefined;
  fromPlace: ResolvedPlaceInfo;
  toPlace: ResolvedPlaceInfo;
  departureMinute: number;
  arrivalMinute: number;
}

export interface ParsedTimedGoal {
  id: string;
  title: string;
  kind: RoutineBlockKind;
  specialKind?: RoutineSpecialEventKind | undefined;
  startMinute: number;
  endMinute: number;
  travelMinutes: number;
  place?: ResolvedPlaceInfo | undefined;
  days?: readonly RoutineWeekday[] | undefined;
  dateIso?: string | undefined;
  dayIndex?: number | undefined;
  source: "activity" | "goal" | "schedule";
}

export interface ExtractedRoutineSources {
  personKind: "named" | "promoted" | "crowd";
  originLabel?: string | undefined;
  baseDateIso: string;
  startMinute: number;
  minutesPerTick: number;
  homePlace?: ResolvedPlaceInfo | undefined;
  workPlace?: ResolvedPlaceInfo | undefined;
  trips: ParsedTripSource[];
  timedGoals: ParsedTimedGoal[];
  goalItems: RoutineGoalItem[];
  specialEvents: RoutineSpecialEvent[];
  hasRoutine: boolean;
  editableTrips: boolean;
  resolvePlace(raw: string | undefined): ResolvedPlaceInfo | undefined;
}


function tripSpecialKind(trip: Trip): RoutineSpecialEventKind | undefined {
  const id = trip.id.toLowerCase();
  const chan = trip.channels.join(" ").toLowerCase();
  if (id.includes("meeting") || chan.includes("meeting")) return "meeting";
  if (id.includes("delivery") || chan.includes("delivery")) return "delivery";
  if (id.includes("client") || id.includes("appointment") || id.includes("clinic") || chan.includes("client visit") || chan.includes("appointment")) return "appointment";
  return undefined;
}

function findPopulationLeaf(society: Society, person: Person): {
  leaf?: ResolvedLeafGroup | undefined; origin?: string | undefined; cohortHint?: string | undefined;
} {
  const promotedFrom = strProp(person, "promotedFrom");
  const rawRef = promotedFrom ?? strProp(person, "group") ?? strProp(person, "cohort") ?? /^([a-z0-9-]+)[:.]\d+$/.exec(person.id)?.[1];
  const cohortHint = rawRef ? rawRef.split(/[:.]/)[0] : undefined;
  const settings = projectPopulation(society, populations.preset);
  if (!settings || !cohortHint) return { origin: promotedFrom, cohortHint };
  const exact = resolvePopulationGroups(settings).find((l) => l.id === cohortHint || cohortHint.startsWith(l.id + "-"));
  return { leaf: exact, origin: promotedFrom ?? exact?.label, cohortHint };
}

function resolvePlaceFromChoice(
  at: PopulationActivity["at"],
  home: ResolvedPlaceInfo | undefined,
  work: ResolvedPlaceInfo | undefined,
  society: Society,
  resolvePlace: (raw: string | undefined) => ResolvedPlaceInfo | undefined,
): ResolvedPlaceInfo | undefined {
  if (at === "home") return home;
  if (at === "work") return work ?? home;
  for (const team of society.teams) {
    if (isHousehold(team) || team.groupType === "Circle") continue;
    if (resolvePlaceAffordances(society, team.id).some((a) => at.affordance.includes(a.kind) || a.satisfies.some((s) => at.affordance.includes(s)))) {
      return resolvePlace(team.id);
    }
  }
  for (const spot of society.outdoorPlaces ?? []) {
    if (resolvePlaceAffordances(society, spot.id).some((a) => at.affordance.includes(a.kind) || a.satisfies.some((s) => at.affordance.includes(s)))) {
      return resolvePlace(spot.id);
    }
  }
  return undefined;
}

function resolveGoalAt(
  at: unknown,
  anchors: Record<string, string[] | Record<string, number>> | undefined,
  resolvePlace: (raw: string | undefined) => ResolvedPlaceInfo | undefined,
): ResolvedPlaceInfo | undefined {
  if (typeof at === "string") {
    const anchored = anchors?.[at];
    if (Array.isArray(anchored) && anchored[0]) return resolvePlace(anchored[0]);
    if (isObj(anchored)) {
      const firstKey = Object.keys(anchored)[0];
      if (firstKey) return resolvePlace(firstKey);
    }
    return resolvePlace(at);
  }
  if (isObj(at)) {
    const firstKey = Object.keys(at)[0];
    if (firstKey) return resolvePlace(firstKey);
  }
  return undefined;
}

function describeLawChange(change: LawChange, rules: readonly CivicRule[], society: Society): { title: string; detail: string } {
  const actor = society.people.find((p) => p.id === change.by)?.name ?? change.by;
  if (change.kind === "enact") return { title: `Law enacted: ${change.rule.title}`, detail: `${actor} enacted rule` };
  if (change.kind === "amend") return { title: `Law amended: ${change.rule.title}`, detail: `${actor} amended rule` };
  const rule = rules.find((r) => r.id === change.ruleId);
  if (change.kind === "repeal") return { title: `Law repealed: ${rule?.title ?? change.ruleId}`, detail: `${actor} repealed rule` };
  return { title: `Rule report: ${rule?.title ?? change.ruleId}`, detail: change.note || `Reported by ${actor}` };
}

function lawAffectsPerson(change: LawChange, rules: readonly CivicRule[], person: Person): boolean {
  if (change.by === person.id || (change.kind === "report" && change.subject === person.id)) return true;
  const rule = change.kind === "enact" || change.kind === "amend" ? change.rule : rules.find((r) => r.id === change.ruleId);
  return Boolean(rule && (rule.attributes.length === 0 || (person.civicRole !== undefined && rule.attributes.includes(person.civicRole))));
}

function extractSimfileGoals(
  world: SimWorld | null | undefined,
  person: Person,
  cohortHint: string | undefined,
  startMinute: number,
  resolvePlace: (raw: string | undefined) => ResolvedPlaceInfo | undefined,
): { timed: ParsedTimedGoal[]; goals: RoutineGoalItem[]; events: RoutineSpecialEvent[] } {
  const timed: ParsedTimedGoal[] = [], goals: RoutineGoalItem[] = [], events: RoutineSpecialEvent[] = [];
  if (!world) return { timed, goals, events };
  const actor = world.actors?.[person.id];
  const cohortKey = cohortHint && world.cohorts
    ? Object.keys(world.cohorts).find((k) => k === cohortHint || k.startsWith(cohortHint + "-") || cohortHint.startsWith(k))
    : undefined;
  const cohort = cohortKey ? world.cohorts?.[cohortKey] : undefined;
  const rawGoals = actor?.goals ?? cohort?.goals ?? [];

  rawGoals.forEach((raw, index) => {
    if (!isObj(raw)) return;
    const place = resolveGoalAt(raw["at"], cohort?.anchors, resolvePlace);
    const label = strProp(raw, "label") ?? strProp(raw, "title") ?? strProp(raw, "id") ?? (place ? (place.isHome ? "Return home" : place.placeName) : `Goal ${index + 1}`);
    const start = parseTimeSpreadMinutes(raw["by"], startMinute) ?? parseTimeSpreadMinutes(raw["not_before"] ?? raw["notBefore"], startMinute);
    const stay = parseDurationMinutes(raw["stay"]) ?? (place?.isHome ? 0 : 60);
    const takes = parseDurationMinutes(raw["takes"] && isObj(raw["takes"]) ? raw["takes"]["about"] : raw["takes"]) ?? 15;
    const days = parseWeekdays(raw["days"]);
    const dateIso = strProp(raw, "date"), dayIndex = numProp(raw, "day");
    const kind = place?.isHome ? "home" : place?.isFood ? "meal" : place?.isWork ? "work" : needToBlockKind(label, strProp(raw, "id") ?? "");
    goals.push({
      id: `sim-goal-${index}`, title: label,
      placeId: place?.placeId, placeName: place?.placeName, placeTargetId: place?.placeTargetId,
      timeLabel: start !== undefined ? `${formatClock(start)}${stay > 0 ? ` (${stay}m)` : ""}` : undefined,
      daysLabel: dateIso ?? formatDaysLabel(days), detail: place?.placeName ? `At ${place.placeName}` : undefined,
    });
    if (start === undefined) return;
    if (dateIso || dayIndex !== undefined) {
      events.push({
        id: `goal-event-${index}`, kind: "appointment", title: label, detail: place?.placeName ? `Scheduled at ${place.placeName}` : undefined,
        dateIso, dayIndex, startMinute: start, endMinute: stay > 0 ? Math.min(1440, start + stay) : undefined,
        placeId: place?.placeId, placeName: place?.placeName, placeTargetId: place?.placeTargetId, source: "goal",
      });
    }
    timed.push({ id: `sim-goal-${index}`, title: label, kind, startMinute: start, endMinute: Math.min(1440, start + Math.max(stay, 15)), travelMinutes: takes, place, days, dateIso, dayIndex, source: "goal" });
  });
  return { timed, goals, events };
}

function extractPersonSchedule(
  person: Person,
  resolvePlace: (raw: string | undefined) => ResolvedPlaceInfo | undefined,
): { timed: ParsedTimedGoal[]; events: RoutineSpecialEvent[] } {
  const timed: ParsedTimedGoal[] = [], events: RoutineSpecialEvent[] = [];
  const raw = person.schedule;
  const list = Array.isArray(raw) ? raw : isObj(raw) ? (Array.isArray(raw["entries"]) ? raw["entries"] : Array.isArray(raw["events"]) ? raw["events"] : [raw]) : [];
  list.forEach((entry, index) => {
    if (!isObj(entry)) return;
    const start = parseClockSafe(entry["start"] ?? entry["at"] ?? entry["time"]);
    const duration = parseDurationMinutes(entry["duration"] ?? entry["minutes"] ?? entry["stay"]) ?? 45;
    const title = strProp(entry, "title") ?? strProp(entry, "label") ?? strProp(entry, "name") ?? strProp(entry, "task");
    const place = resolvePlace(strProp(entry, "place") ?? strProp(entry, "to") ?? strProp(entry, "location"));
    const days = parseWeekdays(entry["days"]), dateIso = strProp(entry, "date"), dayIndex = numProp(entry, "day");
    const rawKind = (strProp(entry, "kind") ?? "").toLowerCase();
    const specialKind: RoutineSpecialEventKind | undefined = rawKind === "meeting" ? "meeting" : rawKind === "delivery" ? "delivery" : rawKind === "appointment" ? "appointment" : rawKind === "world" ? "world" : dateIso || dayIndex !== undefined ? "appointment" : undefined;
    if (!title && start === undefined) return;
    const label = title ?? (place ? `Visit ${place.placeName}` : `Scheduled item ${index + 1}`);
    if (specialKind) {
      events.push({
        id: `schedule-event-${index}`, kind: specialKind, title: label, detail: strProp(entry, "note") ?? strProp(entry, "detail"),
        dateIso, dayIndex, weekdays: days, startMinute: start, endMinute: start !== undefined ? Math.min(1440, start + duration) : undefined,
        placeId: place?.placeId, placeName: place?.placeName, placeTargetId: place?.placeTargetId, source: "schedule",
      });
    }
    if (start !== undefined) {
      timed.push({ id: `schedule-${index}`, title: label, kind: specialKind ? "event" : needToBlockKind(rawKind, label), specialKind, startMinute: start, endMinute: Math.min(1440, start + Math.max(duration, 15)), travelMinutes: 10, place, days, dateIso, dayIndex, source: "schedule" });
    }
  });
  return { timed, events };
}

function tickToDayMinute(tick: number, startMinute: number, minutesPerTick: number): { dayIndex: number; minute: number } {
  const total = startMinute + Math.max(0, tick) * minutesPerTick;
  return { dayIndex: Math.floor(total / 1440), minute: Math.round(total % 1440) };
}

export function extractRoutineSources(
  society: Society,
  person: Person,
  session: RoutineSessionSnapshot | null,
  baseDateOverride?: string,
): ExtractedRoutineSources {
  const world = nativeWorld(society);
  const rawInitial = world?.variables?.local_minute?.initial;
  const worldStart = typeof rawInitial === "number" && Number.isFinite(rawInitial) ? rawInitial : undefined;
  const explicitStart: number | undefined = society.liveSession?.startMinute ?? worldStart;
  const startMinute: number = session?.startMinute ?? explicitStart ?? 360;
  const goalOffset: number = explicitStart ?? 0;
  let minutesPerTick = session?.minutesPerTick ?? 1;
  if (!session && world?.clock && (world.clock.sim_per_tick || world.clock.tick)) {
    try { minutesPerTick = tickMinutes(world.clock); } catch { minutesPerTick = 1; }
  }
  const baseDateIso = baseDateOverride ?? (world?.clock ? strProp(world.clock, "start_date") : undefined) ?? DEFAULT_BASE_DATE;
  const resolvePlace = buildPlaceResolver(society, session);

  // Where the profile says the person lives and works (the model's whereabouts), which its derived day follows.
  const homeTeam = livesAt(society, person);
  const workTeam = worksAt(society, person);
  const homePlace = homeTeam ? resolvePlace(homeTeam.id) : undefined;
  const workPlace = workTeam ? resolvePlace(workTeam.id) : undefined;

  const promotedFrom = strProp(person, "promotedFrom");
  const isCrowdFlag = readProp(person, "isCrowd") === true || readProp(person, "crowd") === true || /^[a-z0-9-]+[:.]\d+$/.test(person.id);
  const personKind: "named" | "promoted" | "crowd" = promotedFrom ? "promoted" : isCrowdFlag ? "crowd" : "named";
  const { leaf, origin, cohortHint } = findPopulationLeaf(society, person);

  const rawShift = readProp(person, "shift") ?? readProp(person, "workHours");
  // A named person with no other routine shows the day its home and workplace give it, as the live session plays it.
  const otherRoutine = personKind !== "named" || !!leaf || Array.isArray(rawShift) || !!(world?.places || world?.presence || world?.routes || world?.actors);
  const trips: ParsedTripSource[] = [], specialEvents: RoutineSpecialEvent[] = [];
  // A group's weekly meeting shows on its days, as the live session plays it (group-meetings.ts).
  for (const trip of [...(otherRoutine ? person.trips ?? [] : tripsOf(society, person)), ...meetingLegs(society, person)]) {
    const dep = parseClockSafe(trip.departure) ?? minuteOf(trip.departure);
    const arr = Math.min(1440, dep + Math.max(1, Math.round(trip.minutes)));
    const fallback = (id: string): ResolvedPlaceInfo => ({ placeId: id, placeName: id, isHome: false, isWork: false, isSchool: false, isFood: false, isClinic: false, isLeisure: false, isWeekendVenue: false });
    const fromPlace = resolvePlace(trip.from) ?? fallback(trip.from), toPlace = resolvePlace(trip.to) ?? fallback(trip.to);
    const days = parseWeekdays(readProp(trip, "days")), dateIso = strProp(trip, "date"), dayIndex = numProp(trip, "day");
    const specialKind = tripSpecialKind(trip);
    trips.push({ trip, days, dateIso, dayIndex, specialKind, fromPlace, toPlace, departureMinute: dep, arrivalMinute: arr });
    if (specialKind && !trip.id.startsWith("return")) {
      specialEvents.push({
        id: `trip-event-${trip.id}`, kind: specialKind,
        title: specialKind === "meeting" ? `Meeting at ${toPlace.placeName}` : specialKind === "delivery" ? `Delivery to ${toPlace.placeName}` : `Appointment at ${toPlace.placeName}`,
        detail: `${trip.mode} (${trip.minutes}m)${trip.party ? ` · ${trip.party}` : ""}`,
        dateIso, dayIndex, weekdays: days, startMinute: arr,
        placeId: toPlace.placeId, placeName: toPlace.placeName, placeTargetId: toPlace.placeTargetId, source: "trip",
      });
    }
  }

  if (!trips.length && Array.isArray(rawShift) && rawShift.length === 2 && workPlace) {
    const start = parseClockSafe(rawShift[0]), end = parseClockSafe(rawShift[1]);
    if (start !== undefined && end !== undefined && end > start) {
      const originPlace = homePlace ?? workPlace;
      trips.push(
        { trip: { id: "shift-out", from: originPlace.placeId, to: workPlace.placeId, departure: formatClock(Math.max(0, start - 15)), minutes: 15, mode: "Walk", channels: [] }, fromPlace: originPlace, toPlace: workPlace, departureMinute: Math.max(0, start - 15), arrivalMinute: start },
        { trip: { id: "shift-back", from: workPlace.placeId, to: originPlace.placeId, departure: formatClock(end), minutes: 15, mode: "Walk", channels: [] }, fromPlace: workPlace, toPlace: originPlace, departureMinute: end, arrivalMinute: Math.min(1440, end + 15) },
      );
    }
  }

  const timedGoals: ParsedTimedGoal[] = [], goalItems: RoutineGoalItem[] = [];
  if (person.goal?.trim()) goalItems.push({ id: "person-goal", title: person.goal.trim(), detail: person.role || undefined });

  if (leaf && !trips.length) {
    for (const act of leaf.activities) {
      const place = resolvePlaceFromChoice(act.at, homePlace, workPlace, society, resolvePlace);
      const start = parseTimeSpreadMinutes(act.start) ?? parseTimeSpreadMinutes(act.notBefore);
      const stay = parseDurationMinutes(act.stay as DurationSpread) ?? 60;
      const takes = act.takes === undefined ? 15 : typeof act.takes === "number" ? act.takes : act.takes.about;
      const title = act.id.replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());
      goalItems.push({ id: `pop-${act.id}`, title, placeId: place?.placeId, placeName: place?.placeName, placeTargetId: place?.placeTargetId, timeLabel: start !== undefined ? formatClock(start) : undefined, daysLabel: formatDaysLabel(act.days) });
      if (start !== undefined) {
        timedGoals.push({ id: `pop-${act.id}`, title, kind: needToBlockKind(act.need, act.id), startMinute: start, endMinute: Math.min(1440, start + Math.max(stay, act.at === "home" ? 15 : 30)), travelMinutes: Math.max(5, Math.round(takes)), place, days: act.days, source: "activity" });
      }
    }
  }

  const simGoals = extractSimfileGoals(world, person, cohortHint, goalOffset, resolvePlace);
  if (!trips.length) timedGoals.push(...simGoals.timed);
  goalItems.push(...simGoals.goals);
  specialEvents.push(...simGoals.events);

  const scheduled = extractPersonSchedule(person, resolvePlace);
  timedGoals.push(...scheduled.timed);
  specialEvents.push(...scheduled.events);

  if (society.civics) {
    const rules = society.civics.rulebook.rules;
    for (const change of society.civics.agenda) {
      if (!lawAffectsPerson(change, rules, person)) continue;
      const dayIndex = change.day, minute = minuteOf(change.time);
      const { title, detail } = describeLawChange(change, rules, society);
      const seat = society.civics.government ? resolvePlace(society.civics.government.seat) : undefined;
      specialEvents.push({ id: `law-${change.id}`, kind: "law", title, detail, dayIndex, startMinute: minute, placeId: seat?.placeId, placeName: seat?.placeName, placeTargetId: seat?.placeTargetId, source: "civics" });
    }
    if (!society.civics.agenda.length && rules.length && person.civicRole) {
      const active = rules.find((r) => r.attributes.length === 0 || r.attributes.includes(person.civicRole ?? ""));
      if (active) specialEvents.push({ id: `law-active-${active.id}`, kind: "law", title: `Rule in force: ${active.title}`, detail: ruleSentence(active, society.civics.roles), source: "civics" });
    }
  }

  for (const [index, road] of (society.liveSession?.roadChanges ?? []).entries()) {
    const { dayIndex, minute } = tickToDayMinute(road.tick, startMinute, minutesPerTick);
    const label = session?.roadLabels?.[road.section] ?? road.section;
    specialEvents.push({ id: `road-${index}-${road.section}`, kind: "world", title: `${label} ${road.closed ? "closed" : "reopened"}`, detail: road.closed ? "Road closure may delay commutes" : "Road reopened to traffic", dayIndex, startMinute: minute, source: "world" });
  }

  for (const [genId, gen] of Object.entries(world?.generators ?? {})) {
    if (genId === "commute_clock" || genId.startsWith("weather") || gen.variable.startsWith("weather_") || gen.variable === "local_minute" || gen.variable === "daylight") continue;
    specialEvents.push({ id: `gen-${genId}`, kind: "world", title: `World event: ${genId.replace(/[_-]+/g, " ")}`, detail: `Updates ${gen.variable}`, source: "world" });
  }

  return {
    personKind, originLabel: origin ? `${personKind === "promoted" ? "Promoted from" : "Group"} ${origin}` : undefined,
    baseDateIso, startMinute, minutesPerTick, homePlace, workPlace, trips, timedGoals, goalItems, specialEvents,
    hasRoutine: trips.length > 0 || timedGoals.length > 0, editableTrips: personKind !== "crowd", resolvePlace,
  };
}
