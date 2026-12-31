import { bundleById } from "../bundles/starter-bundles.ts";
import { separateLocalRoomServers } from "./rooms.ts";
import { commonArea, commonAreaGroup } from "./routine-places.ts";
import { children, descendants, isPerson, kind } from "./model-schema.ts";
import { pruneCameras } from "./cameras.ts";
import type { GraphNode, Person, Relation, Society, Team } from "./schema.ts";
export const copy = <T>(value: T): T => structuredClone(value);

// A team saved to the Library with everything inside it.
export interface TeamSnapshot { id: string; source: string; root: string; name: string; teams: Team[]; people: Person[]; relations: Relation[] }
// The browser workspace: every open society and the saved Library.
export interface Workspace {
  version: 1;
  active: string | null;
  societies: Society[];
  favourites: unknown[];
  toolBundles: unknown[];
  libraries: unknown[];
  savedAgents: unknown[];
  dismissedFolders?: Record<string, string>;
}

export function uid(label = "node"): string {
  const prefix =
    label
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-/, "")
      .slice(0, 32)
      .replace(/-$/, "") || "node"; // Trimmed after the cut: a run refuses a name with two dashes in a row.
  return prefix + "-" + crypto.randomUUID().slice(0, 8);
}

export function emptySociety(name: string, description = ""): Society {
  return { id: uid(name), name, description, teams: [], people: [], relations: [] };
}

