// Turns one day's matched trips, timed goals and session records into timeline blocks, incidents and pattern tags.
import { formatClock, type ResolvedPlaceInfo } from "./routine-calendar-parse.ts";
import type { ExtractedRoutineSources, ParsedTimedGoal, ParsedTripSource } from "./routine-calendar-sources.ts";
import type {
  RoutineBlock,
  RoutineBlockKind,
  RoutinePattern,
  RoutineSessionSnapshot,
  RoutineSpecialEvent,
  RoutineWeekday,
} from "./routine-calendar-types.ts";

export const LATE_GRACE_MINUTES = 5;
const WEEKEND_DAYS = new Set<RoutineWeekday>(["sat", "sun"]);

export function matchesDay(
  item: { dateIso?: string | undefined; dayIndex?: number | undefined; days?: readonly RoutineWeekday[] | undefined; weekdays?: readonly RoutineWeekday[] | undefined },
  dayIndex: number,
  dateIso: string,
  weekday: RoutineWeekday,
): boolean {
  if (item.dateIso !== undefined) return item.dateIso === dateIso;
  if (item.dayIndex !== undefined) return item.dayIndex === dayIndex;
  const days = item.days ?? item.weekdays;
  return !days || days.length === 0 || days.includes(weekday);
}

export function tripAppliesOnDay(src: ParsedTripSource, dayIndex: number, dateIso: string, weekday: RoutineWeekday): boolean {
  if (src.dateIso !== undefined || src.dayIndex !== undefined || src.days !== undefined) return matchesDay(src, dayIndex, dateIso, weekday);
  if (!WEEKEND_DAYS.has(weekday)) return true;
  const id = src.trip.id.toLowerCase();
  if (id.includes("evening") || id.includes("afternoon") || id.includes("visit")) return true;
  if ((src.toPlace.isWork || src.toPlace.isSchool) && !src.toPlace.isWeekendVenue) return false;
  if ((src.fromPlace.isWork || src.fromPlace.isSchool) && !src.fromPlace.isWeekendVenue) return false;
  return true;
}

function stayKindForTrip(trip: ParsedTripSource, startMinute: number): { kind: RoutineBlockKind; title: string } {
  const id = trip.trip.id.toLowerCase();
  const returning = id.startsWith("back") || id.startsWith("return");
  if (!returning && trip.specialKind === "meeting") return { kind: "event", title: "Meeting" };
  if (!returning && trip.specialKind === "delivery") return { kind: "event", title: "Delivery" };
  if (!returning && trip.specialKind === "appointment") return { kind: "event", title: "Appointment" };
  if (!returning && (id.includes("lunch") || id.includes("meal") || id.includes("dinner") || id.includes("breakfast"))) {
    return { kind: "meal", title: startMinute >= 660 && startMinute <= 900 ? "Lunch" : "Meal" };
  }
  if (trip.toPlace.isHome) return { kind: "home", title: "At home" };
  if (trip.toPlace.isFood && !id.startsWith("out") && !returning) return { kind: "meal", title: startMinute >= 660 && startMinute <= 900 ? "Lunch" : "Meal" };
  if (trip.toPlace.isSchool) return { kind: "work", title: "School" };
  if (trip.toPlace.isWork && (returning || (!id.includes("evening") && !id.includes("afternoon") && !id.includes("visit")))) return { kind: "work", title: "Work" };
  if (id.includes("evening")) return { kind: "visit", title: "Evening outing" };
  if (id.includes("afternoon")) return { kind: "visit", title: "Afternoon outing" };
  return { kind: "visit", title: "Visit" };
}

