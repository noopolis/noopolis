// Derives an agent's Day timeline, Month grid, Special events, Live Plan-vs-Actual comparison
// and Simulated History from the project's single-source-of-truth routine data and session records.
import { populationWeekdays, type Person, type Society } from "@noopolis/model";
import {
  buildBlocksFromTimedGoals,
  buildBlocksFromTrips,
  classifyPattern,
  LATE_GRACE_MINUTES,
  matchesDay,
  sessionEventsForDay,
  tripAppliesOnDay,
} from "./routine-calendar-blocks.ts";
import { addDaysIso, diffDaysIso, MONTH_NAMES, parseIsoDate, toIsoDate, weekdayOfIso } from "./routine-calendar-parse.ts";
import { extractRoutineSources, type ExtractedRoutineSources } from "./routine-calendar-sources.ts";
import type {
  RoutineCalendarModel,
  RoutineDaySchedule,
  RoutineLiveComparison,
  RoutineMonthDay,
  RoutineMonthView,
  RoutineSessionSnapshot,
} from "./routine-calendar-types.ts";

export { addDaysIso, diffDaysIso, formatClock, parseIsoDate, toIsoDate, weekdayOfIso } from "./routine-calendar-parse.ts";

export interface BuildRoutineCalendarOptions {
  baseDateIso?: string | undefined;
}

/** Whether `place` is `outer` or a group inside it: a team's room is part of the company's building. */
function within(society: Society, place: string | undefined, outer: string | undefined): boolean {
  const byId = new Map(society.teams.map((team) => [team.id, team.parentId]));
  for (let at = place, hops = 0; at && hops < 64; at = byId.get(at) ?? undefined, hops++) if (at === outer) return true;
  return false;
}

