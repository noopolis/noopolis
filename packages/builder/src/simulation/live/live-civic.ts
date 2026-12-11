// The civic rules in the session: every routine as the rulebook allows it on the day the session plays. The page
// names that day (`liveSession.civicDay`, 0 is a Monday) only while a rule depends on the weekday, and compiles again
// when the day turns, so a place closed on Sundays is empty on Sundays only.
import { byWeekday, withRuledRoutines, type Society } from "@noopolis/model";

/** The day the page compiles the session for: 0 unless it names one. */
export function civicDay(project: Pick<Society, "liveSession">): number {
  const day = project.liveSession?.["civicDay"];
  return typeof day === "number" && Number.isSafeInteger(day) && day >= 0 ? day : 0;
}

/** The project with each routine as the rulebook allows it, the session opening at `startMinute`. */
export function withCivicRoutines(project: Society, startMinute: number): Society {
  const rules = project.civics?.rulebook.rules ?? [];
  return withRuledRoutines(project, rules, civicDay(project), startMinute);
}

/** The project to compile on `day`: the day is named only while a rule depends on the weekday. */
export function onCivicDay(project: Society, day: number): Society {
  if (!byWeekday(project.civics?.rulebook.rules ?? []) || civicDay(project) === day) return project;
  return { ...project, liveSession: { ...project.liveSession, civicDay: day } };
}