function appendHomeSleepBlocks(blocks: RoutineBlock[], startMinute: number, endMinute: number, home: ResolvedPlaceInfo | undefined, prefix: string): void {
  if (endMinute <= startMinute) return;
  const place = home ? { placeId: home.placeId, placeName: home.placeName, placeTargetId: home.placeTargetId } : {};
  const wake = 450, sleep = 1320;
  if (startMinute === 0 && endMinute > wake + 30) {
    blocks.push({ id: `${prefix}-sleep-am`, kind: "sleep", title: "Sleep", startMinute: 0, endMinute: wake, ...place, source: "inferred" });
    if (endMinute > sleep) {
      blocks.push({ id: `${prefix}-home-day`, kind: "home", title: "At home", startMinute: wake, endMinute: sleep, ...place, source: "inferred" });
      blocks.push({ id: `${prefix}-sleep-pm`, kind: "sleep", title: "Sleep", startMinute: sleep, endMinute, ...place, source: "inferred" });
    } else {
      blocks.push({ id: `${prefix}-home-am`, kind: "home", title: "At home", startMinute: wake, endMinute, ...place, source: "inferred" });
    }
    return;
  }
  if (startMinute === 0) {
    blocks.push({ id: `${prefix}-sleep-am`, kind: "sleep", title: "Sleep", startMinute: 0, endMinute, ...place, source: "inferred" });
    return;
  }
  if (endMinute === 1440 && startMinute < sleep - 30) {
    blocks.push({ id: `${prefix}-home-pm`, kind: "home", title: "At home", startMinute, endMinute: sleep, ...place, source: "inferred" });
    blocks.push({ id: `${prefix}-sleep-pm`, kind: "sleep", title: "Sleep", startMinute: sleep, endMinute: 1440, ...place, source: "inferred" });
    return;
  }
  const night = startMinute >= sleep || endMinute <= wake;
  blocks.push({ id: `${prefix}-${night ? "sleep" : "home"}`, kind: night ? "sleep" : "home", title: night ? "Sleep" : "At home", startMinute, endMinute, ...place, source: "inferred" });
}

export function buildBlocksFromTrips(trips: readonly ParsedTripSource[], home: ResolvedPlaceInfo | undefined, extraGoals: readonly ParsedTimedGoal[]): RoutineBlock[] {
  const blocks: RoutineBlock[] = [];
  const ordered = [...trips].sort((a, b) => a.departureMinute - b.departureMinute);
  if (!ordered.length) {
    appendHomeSleepBlocks(blocks, 0, 1440, home, "off");
  } else {
    const firstDep = ordered[0]?.departureMinute ?? 0;
    if (firstDep > 0) appendHomeSleepBlocks(blocks, 0, firstDep, ordered[0]?.fromPlace ?? home, "pre");
    for (let i = 0; i < ordered.length; i++) {
      const cur = ordered[i];
      if (!cur) continue;
      const next = ordered[i + 1];
      blocks.push({
        id: `trip-${cur.trip.id}-${i}`, kind: "commute", title: `${cur.trip.mode} to ${cur.toPlace.placeName}`,
        subtitle: `${cur.fromPlace.placeName} -> ${cur.toPlace.placeName}`,
        startMinute: cur.departureMinute, endMinute: cur.arrivalMinute,
        placeId: cur.toPlace.placeId, placeName: cur.toPlace.placeName, placeTargetId: cur.toPlace.placeTargetId,
        mode: cur.trip.mode, channels: cur.trip.channels, tripId: cur.trip.id, source: "trip",
      });
      const stayEnd = next ? Math.max(cur.arrivalMinute, next.departureMinute) : 1440;
      if (stayEnd > cur.arrivalMinute) {
        if (cur.toPlace.isHome) appendHomeSleepBlocks(blocks, cur.arrivalMinute, stayEnd, cur.toPlace, `stay-${i}`);
        else {
          const { kind, title } = stayKindForTrip(cur, cur.arrivalMinute);
          blocks.push({ id: `stay-${cur.trip.id}-${i}`, kind, title, startMinute: cur.arrivalMinute, endMinute: stayEnd, placeId: cur.toPlace.placeId, placeName: cur.toPlace.placeName, placeTargetId: cur.toPlace.placeTargetId, source: "inferred" });
        }
      }
    }
  }
  for (const goal of extraGoals) {
    blocks.push({ id: goal.id, kind: goal.specialKind ? "event" : goal.kind, title: goal.title, startMinute: goal.startMinute, endMinute: goal.endMinute, placeId: goal.place?.placeId, placeName: goal.place?.placeName, placeTargetId: goal.place?.placeTargetId, source: goal.source });
  }
  return blocks.sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute);
}

