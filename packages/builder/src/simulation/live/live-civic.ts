// The civic rules in the session: every routine as the rulebook allows it on the day the session plays. The page
// names that day (`liveSession.civicDay`, 0 is a Monday) only while a rule or a weekly meeting depends on the weekday
// or a live edit splits the day, and compiles again when the day turns, so a place closed on Sundays is empty on Sundays only.
// A rule edited while the session plays holds from the next tick: the page keeps the rulebook it replaced, with the
// minute it stopped holding (`liveSession.civicEpochs`), so the session it compiles next plays the same day up to
// the edit and the new rules after it.
import { byWeekday, civicRuleSchema, meetsWeekly, withRuledRoutines, type CivicRule, type RuleEpoch, type Society } from "@noopolis/model";

const rulebooks = civicRuleSchema.array();

/** The day the page compiles the session for: 0 unless it names one. */
export function civicDay(project: Pick<Society, "liveSession">): number {
  const day = project.liveSession?.["civicDay"];
  return typeof day === "number" && Number.isSafeInteger(day) && day >= 0 ? day : 0;
}

/** The rulebooks live edits replaced, oldest first, each with the run minute it stopped holding. */
export function civicEpochs(project: Pick<Society, "liveSession">): RuleEpoch[] {
  const saved = project.liveSession?.["civicEpochs"];
  if (!Array.isArray(saved)) return [];
  return saved.flatMap((epoch: unknown) => {
    if (!epoch || typeof epoch !== "object" || !("until" in epoch) || typeof epoch.until !== "number" || !("rules" in epoch)) return [];
    const rules = rulebooks.safeParse(epoch.rules);
    return rules.success ? [{ until: epoch.until, rules: rules.data }] : [];
  });
}

/** The project with each routine as the rulebook allows it, the session opening at `startMinute`. */
export function withCivicRoutines(project: Society, startMinute: number): Society {
  const rules = project.civics?.rulebook.rules ?? [];
  return withRuledRoutines(project, rules, civicDay(project), startMinute, civicEpochs(project));
}

/** The project to compile after the rulebook changed from `rules` while the session played: `rules` keep holding
 * until the run minute `until`, so the session replays the same day up to there. */
export function afterCivicEdit(project: Society, rules: readonly CivicRule[], until: number): Society {
  const epochs = [...civicEpochs(project).filter((epoch) => epoch.until < until), { until, rules: [...rules] }];
  return { ...project, liveSession: { ...project.liveSession, civicEpochs: epochs } };
}

/** The project to compile on `day`, the day starting at the run minute `dayStart`: the day is named only while a rule
 * or a group's weekly meeting depends on the weekday or an edit falls on it, and edits before the day are forgotten. */
export function onCivicDay(project: Society, day: number, dayStart = 0): Society {
  const epochs = civicEpochs(project), kept = epochs.filter((epoch) => epoch.until > dayStart);
  const named = byWeekday(project.civics?.rulebook.rules ?? []) || meetsWeekly(project) || kept.length > 0;
  if (kept.length === epochs.length && (!named || civicDay(project) === day)) return project;
  const session = { ...project.liveSession };
  delete session["civicEpochs"];
  delete session["civicDay"];
  return { ...project, liveSession: { ...session, ...(named && { civicDay: day }), ...(kept.length && { civicEpochs: kept }) } };
}
