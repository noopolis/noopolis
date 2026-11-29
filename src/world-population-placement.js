import { cityLayout } from "./city-layout.js";
import { teamFields } from "./model.js";
import { isHousehold } from "./scene-kind.js";

const calls = ["Wick", "Beryl", "Clasp", "Tempo", "Glyph", "Folio", "Flute", "Skein", "Twill", "Vane", "Helix", "Reel"];
const streets = ["Acacia", "Hazel", "Alder", "Aspen", "Sorrel", "Rowan", "Yarrow", "Clover"];
const latinCalls = ["Cera", "Tessera", "Stilus", "Lapis", "Fusus", "Calamus", "Fibula", "Lucerna"];
const latinHomes = ["Acacia", "Laurus", "Silva", "Ulmus", "Fagus", "Salix", "Oliva", "Quercus"];
const traits = ["Curious", "Inventive", "Patient", "Practical", "Observant", "Methodical"];

export function identities(project) {
  const nodes = [project, ...project.teams, ...project.people, ...(project.outdoorPlaces || [])];
  const ids = new Set(nodes.map(node => node.id)), names = new Set(nodes.map(node => node.name.toLowerCase()));
  const counts = new Map();
  return (type, label) => {
    let n = counts.get(type) || 0, id, name;
    do {
      n++;
      id = "population-" + type + "-" + n;
      name = label(n);
    } while (ids.has(id) || names.has(name.toLowerCase()));
    ids.add(id);
    names.add(name.toLowerCase());
    counts.set(type, n);
    return { id, name, n };
  };
}

function leastUsed(items, count) {
  return items.reduce((first, next) => count(next) < count(first) ? next : first);
}

function groupLoads(project) {
  const result = new Map();
  for (const p of project.people) for (const id of p.teamIds) result.set(id, (result.get(id) || 0) + 1);
  return result;
}

function staffTeams(project) {
  const parents = new Set(project.teams.map(group => group.parentId));
  const leaves = project.teams.filter(group => !parents.has(group.id));
  return leaves.filter(group => !isHousehold(group) && group.groupType !== "Circle");
}

// The first staff member of a new school, restaurant or mall.
const staffRoles = { school: "Teacher", restaurant: "Cook", mall: "Shop assistant" };

function createPerson(named, home, site, student, runtime, opener) {
  const { id, name, n } = named;
  const teacher = opener === "Teacher";
  const role = opener || (student ? "Student" : site ? "Team member" : "Resident");
  return {
    id, name, role, teamIds: [...new Set([home?.id, site?.id].filter(Boolean))],
    ...(home && { householdRole: student ? "child" : "adult" }),
    story: [home && name + " lives in " + home.name + ".", site && name + (student ? " studies at " : teacher ? " teaches at " : opener ? " works at " : " works with ") + site.name + "."]
      .filter(Boolean).join(" "),
    goal: student ? "Bring a question to class and share what you learn." : teacher ? "Prepare today's lesson and welcome every student." :
      "Coordinate today's work with the people around you.",
    instructions: "", runtime: runtime === "scripted-voice" ?
      { name: runtime, options: { lines: ["I am " + name + " from " + (site?.name || home?.name || "the neighborhood") + "."] } } :
      runtime, tools: [], traits: [traits[(n - 1) % traits.length]],
  };
}

