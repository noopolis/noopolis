// Riders without a planner know their own station. Give each rail trip a direct
// station leg, so they can take the train and then walk to their actual activity.
import { railTransferTime } from "./lower.ts";
import { populationWeekdays, type PopulationActivity } from "./schema.ts";

export interface RailConnection {
  place: string;
  headwayMinutes: number;
}

type Goal = Record<string, unknown>;

export function railGoals(activities: readonly PopulationActivity[], goals: readonly Goal[],
  home: RailConnection | undefined, work: RailConnection | undefined, startMinute: number, carryGiveUp = true): Goal[] {
  const previous = populationWeekdays.map(() => home);
  return activities.flatMap((activity, index) => {
    const goal = goals[index]!;
    const next = activity.at === "home" ? home : activity.at === "work" ? work : undefined;
    // A weekday-only work trip and a Sunday visit each start from their own day's last place.
    const from = new Map<RailConnection | undefined, number[]>();
    for (const [day, name] of populationWeekdays.entries()) {
      if (activity.days && !activity.days.includes(name)) continue;
      const origin = previous[day];
      const days = from.get(origin) ?? [];
      days.push(day);
      from.set(origin, days);
      previous[day] = next;
    }
    return [...from].flatMap(([origin, on]) => {
      const days = on.length < 7 ? { days: { every: 7, on } } : {};
      if (origin === next) return [{ ...goal, ...days }];
      const stations = [...new Set([origin, next].filter(s => s !== undefined).map(s => s.place))];
      const { not_before, ...destination } = goal;
      const takes = typeof activity.takes === "number" ? activity.takes : activity.takes?.about;
      const opening = not_before === undefined
        ? { by: railTransferTime(activity.start, startMinute, takes, (origin ?? next)!.headwayMinutes) } : { not_before };
      const giveUp = carryGiveUp && goal.give_up !== undefined ? { give_up: goal.give_up } : {};
      return [...stations.map((at, i) => ({ at, ...days, ...(i === 0 ? opening : {}), ...giveUp })), { ...destination, ...days }];
    });
  });
}