export function buildBlocksFromTimedGoals(goals: readonly ParsedTimedGoal[], home: ResolvedPlaceInfo | undefined): RoutineBlock[] {
  const ordered = [...goals].sort((a, b) => a.startMinute - b.startMinute);
  const blocks: RoutineBlock[] = [];
  if (!ordered.length) { appendHomeSleepBlocks(blocks, 0, 1440, home, "off"); return blocks; }
  let cursor = 0;
  let currentPlace = home;
  for (let i = 0; i < ordered.length; i++) {
    const g = ordered[i];
    if (!g) continue;
    const travel = currentPlace && g.place && currentPlace.placeId !== g.place.placeId ? Math.min(g.travelMinutes, Math.max(0, g.startMinute - cursor)) : 0;
    const leaveAt = Math.max(cursor, g.startMinute - travel);
    if (leaveAt > cursor) appendHomeSleepBlocks(blocks, cursor, leaveAt, currentPlace ?? home, `gap-${i}`);
    if (travel > 0 && g.place) {
      blocks.push({ id: `commute-${g.id}`, kind: "commute", title: `Travel to ${g.place.placeName}`, subtitle: currentPlace ? `${currentPlace.placeName} -> ${g.place.placeName}` : undefined, startMinute: leaveAt, endMinute: g.startMinute, placeId: g.place.placeId, placeName: g.place.placeName, placeTargetId: g.place.placeTargetId, mode: "Walk", source: g.source });
    }
    const end = Math.max(g.startMinute + 15, g.endMinute);
    if (g.kind === "home") {
      const targetEnd = i === ordered.length - 1 ? 1440 : Math.min(1440, end);
      appendHomeSleepBlocks(blocks, g.startMinute, targetEnd, g.place ?? home, `goal-home-${i}`);
      cursor = targetEnd;
    } else {
      blocks.push({ id: g.id, kind: g.specialKind ? "event" : g.kind, title: g.title, startMinute: g.startMinute, endMinute: Math.min(1440, end), placeId: g.place?.placeId, placeName: g.place?.placeName, placeTargetId: g.place?.placeTargetId, source: g.source });
      cursor = Math.min(1440, end);
    }
    currentPlace = g.place ?? currentPlace;
  }
  if (cursor < 1440) appendHomeSleepBlocks(blocks, cursor, 1440, currentPlace ?? home, "post");
  return blocks;
}

