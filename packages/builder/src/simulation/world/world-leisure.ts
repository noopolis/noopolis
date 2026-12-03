import { minuteOf, type Person, type Relation, type Team, type Trip } from "@noopolis/model";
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

// Extended family and same-district neighbors make occasional afternoon or evening visits to each other's homes.
export function neighborVisits(
  households: Residents[],
  relations: readonly Relation[] = [],
  district?: ReadonlyMap<string, string>,
): void {
  if (households.length < 2) return;
  const byPerson = new Map<string, Residents>();
  for (const entry of households) {
    for (const member of entry.members) byPerson.set(member.id, entry);
  }
  const addressOf = new Map(households.map(entry => [entry.home.id, homeOf(entry)]));
  const districtOf = (entry: Residents): string | undefined =>
    entry.home.parentId === null ? undefined : district?.get(entry.home.parentId) || entry.home.parentId;
  const busy = new Set<string>();
  const scheduleVisit = (guestHome: Residents, hostHome: Residents, leadId: string | undefined, slot: number): boolean => {
    if (guestHome.home.id === hostHome.home.id || busy.has(guestHome.home.id) || busy.has(hostHome.home.id)) return false;
    const from = addressOf.get(guestHome.home.id) ?? guestHome.home.id;
    const to = addressOf.get(hostHome.home.id) ?? hostHome.home.id;
    if (from === to) return false;
    const afternoon = { leave: 900 + (slot % 4) * 15, stay: 60 };
    const evening = { leave: 1155 + (slot % 4) * 15, stay: 55 };
    const windows = slot % 2 === 0 ? [afternoon, evening] : [evening, afternoon];
    for (const { leave, stay } of windows) {
      if (!hostHome.members.some(member => atHomeBy(member, to, leave))) continue;
      const adults = guestHome.members.filter(member => member.householdRole !== "child" && atHomeBy(member, from, leave));
      if (!adults.length) continue;
      const lead = leadId ? adults.find(member => member.id === leadId) : undefined;
      const visitors = lead ? [lead, ...adults.filter(member => member.id !== lead.id)].slice(0, 2) : adults.slice(0, 2);
      const party = guestHome.home.id + "-visit";
      for (const person of visitors) {
        person.trips = [...(person.trips || []),
          walk("visit-neighbor", from, to, clock(leave), 10, party),
          walk("home-from-visit", to, from, clock(leave + stay), 10, party)];
      }
      busy.add(guestHome.home.id);
      busy.add(hostHome.home.id);
      return true;
    }
    return false;
  };
  let slot = 0;
  for (const relation of relations) {
    if (relation.type !== "Is extended family of") continue;
    const guestHome = byPerson.get(relation.from), hostHome = byPerson.get(relation.to);
    if (guestHome && hostHome && scheduleVisit(guestHome, hostHome, relation.from, slot)) slot++;
  }
  const byDistrict = new Map<string, Residents[]>();
  for (const entry of households) {
    const area = districtOf(entry) ?? "";
    const list = byDistrict.get(area) ?? [];
    list.push(entry);
    byDistrict.set(area, list);
  }
  for (const group of byDistrict.values()) {
    for (let i = 0; i + 1 < group.length; i += 4) {
      const guestHome = group[i], hostHome = group[i + 1];
      if (guestHome && hostHome && scheduleVisit(guestHome, hostHome, undefined, slot)) slot++;
    }
  }
}