function buildLiveComparison(
  society: Society,
  today: RoutineDaySchedule,
  session: RoutineSessionSnapshot | null,
  sources: ExtractedRoutineSources,
  currentMinute: number,
  currentDayIndex: number,
): RoutineLiveComparison {
  const planned = today.blocks.find((b) => currentMinute >= b.startMinute && currentMinute < b.endMinute) ?? today.blocks.at(-1);
  if (!session?.live) {
    return {
      live: false, currentMinute, currentDayIndex,
      actualLabel: planned ? `Planned: ${planned.title}${planned.placeName ? ` at ${planned.placeName}` : ""}` : "No live session",
      actualPlaceId: planned?.placeId, actualPlaceName: planned?.placeName, actualPlaceTargetId: planned?.placeTargetId,
      plannedBlock: planned, status: "standby", statusLabel: "Planned",
      detail: "Play the simulation to compare live movement against this plan.",
    };
  }
  const agent = session.agent;
  const gaveUp = today.incidents.find((i) => i.incident === "gave-up");
  if (!agent) {
    return {
      live: true, currentMinute, currentDayIndex, actualLabel: "Not on map yet", plannedBlock: planned,
      status: gaveUp ? "gave-up" : "standby", statusLabel: gaveUp ? "Gave up" : "Waiting",
    };
  }
  const dest = sources.resolvePlace(agent.to);
  const here = sources.resolvePlace(agent.place || agent.from);
  if (gaveUp && (!agent.to || Math.abs((gaveUp.startMinute ?? currentMinute) - currentMinute) <= 60)) {
    return {
      live: true, currentMinute, currentDayIndex,
      actualLabel: here ? `At ${here.placeName}` : "Stopped",
      actualPlaceId: here?.placeId, actualPlaceName: here?.placeName, actualPlaceTargetId: here?.placeTargetId,
      plannedBlock: planned, status: "gave-up", statusLabel: "Gave up", detail: gaveUp.title,
    };
  }
  if (agent.to && (agent.progress ?? 1) < 0.99) {
    const waiting = Boolean(agent.awaitingEntry || (agent.stage && /wait|board|stop/i.test(agent.stage)));
    const pct = typeof agent.progress === "number" ? ` (${Math.round(agent.progress * 100)}%)` : "";
    const mode = agent.mode ? agent.mode.charAt(0).toUpperCase() + agent.mode.slice(1) : "Travelling";
    const actualLabel = waiting
      ? `Waiting for transit${dest ? ` to ${dest.placeName}` : ""}`
      : `${mode} to ${dest?.placeName ?? "destination"}${pct}`;
    const overdue = planned && planned.kind !== "commute" && dest?.placeId === planned.placeId && currentMinute > planned.startMinute + LATE_GRACE_MINUTES;
    const lateMins = overdue && planned ? currentMinute - planned.startMinute : undefined;
    return {
      live: true, currentMinute, currentDayIndex, actualLabel,
      actualPlaceId: dest?.placeId, actualPlaceName: dest?.placeName, actualPlaceTargetId: dest?.placeTargetId,
      plannedBlock: planned,
      status: lateMins ? "late" : "in-transit",
      statusLabel: lateMins ? `Late (+${lateMins}m)` : "In transit",
      detail: planned ? `Plan: ${planned.title}${planned.placeName ? ` at ${planned.placeName}` : ""}` : undefined,
    };
  }
  const lateHere = today.incidents.find((i) => i.incident === "late" && (!here || i.placeId === here.placeId));
  const matchesPlan = Boolean(planned && here && (within(society, here.placeId, planned.placeId) || (planned.kind === "sleep" && here.isHome) || (planned.kind === "home" && here.isHome)));
  const status = lateHere && matchesPlan ? "late" : matchesPlan ? "on-plan" : "off-plan";
  const statusLabel = lateHere && matchesPlan
    ? `Late${lateHere.minutesLate ? ` (+${lateHere.minutesLate}m)` : ""}`
    : matchesPlan ? "On plan" : "Off plan";
  return {
    live: true, currentMinute, currentDayIndex,
    actualLabel: here ? `At ${here.placeName}` : "At location",
    actualPlaceId: here?.placeId, actualPlaceName: here?.placeName, actualPlaceTargetId: here?.placeTargetId,
    plannedBlock: planned, status, statusLabel,
    detail: lateHere ? lateHere.title : planned && !matchesPlan ? `Planned: ${planned.title} at ${planned.placeName ?? "another place"}` : undefined,
  };
}