export function sessionEventsForDay(
  sources: ExtractedRoutineSources,
  session: RoutineSessionSnapshot | null,
  dayIndex: number,
  plannedTrips: readonly ParsedTripSource[],
): { events: RoutineSpecialEvent[]; arrivals: number } {
  if (!session) return { events: [], arrivals: 0 };
  const events: RoutineSpecialEvent[] = [];
  let arrivals = 0;
  for (const [idx, ev] of session.events.entries()) {
    if (ev.dayIndex !== dayIndex) continue;
    const rawPlace = (typeof ev.payload["place"] === "string" ? ev.payload["place"] : ev.target) ?? undefined;
    const place = sources.resolvePlace(rawPlace);
    if (ev.kind === "goal.late") {
      const minutesLate = typeof ev.payload["minutesLate"] === "number" ? Math.max(1, Math.round(ev.payload["minutesLate"])) : undefined;
      events.push({ id: `inc-late-${ev.tick}-${idx}`, kind: "incident", incident: "late", minutesLate, title: `Late arrival${place ? ` at ${place.placeName}` : ""}${minutesLate ? ` (+${minutesLate}m)` : ""}`, detail: `Recorded at ${formatClock(ev.minute)}`, dayIndex, startMinute: ev.minute, placeId: place?.placeId, placeName: place?.placeName, placeTargetId: place?.placeTargetId, source: "session" });
    } else if (ev.kind === "goal.missed") {
      events.push({ id: `inc-missed-${ev.tick}-${idx}`, kind: "incident", incident: "gave-up", title: `Gave up${place ? ` on ${place.placeName}` : ""}`, detail: `Goal missed at ${formatClock(ev.minute)}`, dayIndex, startMinute: ev.minute, placeId: place?.placeId, placeName: place?.placeName, placeTargetId: place?.placeTargetId, source: "session" });
    } else if (ev.kind === "presence.rerouted") {
      events.push({ id: `inc-reroute-${ev.tick}-${idx}`, kind: "incident", incident: "rerouted", title: `Rerouted${place ? ` near ${place.placeName}` : ""}`, detail: `Detour recorded at ${formatClock(ev.minute)}`, dayIndex, startMinute: ev.minute, placeId: place?.placeId, placeName: place?.placeName, placeTargetId: place?.placeTargetId, source: "session" });
    } else if (ev.kind === "presence.arrived") {
      arrivals += 1;
      const matching = plannedTrips.find((t) => place && t.toPlace.placeId === place.placeId && Math.abs(ev.minute - t.arrivalMinute) <= 120);
      if (matching && ev.minute - matching.arrivalMinute >= LATE_GRACE_MINUTES) {
        const late = ev.minute - matching.arrivalMinute;
        events.push({ id: `inc-arr-late-${ev.tick}-${idx}`, kind: "incident", incident: "late", minutesLate: late, title: `Late arrival at ${place?.placeName ?? "destination"} (+${late}m)`, detail: `Planned ${formatClock(matching.arrivalMinute)}, arrived ${formatClock(ev.minute)}`, dayIndex, startMinute: ev.minute, placeId: place?.placeId, placeName: place?.placeName, placeTargetId: place?.placeTargetId, source: "session" });
      }
    } else if (ev.kind === "navigation.closed") {
      const road = (ev.target && session.roadLabels?.[ev.target]) || ev.target || "Street";
      events.push({ id: `sess-road-${ev.tick}-${idx}`, kind: "world", title: `${road} closed`, detail: `Closed at ${formatClock(ev.minute)}`, dayIndex, startMinute: ev.minute, source: "session" });
    } else if (ev.kind === "world.dm" || ev.kind === "world.message") {
      const content = typeof ev.payload["content"] === "string" ? ev.payload["content"] : typeof ev.payload["value"] === "string" ? ev.payload["value"] : "World notice";
      events.push({ id: `sess-msg-${ev.tick}-${idx}`, kind: "world", title: content, detail: `Received at ${formatClock(ev.minute)}`, dayIndex, startMinute: ev.minute, source: "session" });
    }
  }
  for (const law of session.laws) {
    if (law.dayIndex !== dayIndex) continue;
    const title = law.event.rule?.title ?? law.event.change.id;
    events.push({
      id: `law-${law.event.change.id}`,
      kind: "law",
      title: `Law ${law.event.change.kind}: ${title}`,
      detail: `Recorded at ${formatClock(law.minute)}`,
      dayIndex,
      startMinute: law.minute,
      source: "session",
    });
  }
  return { events, arrivals };
}

export function classifyPattern(weekday: RoutineWeekday, blocks: readonly RoutineBlock[], events: readonly RoutineSpecialEvent[]): {
  pattern: RoutinePattern; patternLabel: string; routineCode: string; workWindow?: string | undefined;
} {
  const workBlocks = blocks.filter((b) => b.kind === "work");
  const workWindow = workBlocks.length ? `${formatClock(workBlocks[0]!.startMinute)}-${formatClock(workBlocks.at(-1)!.endMinute)}` : undefined;
  const hasActivity = blocks.some((b) => b.kind === "visit" || b.kind === "event") || events.some((e) => e.kind !== "incident");
  const isWeekend = WEEKEND_DAYS.has(weekday);
  if (workBlocks.length) {
    return isWeekend
      ? { pattern: "custom", patternLabel: "Weekend shift", routineCode: "S", workWindow }
      : { pattern: "weekday", patternLabel: "Weekday", routineCode: "W", workWindow };
  }
  if (isWeekend) return { pattern: "weekend", patternLabel: hasActivity ? "Weekend" : "Weekend off", routineCode: "O" };
  return { pattern: "day-off", patternLabel: "Day off", routineCode: "Off" };
}
