import { minuteOf, type Person, type Relation, type Team, type Trip } from "@noopolis/model";
import { clock } from "./world-types.ts";

// Leisure plugs: meals at a restaurant and afternoons at the mall. Each outing is a
// shared party that leaves and returns together, and every outing ends where it began.
const walk = (id: string, from: string, to: string, departure: string, minutes: number, party: string): Trip =>
  ({ id, from, to, departure, minutes, mode: "Walk", channels: [], party });

// The first restaurant and everyday venues of each district, plus the first mall of the city.
export interface LeisureVenues {
  restaurants: Map<string, string>;
  mall: string | undefined;
  cafes: Map<string, string>;
  cinemas: Map<string, string>;
  gyms: Map<string, string>;
  clinics: Map<string, string>;
  groceries: Map<string, string>;
}
// A household and everyone who lives in it, in design order.
export interface Residents { home: Team; members: Person[] }

export function leisureVenues(sites: Iterable<{ id: string; use: string; district: string }>): LeisureVenues {
  const restaurants = new Map<string, string>(), malls: string[] = [];
  const cafes = new Map<string, string>(), cinemas = new Map<string, string>();
  const gyms = new Map<string, string>(), clinics = new Map<string, string>(), groceries = new Map<string, string>();
  for (const site of sites) {
    if (site.use === "restaurant" && !restaurants.has(site.district)) restaurants.set(site.district, site.id);
    if (site.use === "mall") malls.push(site.id);
    if (site.use === "cafe" && !cafes.has(site.district)) cafes.set(site.district, site.id);
    if (site.use === "cinema" && !cinemas.has(site.district)) cinemas.set(site.district, site.id);
    if (site.use === "gym" && !gyms.has(site.district)) gyms.set(site.district, site.id);
    if (site.use === "clinic" && !clinics.has(site.district)) clinics.set(site.district, site.id);
    if (site.use === "grocery" && !groceries.has(site.district)) groceries.set(site.district, site.id);
  }
  return { restaurants, mall: malls[0], cafes, cinemas, gyms, clinics, groceries };
}

const nearestIn = (byDistrict: Map<string, string>, district: string | undefined): string | undefined =>
  (district === undefined ? undefined : byDistrict.get(district)) || byDistrict.values().next().value;
const nearest = (venues: LeisureVenues, district: string | undefined): string | undefined =>
  nearestIn(venues.restaurants, district);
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

const householdDistrict = (home: Team, district: Map<string, string>): string | undefined =>
  home.parentId === null ? undefined : district.get(home.parentId) || home.parentId;

// Morning workouts for early risers (before 07:30 departures) and evening workouts after work.
export function gymWorkouts(households: Residents[], venues: LeisureVenues, district: Map<string, string>): void {
  if (!venues.gyms.size) return;
  households.forEach((household, i) => {
    const { home, members } = household, address = homeOf(household);
    const gym = nearestIn(venues.gyms, householdDistrict(home, district));
    if (!gym) return;
    const adults = members.filter(person => person.householdRole !== "child");
    if (!adults.length) return;
    const early = adults.find(person => {
      const first = person.trips?.[0];
      return !first || (first.from === address && minuteOf(first.departure) >= 450);
    });
    if (i % 2 === 0 && early) {
      early.trips = [
        walk("morning-gym", address, gym, "06:15", 10, home.id + "-gym"),
        walk("home-from-gym", gym, address, "07:05", 10, home.id + "-gym"),
        ...(early.trips ?? []),
      ];
      return;
    }
    const leave = 1115 + (i % 3) * 10;
    const athlete = adults.find(person => atHomeBy(person, address, leave));
    if (athlete) {
      athlete.trips = [...(athlete.trips ?? []),
        walk("evening-gym", address, gym, clock(leave), 10, home.id + "-gym"),
        walk("home-from-gym", gym, address, clock(leave + 50), 10, home.id + "-gym")];
    }
  });
}

