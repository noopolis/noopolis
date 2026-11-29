import { validateSociety } from "./validation.js";
import { separateLocalRoomServers } from "./rooms.js";
import { commonArea, commonAreaGroup } from "./routine-places.js";
export { validateSociety, validToolUrl } from "./validation.js";
export const COLORS = ["blue", "coral", "green", "gold"];
export const BUILDING_USES = {
  office: "Office",
  press: "Newsroom",
  market: "Market",
  depot: "Transit depot",
  library: "Library",
  workshop: "Workshop",
  archive: "Archive",
  granary: "Granary",
  textiles: "Textile workshop",
  hospital:"Hospital",
  airport:"Airport terminal",
  summit:"Summit venue",
  mall: "Shopping mall",
  restaurant: "Restaurant",
};

export const CANVAS_LIMIT = 100000;
export const GROUP_TYPES = ["Team", "Organization", "Household", "Circle", "Mind"];
export const TRAVEL_MODES = ["Walk", "Bicycle", "Bus", "Train", "Tram", "Car", "Horse", "Cart", "Boat", "Other"];
export const RELATIONS = ["Consults", "Mentors", "Reports to", "Trusts", "Works with", "Is family of", "Is partnered with", "Cares for"];
export const STORAGE = "noopolis.societies.v1";
export const FORMAT = "noopolis.design.v1";
export const copy = (value) => structuredClone(value);

export function uid(label = "node") {
  const prefix =
    label
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32) || "node";
  return prefix + "-" + crypto.randomUUID().slice(0, 8);
}

export function emptySociety(name, description = "") {
  return { id: uid(name), name, description, teams: [], people: [], relations: [] };
}

export function teamFields(id, name, parentId = null, color = "blue") {
  return { id, name, parentId, color, description: "", mode: "swarm", leadId: null, dynamics: "" };
}

const originalCast = [
  ["maya", "Maya Reyes", "Resourceful", "Community-minded"],
  ["leo", "Leo Hart", "Inventive", "Methodical"],
  ["inez", "Inez Park", "Observant", "Patient"],
  ["noah", "Noah Gray", "Creative", "Collaborative"],
  ["ada", "Ada Quinn", "Curious", "Independent"],
  ["eli", "Eli Moss", "Playful", "Practical"],
  ["imani", "Imani Cole", "Attentive", "Persistent"],
];
const castIndex = (p) => originalCast.findIndex(([id, name]) => id === p.id && name === p.name);
export const portraitOf = (p) => (Number.isInteger(p.portrait) ? p.portrait : castIndex(p));
export const traitsOf = (p) => p.traits ?? originalCast[castIndex(p)]?.slice(2) ?? [];

function member(id, name, role, teamIds, story, goal) {
  const person = { id, name, role, teamIds, story, goal, instructions: "", tools: [], mnemeId: "" };
  return { ...person, portrait: portraitOf(person), traits: traitsOf(person) };
}

