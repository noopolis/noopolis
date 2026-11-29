const walk = (id, from, to, departure, minutes, party) => ({
  id, from, to, departure, minutes, mode: "Walk", channels: [], ...(party ? { party } : {}),
});

// Check against the original timetable before offering an existing saved city an upgrade.
export function canAddCanalRoutines(project, world) {
  return project.sceneRenderer === "metropolis" && !project.liveSession?.canalRoutines &&
    !(world ? world.places || world.routes || world.presence : project.worldFiles?.Simfile) &&
    project.teams.some(t => t.id === "home-alder") &&
    project.teams.some(t => t.id === "lockside-works") && project.people.some(p => p.id === "relay-001");
}

function originalTimetable(trips, original) {
  if (!original || trips?.length !== original.length) return false;
  return trips.every((trip, index) => {
    const source = original[index];
    return Object.keys(trip).length === Object.keys(source).length &&
      Object.keys(source).every(key => key === "channels"
        ? Array.isArray(trip.channels) && trip.channels.length === source.channels.length &&
          trip.channels.every((channel, i) => channel === source.channels[i])
        : trip[key] === source[key]);
  });
}

export function addCanalRoutines(project, baseline, world) {
  if (!canAddCanalRoutines(project, world)) return;
  const homes = baseline.teams.filter(team => team.groupType === "Household");
  const originals = new Map(baseline.people.map(person => [person.id, person.trips]));
  const groups = new Map(project.teams.map(team => [team.id, team]));
  const unedited = person => originalTimetable(person.trips, originals.get(person.id));
  const existing = project.outdoorPlaces || [];
  const parks = new Map(existing.filter(p => p.kind === "park").map(p => [p.district, p]));
  const reserved = new Set([project.id, ...groups.keys(), ...project.people.map(p => p.id), ...existing.map(p => p.id)]);
  const added = [];
  function parkFor(home) {
    const district = groups.get(home.parentId);
    if (!parks.has(district.id)) {
      const base = district.id + "-park";
      let id = base;
      for (let i = 2; reserved.has(id); i++) id = base + "-" + i;
      const park = { id, name: district.name + " Park", district: district.id, kind: "park" };
      reserved.add(id);
      parks.set(district.id, park);
      added.push(park);
    }
    return parks.get(district.id);
  }
  homes.forEach((source, i) => {
    const home = groups.get(source.id);
    if (!home || home.groupType !== "Household" || !groups.has(home.parentId)) return;
    const residents = project.people.filter(p => p.teamIds[0] === home.id && unedited(p));
    const adult = residents.find(p => p.householdRole === "adult" && p.role !== "Community volunteer");
    if (!adult) return;
    const shift = adult.trips[0];
    const child = residents.find(p => p.householdRole === "child");
    if (i % 3 === 0 && child && shift.to !== child.trips[0].to) {
      const school = child.trips[0].to, party = home.id + "-school";
      const depart = ["07:30", "07:35", "07:40"][Math.floor(i / 3) % 3];
      const escort = walk("school-run", shift.from, school, depart, 10, party);
      child.trips[0] = { ...escort };
      adult.trips.splice(0, 1, escort, { ...shift, id: "school-to-work", from: school, departure: "08:00" });
    } else if (i % 4 === 1) {
      for (const trip of adult.trips) { trip.mode = "Car"; trip.channels = ["Roadside notice"]; }
    } else if (i % 4 === 2) {
      for (const trip of adult.trips) { trip.mode = "Bus"; trip.channels = ["Bus-stop bulletin"]; }
    }
    if (i % 3 === 0 || i % 5 === 1) {
      const park = parkFor(home);
      const breakTime = ["12:00", "12:10", "12:20"][i % 3];
      const returnTime = ["12:35", "12:45", "12:55"][i % 3];
      adult.trips.splice(-1, 0, walk("park-break", shift.to, park.name, breakTime, 10),
        walk("back-from-park", park.name, shift.to, returnTime, 10));
    }
  });
  if (added.length) project.outdoorPlaces = [...existing, ...added];
  project.liveSession = { ...project.liveSession, canalRoutines: true };
}