export function teamFields(id: string, name: string, parentId: string | null = null, color = "blue"): Team {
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
const castIndex = (p: Pick<Person, "id" | "name">): number => originalCast.findIndex(([id, name]) => id === p.id && name === p.name);
export const portraitOf = (p: Pick<Person, "id" | "name" | "portrait">): number => (p.portrait !== undefined && Number.isInteger(p.portrait) ? p.portrait : castIndex(p));
/** The photo face of a simulation's nth person: the nine faces in turn, so people side by side differ. */
export const nthFace = (n: number): number => ((Math.round(n) % 9) + 9) % 9;
export const traitsOf = (p: Pick<Person, "id" | "name" | "traits">): string[] => p.traits ?? originalCast[castIndex(p)]?.slice(2) ?? [];

function member(id: string, name: string, role: string, teamIds: string[], story: string, goal: string): Person {
  const person: Person = { id, name, role, teamIds, story, goal, instructions: "", tools: [], mnemeId: "" };
  return { ...person, portrait: portraitOf(person), traits: traitsOf(person) };
}

export function demo(): Society {
  const society: Society = {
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
  (society.people[0] as Person).trips = [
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

/** Old society preset slugs remapped to their real-place replacements so saved workspaces and CLI links keep working. */
export const legacySocietySlugs: Readonly<Record<string, string>> = Object.freeze({
  "metropolis-grid": "new-york",
  "evening-edition": "new-york-times-square",
  "city-grid": "berlin-zehlendorf",
  "common-ground": "amsterdam-ndsm",
  "press-shift": "scene-clank-and-slop",
});

export function prepareExample(s: Society): void {
  const isLegacyCommonGround = s.id === "common-ground" && s.name === "Common Ground";
  const isNdsm = s.id === "amsterdam-ndsm" && s.name === "NDSM Wharf, Amsterdam";
  if (!isLegacyCommonGround && !isNdsm) return;
  const sample = demo();
  for (const p of s.people) {
    const match = sample.people.find((v) => v.id === p.id && v.name === p.name && v.story === p.story);
    if (!match) continue;
    p.portrait ??= match.portrait;
    p.traits ??= match.traits;
    if (isLegacyCommonGround && match.trips) p.trips ??= match.trips;
  }
}

export function personColor(s: Society, p: Person): string {
  return s.teams.find((t) => p.teamIds[0] === t.id)?.color || "gold";
}
/** How many speaker colours the design tokens hold (`--speaker-1` to `--speaker-6`). */
export const SPEAKER_COLORS = 6;
/** The token a person is marked in when they talk, the same in the chat window, the speaking dot and the name tag:
 * by their place in the design, so it stays theirs across views and reloads and the first six people never share one. */
export function speakerColor(s: Society, id: string): string {
  const at = s.people.findIndex((p) => p.id === id);
  return "speaker-" + ((at < 0 ? [...id].reduce((sum, c) => sum + c.charCodeAt(0), 0) : at) % SPEAKER_COLORS + 1);
}
export function tone(s: Society, n: GraphNode): string {
  return typeof n.color === "string" && n.color || (isPerson(n) ? personColor(s, n) : "ink");
}
export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || "")
    .join("")
    .toUpperCase();
}
export function repairLeads(s: Society): void {
  for (const t of s.teams) {
    if (t.mode !== "hierarchical" || !children(s, t.id).some((n) => n.id === t.leadId)) {
      t.mode = "swarm";
      t.leadId = null;
    }
  }
}
export function dropNode(s: Society, node: Team | Person): void {
  if (node.id === s.rootGroupId) throw new Error("The project root must stay on its canvas.");
  const type = kind(s, node);
  if (type === "team" && !isPerson(node)) {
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
      // A home, workplace or trip at a place that is gone no longer holds: the person's day follows what is left.
      if (p.home === node.id) delete p.home;
      if (p.work === node.id) delete p.work;
      if (p.trips?.some((trip) => trip.from === node.id || trip.to === node.id)) delete p.trips;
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
  pruneCameras(s);
  repairLeads(s);
}

export function teamSnapshot(s: Society, team: Team, id = uid("template")): TeamSnapshot {
  const ids = descendants(s, team.id);
  const teams = copy(s.teams.filter((t) => ids.has(t.id)));
  const top = teams.find((t) => t.id === team.id);
  if (top) top.parentId = null;
  const people = copy(s.people.filter((p) => p.teamIds.some((id) => ids.has(id))));
  for (const p of people) {
    if (!ids.has(p.teamIds[0] ?? "")) delete p.position;
    p.teamIds = p.teamIds.filter((id) => ids.has(id));
    if (p.toolContext && !ids.has(p.toolContext)) p.toolContext = "@none";
    p.portrait = portraitOf(p);
    p.traits = traitsOf(p);
  }
  for (const t of teams) {
    delete t.position;
    if (!ids.has(t.cityDistrict ?? "")) delete t.cityDistrict;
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
export function useSnapshot(s: Society, snapshot: TeamSnapshot, parentId: string | null): string {
  const { teams, people, relations } = copy(snapshot);
  separateLocalRoomServers(s, teams, people);
  const ids = new Map([...teams, ...people].map((n) => [n.id, uid(n.name)]));
  // Every team and person in the snapshot has a new id.
  const renamed = (id: string): string => ids.get(id) ?? id;
  const groupIds = new Set(teams.map(t => t.id));
  function remapPlace(place: string): string {
    if (groupIds.has(place)) return renamed(place);
    const group = commonAreaGroup(place);
    return group !== null && groupIds.has(group) ? commonArea(renamed(group)) : place;
  }
  for (const t of teams) {
    if (t.cityDistrict) t.cityDistrict = renamed(t.cityDistrict);
    t.parentId = t.id === snapshot.root ? parentId : t.parentId === null ? null : renamed(t.parentId);
    t.id = renamed(t.id);
    t.leadId = (t.leadId && ids.get(t.leadId)) || null;
    const memberId = (id: string) => ids.get(id) || id;
    // A place's bundles name people (a counter's staff) by id.
    for (const { bundle, params = {} } of t.bundles || [])
      for (const [name, field] of Object.entries(bundleById(bundle)?.params ?? {}))
        if (field.type === "people" && params[name]) params[name] = (params[name] as string[]).map(memberId);
    for (const network of t.networks || []) {
      for (const room of network.rooms || [])
        if (Array.isArray(room.members)) room.members = room.members.map(memberId);
      for (const token of network.server?.auth?.tokens || [])
        if (Array.isArray(token.agents)) token.agents = token.agents.map(memberId);
    }
  }
  for (const p of people) {
    p.id = renamed(p.id);
    p.teamIds = p.teamIds.map(renamed);
    for (const trip of p.trips || []) {
      trip.from = remapPlace(trip.from);
      trip.to = remapPlace(trip.to);
    }
    if (p.toolContext) p.toolContext = ids.get(p.toolContext) || "@none";
    p.mnemeId = "";
  }
  for (const r of relations) {
    r.id = uid("tie");
    r.from = renamed(r.from);
    r.to = renamed(r.to);
  }
  s.teams.push(...teams);
  s.people.push(...people);
  s.relations.push(...relations);
  return renamed(snapshot.root);
}

export function emptyWorkspace(): Workspace {
  return { version: 1, active: null, societies: [], favourites: [], toolBundles: [], libraries: [], savedAgents: [] };
}
