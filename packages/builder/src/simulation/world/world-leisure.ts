import { minuteOf, type Person, type Team, type Trip } from "@noopolis/model";
import { clock } from "./world-types.ts";

// Leisure plugs: meals at a restaurant and afternoons at the mall. Each outing is a
// shared party that leaves and returns together, and every outing ends where it began.
const walk = (id: string, from: string, to: string, departure: string, minutes: number, party: string): Trip =>
  ({ id, from, to, departure, minutes, mode: "Walk", channels: [], party });

// The first restaurant of each district and the first mall of the city.
export interface LeisureVenues { restaurants: Map<string, string>; mall: string | undefined }
// A household and everyone who lives in it, in design order.
export interface Residents { home: Team; members: Person[] }

export function leisureVenues(sites: Iterable<{ id: string; use: string; district: string }>): LeisureVenues {
  const restaurants = new Map<string, string>(), malls: string[] = [];
  for (const site of sites) {
    if (site.use === "restaurant" && !restaurants.has(site.district)) restaurants.set(site.district, site.id);
    if (site.use === "mall") malls.push(site.id);
  }
  return { restaurants, mall: malls[0] };
}

const nearest = (venues: LeisureVenues, district: string | undefined): string | undefined =>
  (district === undefined ? undefined : venues.restaurants.get(district)) || venues.restaurants.values().next().value;
// Trips may name a home by its address. Home is where the household's day starts.
function homeOf({ home, members }: Residents): string {
  const starts = members.map(person => person.trips?.[0]?.from).filter((start): start is string => !!start);
  return starts.sort((a, b) => starts.filter(x => x === b).length - starts.filter(x => x === a).length)[0] || home.id;
}
const atHomeBy = (person: Person, home: string, minute: number) => {
  const last = person.trips?.at(-1);
  return !last || last.to === home && minuteOf(last.departure) + last.minutes + 15 <= minute;
};

// Colleagues with a plain day at work walk to the nearest restaurant for lunch together.
export function lunchWithColleagues(people: Person[], venues: LeisureVenues, district: Map<string, string>): void {
  if (!venues.restaurants.size) return;
  const byWork = new Map<string, { person: Person; trips: Trip[] }[]>();
  for (const person of people) {
    const trips = person.trips ?? [], [out, back] = trips;
    if (!out || !back || person.householdRole === "child" || trips.length !== 2 || out.id !== "out" || back.from !== out.to) continue;
    if (minuteOf(out.departure) > 660 || minuteOf(back.departure) < 840) continue;
    const staff = byWork.get(out.to) ?? [];
    staff.push({ person, trips });
    byWork.set(out.to, staff);
  }
  [...byWork].sort(([a], [b]) => a.localeCompare(b)).forEach(([work, staff], i) => {
    const party = staff.slice(0, 4);
    if (party.length < 2) return;
    const restaurant = nearest(venues, district.get(work)) ?? "", leave = 735 + (i % 3) * 10;
    for (const { trips } of party)
      trips.splice(1, 0, walk("lunch", work, restaurant, clock(leave), 10, work + "-lunch"),
        walk("back-from-lunch", restaurant, work, clock(leave + 45), 10, work + "-lunch"));
  });
}

// Every third household eats out together in its own neighborhood, in two seatings.
export function familyDinners(households: Residents[], venues: LeisureVenues, district: Map<string, string>): void {
  if (!venues.restaurants.size) return;
  households.forEach((household, i) => {
    if (i % 3) return;
    const { home, members } = household, address = homeOf(household);
    const area = home.parentId === null ? undefined : district.get(home.parentId) || home.parentId;
    const seating = i % 2 ? 1205 : 1140, restaurant = nearest(venues, area) ?? "";
    const family = members.filter(person => atHomeBy(person, address, seating));
    if (family.length < 2 || family.length !== members.length) return;
    for (const person of family) person.trips = [...(person.trips || []),
      walk("dinner", address, restaurant, clock(seating), 10, home.id + "-dinner"),
      walk("home-from-dinner", restaurant, address, clock(seating + 70), 10, home.id + "-dinner")];
  });
}

// Retired residents home by early afternoon stroll the mall together, household by household.
export function mallAfternoons(households: Residents[], venues: LeisureVenues): void {
  const mall = venues.mall;
  if (!mall) return;
  households.forEach((household, i) => {
    // Small waves across the afternoon keep the mall doors from filling both ways at once.
    const { home, members } = household, address = homeOf(household), leave = 810 + (i % 8) * 20;
    const strollers = members.filter(person => person.householdRole !== "child" && person.role === "Community volunteer" &&
      atHomeBy(person, address, leave));
    for (const person of strollers) person.trips = [...(person.trips || []),
      walk("to-mall", address, mall, clock(leave), 20, home.id + "-mall"),
      walk("home-from-mall", mall, address, clock(leave + 90), 20, home.id + "-mall")];
  });
}