export function buildRoutineCalendar(
  society: Society,
  person: Person,
  session: RoutineSessionSnapshot | null,
  options: BuildRoutineCalendarOptions = {},
): RoutineCalendarModel {
  const sources = extractRoutineSources(society, person, session, options.baseDateIso);
  const currentDayIndex = session?.live ? session.currentDayIndex : 0;
  const currentMinute = session?.live ? session.currentMinute : sources.startMinute;

  const dayFor = (dayIndex: number): RoutineDaySchedule => {
    const dateIso = addDaysIso(sources.baseDateIso, dayIndex);
    const weekday = weekdayOfIso(dateIso);
    const matchedTrips = sources.trips.filter((t) => tripAppliesOnDay(t, dayIndex, dateIso, weekday));
    const matchedGoals = sources.timedGoals.filter((g) => matchesDay(g, dayIndex, dateIso, weekday));
    const blocks = sources.trips.length
      ? buildBlocksFromTrips(matchedTrips, sources.homePlace, matchedGoals.filter((g) => g.source === "schedule" || g.dateIso !== undefined || g.dayIndex !== undefined))
      : buildBlocksFromTimedGoals(matchedGoals, sources.homePlace);

    const plannedEvents = sources.specialEvents.filter((e) => matchesDay(e, dayIndex, dateIso, weekday));
    const { events: recordedEvents, arrivals } = sessionEventsForDay(sources, session, dayIndex, matchedTrips);
    const seenIds = new Set(recordedEvents.map((e) => e.id));
    const combined = [...plannedEvents.filter((e) => !seenIds.has(e.id)), ...recordedEvents].sort((a, b) => (a.startMinute ?? 0) - (b.startMinute ?? 0));
    const incidents = combined.filter((e) => e.kind === "incident");
    const nonIncidents = combined.filter((e) => e.kind !== "incident");
    const { pattern, patternLabel, workWindow } = classifyPattern(weekday, blocks, combined);

    const simulated = Boolean(session?.live && dayIndex >= 0 && dayIndex <= currentDayIndex);
    let historySummary: string | undefined;
    if (simulated && dayIndex < currentDayIndex) {
      const parts: string[] = [];
      if (incidents.length) parts.push(incidents.map((i) => i.title).slice(0, 2).join("; "));
      if (arrivals > 0) parts.push(`${arrivals} ${arrivals === 1 ? "arrival" : "arrivals"}`);
      historySummary = parts.length ? parts.join(" · ") : "Simulated on schedule";
    } else if (simulated && dayIndex === currentDayIndex && (incidents.length > 0 || arrivals > 0)) {
      const parts: string[] = [];
      if (incidents.length) parts.push(`${incidents.length} ${incidents.length === 1 ? "incident" : "incidents"}`);
      if (arrivals > 0) parts.push(`${arrivals} ${arrivals === 1 ? "arrival" : "arrivals"}`);
      historySummary = parts.join(" · ");
    }

    return {
      dateIso, dayIndex, weekday, pattern, patternLabel, workWindow, blocks,
      events: nonIncidents, incidents, simulated, historySummary, isToday: dayIndex === currentDayIndex,
    };
  };

  const monthFor = (year: number, month: number): RoutineMonthView => {
    const firstIso = toIsoDate(year, month, 1);
    const firstWeekdayIdx = populationWeekdays.indexOf(weekdayOfIso(firstIso));
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const totalCells = Math.ceil((firstWeekdayIdx + daysInMonth) / 7) * 7;
    const days: RoutineMonthDay[] = [];
    for (let i = 0; i < totalCells; i++) {
      const cellIso = toIsoDate(year, month, 1 - firstWeekdayIdx + i);
      const parsed = parseIsoDate(cellIso);
      const dayIndex = diffDaysIso(sources.baseDateIso, cellIso);
      const sched = dayFor(dayIndex);
      const { routineCode } = classifyPattern(sched.weekday, sched.blocks, [...sched.events, ...sched.incidents]);
      days.push({
        dateIso: cellIso, dayOfMonth: parsed.day, inMonth: parsed.year === year && parsed.month === month,
        weekday: sched.weekday, dayIndex, pattern: sched.pattern, patternLabel: sched.patternLabel,
        routineCode, workWindow: sched.workWindow, events: sched.events, incidents: sched.incidents,
        simulated: sched.simulated, historySummary: sched.historySummary, isToday: sched.isToday,
      });
    }
    return { year, month, label: `${MONTH_NAMES[month - 1] ?? "Month"} ${year}`, days };
  };

  const today = dayFor(currentDayIndex);
  const comparison = buildLiveComparison(society, today, session, sources, currentMinute, currentDayIndex);
  const allRecorded = session ? Array.from({ length: currentDayIndex + 1 }, (_, d) => sessionEventsForDay(sources, session, d, sources.trips).events).flat() : [];
  const specialEvents = [...sources.specialEvents, ...allRecorded];
  const mode: "calendar" | "goals-only" = !sources.hasRoutine && (sources.personKind === "crowd" || sources.goalItems.length > 0) ? "goals-only" : "calendar";

  return {
    mode, personKind: sources.personKind, originLabel: sources.originLabel,
    baseDateIso: sources.baseDateIso, currentDayIndex, currentMinute, live: Boolean(session?.live),
    comparison, today, specialEvents, goals: sources.goalItems, editableTrips: sources.editableTrips,
    dayFor, monthFor,
  };
}
