// The Profile tab's one line about an agent's ordinary day, as the live session plays it (Whereabouts.tsx).
import { dailyPlan, hoursOf, isSchool, isStationary, livesAt, minuteOf, ownChoice, postOf, tripsOf, type Person, type Society, type Team } from "@noopolis/model";

export const clock = (minute: number): string => String(Math.floor(minute / 60) % 24).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");

/** What the agent's day looks like, in one line. */
export function daySummary(society: Society, person: Person, work: Team | undefined): string {
  if (isStationary(person)) {
    const post = postOf(society, person);
    return post ? "Stays at its post in " + post.name + " all day: it never walks, and only its arms and head move."
      : "Choose its post: a stationary body stays where it works.";
  }
  if (person.trips?.length) return "Follows its own daily trips, set in Routine.";
  if (person.trips) return "Stays where it is: it has no daily trips.";
  const day = dailyPlan(society, person);
  if (!work) return "Spends the day at home.";
  if (!day.length) return "Choose where it lives to give it a commute.";
  const hours = hoursOf(person, work), lunch = day.find((trip) => trip.id === "lunch");
  const name = (id: string): string => society.teams.find((team) => team.id === id)?.name ?? id;
  return ["Leaves home " + day[0]?.departure, (isSchool(work) ? "school " : "works ") + clock(hours.start) + " to " + clock(hours.end),
    ...(lunch ? ["lunch at " + name(lunch.to)] : []), "home by " + clock(hours.end + 30)].join(", ") + ".";
}

/** The next thing in the day plan of a person who decides alone, as "Next: Market, 09:30": the first trip still ahead
 * that does not lead where they already are. Undefined without own choices, and when nothing is left today. */
export function nextPlan(society: Society, person: Person, now: { place: string; time: string }): string | undefined {
  if (!ownChoice(society)) return undefined;
  const minute = minuteOf(now.time), home = livesAt(society, person)?.id;
  const name = (id: string): string | undefined => society.teams.find((team) => team.id === id)?.name;
  const next = tripsOf(society, person).filter((trip) => minuteOf(trip.departure) >= minute && name(trip.to) !== now.place)
    .sort((a, b) => minuteOf(a.departure) - minuteOf(b.departure))[0];
  return next && `Next: ${next.to === home ? "home" : name(next.to) ?? next.to}, ${next.departure}`;
}
