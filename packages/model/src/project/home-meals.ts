// A household's meals at home: breakfast together before the first of them leaves, dinner together once the last is
// back, both at the kitchen table. The times follow the members' days, so every body (rules, random or AI) that is
// home then sits down with the rest; the view seats them and the Feed says so.
import { isHousehold } from "../skins/renderers.ts";
import type { Society, Team, Trip } from "./schema.ts";
import { eateries, livesAt, tripsOf } from "./whereabouts.ts";

export type MealKind = "breakfast" | "dinner";
export interface Meal { kind: MealKind; start: number; end: number }
export interface HouseholdMeals { breakfast: Meal; dinner: Meal }

const BREAKFAST_MINUTES = 35, DINNER_MINUTES = 45;
const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value));
const minuteOf = (time: string): number => {
  const [h = NaN, m = NaN] = time.split(":").map(Number);
  return h * 60 + m;
};

/** Every household's breakfast and dinner, by the days of the people who live there, in one pass. Breakfast ends ten
 * minutes before the first of them sets off (07:00 to 08:30); dinner starts twenty minutes after the last is home from
 * the day (18:00 to 18:45), so an evening out comes after it. A household's own hours (`team.homeDay`) come first. */
export function householdMeals(s: Society): Map<string, HouseholdMeals> {
  const food = eateries(s), legs = new Map<string, Trip[]>();
  for (const person of s.people) {
    const home = livesAt(s, person);
    if (!home) continue;
    const kept = legs.get(home.id) ?? [];
    kept.push(...tripsOf(s, person, food));
    legs.set(home.id, kept);
  }
  return new Map(s.teams.filter((team) => isHousehold(team)).map((home) => [home.id, mealsOf(home, legs.get(home.id) ?? [])]));
}

// A leg names its ends by id or, in older designs, by name.
function mealsOf(team: Team, legs: readonly Trip[]): HouseholdMeals {
  const home = (end: string): boolean => end === team.id || end === team.name;
  const leaving = legs.filter((leg) => home(leg.from)).map((leg) => minuteOf(leg.departure)).filter((m) => m >= 300 && m < 720);
  const back = legs.filter((leg) => home(leg.to)).map((leg) => minuteOf(leg.departure) + leg.minutes).filter((m) => m >= 720 && m < 1140);
  // A household that keeps its own hours (team.homeDay) sits down when it says.
  const own = team.homeDay, breakfastEnd = own?.breakfast ? minuteOf(own.breakfast) + BREAKFAST_MINUTES
    : clamp(leaving.length ? Math.min(...leaving) - 10 : 465, 420, 510);
  const dinnerStart = own?.dinner ? minuteOf(own.dinner) : clamp(back.length ? Math.max(...back) + 20 : 1080, 1080, 1125);
  return {
    breakfast: { kind: "breakfast", start: breakfastEnd - BREAKFAST_MINUTES, end: breakfastEnd },
    dinner: { kind: "dinner", start: dinnerStart, end: dinnerStart + DINNER_MINUTES },
  };
}

/** The meal a household is at, at `minute` of the day, or none. */
export function mealAt(meals: HouseholdMeals, minute: number): Meal | undefined {
  const m = ((minute % 1440) + 1440) % 1440;
  return [meals.breakfast, meals.dinner].find((meal) => m >= meal.start && m < meal.end);
}