// Called with a private copy containing the fixed authors' cast. Add ordinary
// groups and memberships so every downstream editor and compiler sees the same world.
export function fillPopulation(project, { houses, agents, city, previous, seats }) {
  const named = identities(project), latin = project.cityArchitecture === "roman" || project.sceneRenderer === "roman-empire";
  const members = groupLoads(project), load = node => members.get(node.id) || 0;
  const grow = id => members.set(id, (members.get(id) || 0) + 1);
  const homes = project.teams.filter(isHousehold), addedTeams = [], addedPeople = [];
  function addTeam(group) {
    project.teams.push(group);
    addedTeams.push(group);
    return group;
  }
  if (city && houses > homes.length) {
    const existing = cityLayout(project);
    let parents = [...new Set(homes.filter(home => existing.places.has(home.id)).map(home => home.parentId))];
    if (!parents.length) {
      const districts = [...existing.districts.keys()].filter(id => project.teams.some(g => g.id === id));
      parents = districts.length ? districts : [null];
    }
    const familyCounts = new Map(parents.map(id => [id, homes.filter(home => home.parentId === id).length]));
    const names = latin ? latinHomes : streets;
    while (homes.length < houses) {
      const parent = leastUsed(parents, id => familyCounts.get(id));
      familyCounts.set(parent, familyCounts.get(parent) + 1);
      const { id, name } = named("home", n => (latin ? "Domus " : "") + names[(n - 1) % names.length] +
        (latin ? " " : " House ") + n);
      homes.push(addTeam({ ...teamFields(id, name, parent, "gold"), groupType: "Household", mapSymbol: "house" }));
    }
  }
  if (project.people.length >= agents) return { addedPeople, addedTeams };
  const layout = city && cityLayout(project);
  const sites = layout ? [...layout.places.values()] : [];
  let work = city ? sites.filter(place => place.kind === "office") : staffTeams(project);
  const schools = sites.filter(place => place.kind === "school");
  if (!work.length && !city && project.rootGroupId) work = project.teams.filter(group => group.id === project.rootGroupId);
  // A school, restaurant or mall without adult staff takes the next resident as its first
  // staff member. A workshop appears only once an adult needs a daytime place outside a school.
  const staffed = place => project.people.some(p => p.householdRole !== "child" && p.teamIds.includes(place.id));
  const unstaffed = sites.filter(place => staffRoles[place.use] && !staffed(place));
  function workplaces() {
    if (!work.length) {
      const { id, name } = named("workplace", n => (latin ? "Forum workshop" : "Community workshop") + (n === 1 ? "" : " " + n));
      work = [addTeam({ ...teamFields(id, name), groupType: "Organization", mapSymbol: "office", buildingUse: "workshop" })];
    }
    return work;
  }
  const needsHome = new Set([...seats.homes, ...addedTeams.filter(isHousehold).map(t => t.id)]);
  const needsWork = new Set(seats.work);
  const voices = latin ? latinCalls : calls;
  const runtimes = new Set(project.people.map(p => p.runtime?.name || p.runtime || "openclaw"));
  const runtime = runtimes.size === 1 ? [...runtimes][0] : "openclaw";
  while (project.people.length < agents) {
    const identity = named("agent", n => voices[(n - 1) % voices.length] + "-" + String(n).padStart(3, "0"));
    const needsResident = homes.filter(home => needsHome.has(home.id) && !load(home));
    const home = city && homes.length ? leastUsed(needsResident.length ? needsResident : homes, load) : undefined;
    const opening = unstaffed.shift(), teacher = opening && { ...opening, role: staffRoles[opening.use] };
    const needsMember = teacher ? [] : work.filter(place => needsWork.has(place.id) && !load(place));
    const student = !teacher && !needsMember.length && !!home && schools.length > 0 && load(home) >= 1 && identity.n % 3 === 0;
    const district = home && layout?.places.get(home.id)?.district;
    let site = opening;
    if (!site) {
      const pool = student ? schools : workplaces();
      const local = pool.filter(place => district && place.district === district);
      const available = needsMember.length ? needsMember : local.length ? local : pool;
      site = available.length ? leastUsed(available, load) : undefined;
    }
    const person = isHousehold(site) ? createPerson(identity, site, undefined, false, runtime) :
      createPerson(identity, home, site, student, runtime, teacher?.role);
    const old = previous.get(person.id);
    // Keep previously generated travel exactly when the same person keeps the same places.
    if (old?.trips && old.teamIds.join("/") === person.teamIds.join("/")) person.trips = structuredClone(old.trips);
    project.people.push(person);
    addedPeople.push(person);
    for (const id of person.teamIds) grow(id);
  }
  return { addedPeople, addedTeams };
}
