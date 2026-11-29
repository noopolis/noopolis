import { minuteOf } from "./place-purposes.js";

// Leisure plugs: meals at a restaurant and afternoons at the mall. Each outing is a
// shared party that leaves and returns together, and every outing ends where it began.
const clock = total => String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
const walk = (id, from, to, departure, minutes, party) =>
  ({ id, from, to, departure, minutes, mode: "Walk", channels: [], party });

export function leisureVenues(sites) {
  const restaurants = new Map(), malls = [];
  for (const site of sites) {
    if (site.use === "restaurant" && !restaurants.has(site.district)) restaurants.set(site.district, site.id);
    if (site.use === "mall") malls.push(site.id);
  }
  return { restaurants, mall: malls[0] };
}

const nearest = (venues, district) => venues.restaurants.get(district) || venues.restaurants.values().next().value;
// Trips may name a home by its address. Home is where the household's day starts.
function homeOf({ home, members }) {
  const starts = members.map(person => person.trips?.[0]?.from).filter(Boolean);
  return starts.sort((a, b) => starts.filter(x => x === b).length - starts.filter(x => x === a).length)[0] || home.id;
}
const atHomeBy = (person, home, minute) => {
  const last = person.trips?.at(-1);
  return !last || last.to === home && minuteOf(last.departure) + last.minutes + 15 <= minute;
};

// Colleagues with a plain day at work walk to the nearest restaurant for lunch together.
export function lunchWithColleagues(people, venues, district) {
  if (!venues.restaurants.size) return;
  const byWork = new Map();
  for (const person of people) {
    const [out, back] = person.trips;
    if (person.householdRole === "child" || person.trips.length !== 2 || out.id !== "out" || back.from !== out.to) continue;
    if (minuteOf(out.departure) > 660 || minuteOf(back.departure) < 840) continue;
    if (!byWork.has(out.to)) byWork.set(out.to, []);
    byWork.get(out.to).push(person);
  }
  [...byWork].sort(([a], [b]) => a.localeCompare(b)).forEach(([work, staff], i) => {
    const party = staff.slice(0, 4);
    if (party.length < 2) return;
    const restaurant = nearest(venues, district.get(work)), leave = 735 + (i % 3) * 10;
    for (const person of party)
      person.trips.splice(1, 0, walk("lunch", work, restaurant, clock(leave), 10, work + "-lunch"),
        walk("back-from-lunch", restaurant, work, clock(leave + 45), 10, work + "-lunch"));
  });
}

// Every third household eats out together in its own neighborhood, in two seatings.
export function familyDinners(households, venues, district) {
  if (!venues.restaurants.size) return;
  households.forEach((household, i) => {
    if (i % 3) return;
    const { home, members } = household, address = homeOf(household);
    const seating = i % 2 ? 1205 : 1140, restaurant = nearest(venues, district.get(home.parentId) || home.parentId);
    const family = members.filter(person => atHomeBy(person, address, seating));
    if (family.length < 2 || family.length !== members.length) return;
    for (const person of family) person.trips = [...(person.trips || []),
      walk("dinner", address, restaurant, clock(seating), 10, home.id + "-dinner"),
      walk("home-from-dinner", restaurant, address, clock(seating + 70), 10, home.id + "-dinner")];
  });
}

// Retired residents home by early afternoon stroll the mall together, household by household.
export function mallAfternoons(households, venues) {
  if (!venues.mall) return;
  households.forEach((household, i) => {
    // Small waves across the afternoon keep the mall doors from filling both ways at once.
    const { home, members } = household, address = homeOf(household), leave = 810 + (i % 8) * 20;
    const strollers = members.filter(person => person.householdRole !== "child" && person.role === "Community volunteer" &&
      atHomeBy(person, address, leave));
    for (const person of strollers) person.trips = [...(person.trips || []),
      walk("to-mall", address, venues.mall, clock(leave), 20, home.id + "-mall"),
      walk("home-from-mall", venues.mall, address, clock(leave + 90), 20, home.id + "-mall")];
  });
}
