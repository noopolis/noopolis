import { nodeLayout, type OutdoorPlace, type Person, type Society, type Team, type Trip } from "@noopolis/model";

// The parts of a saved world the upgrade check reads: an authored Simfile world already has its own routines.
export interface SavedWorld {
  places?: unknown;
  routes?: unknown;
  presence?: unknown;
}

const walk = (id: string, from: string, to: string, departure: string, minutes: number, party?: string): Trip => ({
  id, from, to, departure, minutes, mode: "Walk", channels: [], ...(party ? { party } : {}),
});

// Check against the original timetable before offering an existing saved city an upgrade.
export function canAddCanalRoutines(project: Society, world?: SavedWorld | null): boolean {
  return nodeLayout(project) === "metropolis" && !project.liveSession?.canalRoutines &&
    !(world ? world.places || world.routes || world.presence : project.worldFiles?.Simfile) &&
    project.teams.some(t => t.id === "home-alder") &&
    project.teams.some(t => t.id === "lockside-works") && project.people.some(p => p.id === "relay-001");
}

function originalTimetable(trips: Trip[] | undefined, original: Trip[] | undefined): boolean {
  if (!original || trips?.length !== original.length) return false;
  return trips.every((trip, index) => {
    const source = original[index];
    if (!source) return false;
    return Object.keys(trip).length === Object.keys(source).length &&
      Object.keys(source).every(key => key === "channels"
        ? Array.isArray(trip.channels) && trip.channels.length === source.channels.length &&
          trip.channels.every((channel, i) => channel === source.channels[i])
        : trip[key] === source[key]);
  });
}

export function addCanalRoutines(project: Society, baseline: Society, world?: SavedWorld | null): void {
  if (!canAddCanalRoutines(project, world)) return;
  const homes = baseline.teams.filter(team => team.groupType === "Household");
  const originals = new Map(baseline.people.map(person => [person.id, person.trips]));
  const groups = new Map<string | null, Team>(project.teams.map(team => [team.id, team]));
  const unedited = (person: Person) => originalTimetable(person.trips, originals.get(person.id));
  const existing = project.outdoorPlaces || [];
  const parks = new Map(existing.filter(p => p.kind === "park").map(p => [p.district, p]));
  const reserved = new Set([project.id, ...groups.keys(), ...project.people.map(p => p.id), ...existing.map(p => p.id)]);
  const added: OutdoorPlace[] = [];
  function parkFor(district: Team): OutdoorPlace {
    let park = parks.get(district.id);
    if (!park) {
      const base = district.id + "-park";
      let id = base;
      for (let i = 2; reserved.has(id); i++) id = base + "-" + i;
      park = { id, name: district.name + " Park", district: district.id, kind: "park" };
      reserved.add(id);
      parks.set(district.id, park);
      added.push(park);
    }
    return park;
  }
  homes.forEach((source, i) => {
    const home = groups.get(source.id);
    const district = home && groups.get(home.parentId);
    if (!home || home.groupType !== "Household" || !district) return;
    const residents = project.people.filter(p => p.teamIds[0] === home.id && unedited(p));
    const adult = residents.find(p => p.householdRole === "adult" && p.role !== "Community volunteer");
    const trips = adult?.trips, shift = trips?.[0];
    if (!adult || !trips || !shift) return;
    const child = residents.find(p => p.householdRole === "child");
    const childTrips = child?.trips, childTrip = childTrips?.[0];
    if (i % 3 === 0 && childTrips && childTrip && shift.to !== childTrip.to) {
      const school = childTrip.to, party = home.id + "-school";
      const depart = ["07:30", "07:35", "07:40"][Math.floor(i / 3) % 3] ?? "07:30";
      const escort = walk("school-run", shift.from, school, depart, 10, party);
      childTrips[0] = { ...escort };
      trips.splice(0, 1, escort, { ...shift, id: "school-to-work", from: school, departure: "08:00" });
    } else if (i % 4 === 1) {
      for (const trip of trips) { trip.mode = "Car"; trip.channels = ["Roadside notice"]; }
    } else if (i % 4 === 2) {
      for (const trip of trips) { trip.mode = "Bus"; trip.channels = ["Bus-stop bulletin"]; }
    }
    if (i % 3 === 0 || i % 5 === 1) {
      const park = parkFor(district);
      const breakTime = ["12:00", "12:10", "12:20"][i % 3] ?? "12:00";
      const returnTime = ["12:35", "12:45", "12:55"][i % 3] ?? "12:35";
      trips.splice(-1, 0, walk("park-break", shift.to, park.name, breakTime, 10),
        walk("back-from-park", park.name, shift.to, returnTime, 10));
    }
  });
  if (added.length) project.outdoorPlaces = [...existing, ...added];
  project.liveSession = { ...project.liveSession, canalRoutines: true };
}