export function demo() {
  const society = {
    id: "common-ground",
    name: "Common Ground",
    description: "A cooperative studio for engineering, design and field research.",
    teams: [
      {
        ...teamFields("engineering", "Engineering"),
        description: "Builds and maintains the studio’s shared systems.",
        mode: "hierarchical",
        leadId: "maya",
        dynamics: "Engineers propose changes. Maya approves scope and brings Design into decisions that affect people.",
      },
      {
        ...teamFields("design", "Design", null, "coral"),
        description: "Turns ideas from the field into tools people can use.",
        dynamics: "Sketch alternatives together. Ask Research to challenge assumptions before committing.",
      },
      {
        ...teamFields("research", "Field Research", null, "green"),
        description: "Listens to communities and brings their stories back to the studio.",
        dynamics: "Compare firsthand observations before drawing conclusions.",
      },
    ],
    people: [
      member(
        "maya",
        "Maya Reyes",
        "Project manager",
        ["engineering"],
        "Maya coordinated neighbourhood repairs before she joined the studio. She knows who to call when plans stall.",
        "Ship the next release without leaving the field team behind.",
      ),
      member(
        "leo",
        "Leo Hart",
        "Backend developer",
        ["engineering"],
        "Leo built the studio’s first server on a borrowed desk.",
        "Make the shared services easier to maintain.",
      ),
      member(
        "inez",
        "Inez Park",
        "Backend developer",
        ["engineering"],
        "Inez learned systems design by mapping night buses.",
        "Give field researchers reliable offline tools.",
      ),
      member(
        "noah",
        "Noah Gray",
        "Frontend developer",
        ["engineering"],
        "A former print designer, Noah builds interfaces that feel familiar on first use.",
        "Turn the studio’s paper maps into a working prototype.",
      ),
      member(
        "ada",
        "Ada Quinn",
        "Design researcher",
        ["design", "research"],
        "Ada divides her week between the design table and the neighbourhood archive.",
        "Bring residents into the planning meeting.",
      ),
      member(
        "eli",
        "Eli Moss",
        "Product designer",
        ["design"],
        "Eli makes rough models of every idea before opening a design tool.",
        "Translate Ada’s field notes into a testable design.",
      ),
      member(
        "imani",
        "Imani Cole",
        "Field researcher",
        ["research"],
        "Imani keeps an oral history of the city’s changing public spaces.",
        "Understand how neighbours pass local news along.",
      ),
    ],
    relations: [
      {
        id: "design-research",
        from: "design",
        to: "research",
        type: "Consults",
        note: "Design checks new concepts against firsthand observations.",
      },
      {
        id: "maya-ada",
        from: "maya",
        to: "ada",
        type: "Consults",
        note: "Maya asks Ada to represent the people using the studio’s tools.",
      },
      { id: "inez-noah", from: "inez", to: "noah", type: "Mentors", note: "They pair on small releases every Friday." },
    ],
  };
  society.people[0].trips = [
    {
      id: "evening-bus",
      from: "Studio",
      to: "Home",
      departure: "18:00",
      minutes: 120,
      mode: "Bus",
      channels: ["Transit ads", "Social feed"],
    },
  ];
  return society;
}

export function prepareExample(s) {
  if (s.id !== "common-ground" || s.name !== "Common Ground") return;
  const sample = demo();
  for (const p of s.people) {
    const match = sample.people.find((v) => v.id === p.id && v.name === p.name && v.story === p.story);
    if (!match) continue;
    p.portrait ??= match.portrait;
    p.traits ??= match.traits;
    if (match.trips) p.trips ??= match.trips;
  }
}

export function validTrip(v) {
  return (
    !!v &&
    typeof v.id === "string" &&
    /^[a-z0-9][a-z0-9-]{0,63}$/.test(v.id) &&
    [v.from, v.to, v.mode].every((t) => typeof t === "string" && t.trim()) &&
    (v.party === undefined || (typeof v.party === "string" && v.party.trim())) &&
    /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v.departure) &&
    Number.isInteger(v.minutes) &&
    v.minutes > 0 &&
    v.minutes <= 1440 &&
    Array.isArray(v.channels) &&
    v.channels.every((t) => typeof t === "string")
  );
}

export function entities(s) {
  return [s, ...s.teams, ...s.people];
}
export function entity(s, id) {
  return entities(s).find((node) => node.id === id);
}
export function kind(s, node) {
  if (node.id === s.id) return "society";
  return Array.isArray(node.teamIds) ? "person" : "team";
}
export function children(s, id) {
  const top = id === s.id;
  return [
    ...s.teams.filter((t) => t.parentId === (top ? null : id)),
    ...s.people.filter((p) => (top ? p.teamIds.length === 0 : p.teamIds.includes(id))),
  ];
}
export function descendants(s, id) {
  const found = new Set([id]);
  for (const parent of found) {
    for (const team of s.teams) if (team.parentId === parent) found.add(team.id);
  }
  return found;
}
export function personColor(s, p) {
  return s.teams.find((t) => p.teamIds[0] === t.id)?.color || "gold";
}
export function tone(s, n) {
  return n.color || (n.teamIds ? personColor(s, n) : "ink");
}
export function initials(name) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || "")
    .join("")
    .toUpperCase();
}
export function repairLeads(s) {
  for (const t of s.teams) {
    if (t.mode !== "hierarchical" || !children(s, t.id).some((n) => n.id === t.leadId)) {
      t.mode = "swarm";
      t.leadId = null;
    }
  }
}
export function dropNode(s, node) {
  if (node.id === s.rootGroupId) throw new Error("The project root must stay on its canvas.");
  const type = kind(s, node);
  if (type === "team") {
    for (const place of s.outdoorPlaces || []) {
      if (place.district === node.id) place.district = node.parentId || s.id;
    }
    for (const t of s.teams) {
      if (t.cityDistrict === node.id) delete t.cityDistrict;
      if (t.parentId !== node.id) continue;
      t.parentId = node.parentId;
      if (t.position?.space === "parent") delete t.position;
    }
    for (const p of s.people) {
      if (!p.teamIds.includes(node.id)) continue;
      p.teamIds = p.teamIds.filter((id) => id !== node.id);
      if (p.toolContext === node.id) p.toolContext = "@none";
      if (node.parentId && !p.teamIds.includes(node.parentId)) p.teamIds.push(node.parentId);
    }
    s.teams = s.teams.filter((t) => t.id !== node.id);
  } else if (type === "person") {
    s.people = s.people.filter((p) => p.id !== node.id);
  } else throw new Error("Select a team or agent.");
  s.relations = s.relations.filter((r) => r.from !== node.id && r.to !== node.id);
  repairLeads(s);
}