// Midday clinic checkups for workers with a plain two-trip day, or morning checkups from home.
export function clinicCheckups(households: Residents[], venues: LeisureVenues, district: Map<string, string>): void {
  if (!venues.clinics.size) return;
  households.forEach((household, i) => {
    if (i % 2) return;
    const { home, members } = household, address = homeOf(household);
    const clinic = nearestIn(venues.clinics, householdDistrict(home, district));
    if (!clinic) return;
    const adult = members.find(person => person.householdRole !== "child");
    if (!adult) return;
    const trips = adult.trips ?? [], [out, back] = trips;
    const leave = 615 + (i % 3) * 15;
    if (out && back && trips.length === 2 && out.id === "out" && back.from === out.to &&
        out.to !== clinic && minuteOf(out.departure) + out.minutes + 15 <= leave && minuteOf(back.departure) >= leave + 60) {
      trips.splice(1, 0,
        walk("clinic-checkup", out.to, clinic, clock(leave), 10, home.id + "-clinic"),
        walk("back-from-clinic", clinic, out.to, clock(leave + 35), 10, home.id + "-clinic"));
    } else if (atHomeBy(adult, address, leave)) {
      adult.trips = [...trips,
        walk("clinic-checkup", address, clinic, clock(leave), 10, home.id + "-clinic"),
        walk("home-from-clinic", clinic, address, clock(leave + 40), 10, home.id + "-clinic")];
    }
  });
}

// Afternoon coffee hangouts after work or during quiet afternoons.
export function cafeVisits(households: Residents[], venues: LeisureVenues, district: Map<string, string>): void {
  if (!venues.cafes.size) return;
  households.forEach((household, i) => {
    const { home, members } = household, address = homeOf(household);
    const cafe = nearestIn(venues.cafes, householdDistrict(home, district));
    if (!cafe) return;
    const leave = 1060 + (i % 3) * 10;
    const guests = members.filter(person => person.householdRole !== "child" && atHomeBy(person, address, leave)).slice(0, 2);
    for (const person of guests) person.trips = [...(person.trips || []),
      walk("cafe-visit", address, cafe, clock(leave), 10, home.id + "-cafe"),
      walk("home-from-cafe", cafe, address, clock(leave + 35), 10, home.id + "-cafe")];
  });
}

// Early-evening grocery errands for one adult per household.
export function groceryErrands(households: Residents[], venues: LeisureVenues, district: Map<string, string>): void {
  if (!venues.groceries.size) return;
  households.forEach((household, i) => {
    const { home, members } = household, address = homeOf(household);
    const grocery = nearestIn(venues.groceries, householdDistrict(home, district));
    if (!grocery) return;
    const leave = 1070 + (i % 4) * 10;
    const shopper = members.find(person => person.householdRole !== "child" && atHomeBy(person, address, leave));
    if (!shopper) return;
    shopper.trips = [...(shopper.trips || []),
      walk("grocery-run", address, grocery, clock(leave), 10, home.id + "-grocery"),
      walk("home-from-grocery", grocery, address, clock(leave + 30), 10, home.id + "-grocery")];
  });
}

// Evening cinema outings for households free after 19:30.
export function cinemaEvenings(households: Residents[], venues: LeisureVenues, district: Map<string, string>): void {
  if (!venues.cinemas.size) return;
  households.forEach((household, i) => {
    const { home, members } = household, address = homeOf(household);
    const cinema = nearestIn(venues.cinemas, householdDistrict(home, district));
    if (!cinema) return;
    const leave = 1170 + (i % 3) * 15;
    const moviegoers = members.filter(person => person.householdRole !== "child" && atHomeBy(person, address, leave));
    if (!moviegoers.length) return;
    for (const person of moviegoers) person.trips = [...(person.trips || []),
      walk("cinema-outing", address, cinema, clock(leave), 10, home.id + "-cinema"),
      walk("home-from-cinema", cinema, address, clock(leave + 90), 10, home.id + "-cinema")];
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
    const hostAddress = addressOf.get(hostHome.home.id) ?? hostHome.home.id;
    // Guests are not members of the host household, so tripPlace resolves the host by its id rather than its street address.
    const to = hostHome.home.id;
    if (from === to) return false;
    const afternoon = { leave: 900 + (slot % 4) * 15, stay: 60 };
    const evening = { leave: 1155 + (slot % 4) * 15, stay: 55 };
    const windows = slot % 2 === 0 ? [afternoon, evening] : [evening, afternoon];
    for (const { leave, stay } of windows) {
      if (!hostHome.members.some(member => atHomeBy(member, hostAddress, leave))) continue;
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