export function teamSnapshot(s, team, id = uid("template")) {
  const ids = descendants(s, team.id);
  const teams = copy(s.teams.filter((t) => ids.has(t.id)));
  teams.find((t) => t.id === team.id).parentId = null;
  const people = copy(s.people.filter((p) => p.teamIds.some((id) => ids.has(id))));
  for (const p of people) {
    if (!ids.has(p.teamIds[0])) delete p.position;
    p.teamIds = p.teamIds.filter((id) => ids.has(id));
    if (p.toolContext && !ids.has(p.toolContext)) p.toolContext = "@none";
    p.portrait = portraitOf(p);
    p.traits = traitsOf(p);
  }
  for (const t of teams) {
    delete t.position;
    if (!ids.has(t.cityDistrict)) delete t.cityDistrict;
  }
  const inside = new Set([...ids, ...people.map((p) => p.id)]);
  return {
    id,
    source: s.id + "/" + team.id,
    root: team.id,
    name: team.name,
    teams,
    people,
    relations: copy(s.relations.filter((r) => inside.has(r.from) && inside.has(r.to))),
  };
}
export function useSnapshot(s, snapshot, parentId) {
  const { teams, people, relations } = copy(snapshot);
  separateLocalRoomServers(s, teams, people);
  const ids = new Map([...teams, ...people].map((n) => [n.id, uid(n.name)]));
  const groupIds = new Set(teams.map(t => t.id));
  function remapPlace(place) {
    if (groupIds.has(place)) return ids.get(place);
    const group = commonAreaGroup(place);
    return groupIds.has(group) ? commonArea(ids.get(group)) : place;
  }
  for (const t of teams) {
    if (t.cityDistrict) t.cityDistrict = ids.get(t.cityDistrict);
    t.parentId = t.id === snapshot.root ? parentId : ids.get(t.parentId);
    t.id = ids.get(t.id);
    t.leadId = ids.get(t.leadId) || null;
    const memberId = (id) => ids.get(id) || id;
    for (const network of t.networks || []) {
      for (const room of network.rooms || [])
        if (Array.isArray(room.members)) room.members = room.members.map(memberId);
      for (const token of network.server?.auth?.tokens || [])
        if (Array.isArray(token.agents)) token.agents = token.agents.map(memberId);
    }
  }
  for (const p of people) {
    p.id = ids.get(p.id);
    p.teamIds = p.teamIds.map((id) => ids.get(id));
    for (const trip of p.trips || []) {
      trip.from = remapPlace(trip.from);
      trip.to = remapPlace(trip.to);
    }
    if (p.toolContext) p.toolContext = ids.get(p.toolContext) || "@none";
    p.mnemeId = "";
  }
  for (const r of relations) {
    r.id = uid("tie");
    r.from = ids.get(r.from);
    r.to = ids.get(r.to);
  }
  s.teams.push(...teams);
  s.people.push(...people);
  s.relations.push(...relations);
  return ids.get(snapshot.root);
}

export function emptyWorkspace() {
  return { version: 1, active: null, societies: [], favourites: [], toolBundles: [], libraries: [], savedAgents: [] };
}

export function readWorkspace() {
  const raw = localStorage.getItem(STORAGE);
  if (raw) {
    const data = JSON.parse(raw);
    if (
      data.version !== 1 ||
      !Array.isArray(data.societies) ||
      !Array.isArray(data.favourites)
    )
      throw new Error("Could not read the saved workspace.");
    data.societies.forEach(validateSociety);
    data.toolBundles ||= [];
    data.libraries ??= [];
    data.savedAgents ??= [];
    if (!Array.isArray(data.libraries) || !Array.isArray(data.savedAgents)) throw Error("Invalid saved library.");
    return data;
  }
  return emptyWorkspace();
}
