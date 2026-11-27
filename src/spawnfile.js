import { filterArchive, filterTar } from "./tool-wiring.js";
import { effectiveConnections, scopes } from "./access.js";
import { validTrip } from "./model.js";
import { agentSource, teamDirectory, worldFiles, yamlText } from "./project-config.js";
import { liveSessionFiles } from "./live-design.js";
import { cityEnvironment } from "./city-environment.js";
import { addScriptedHarness } from "./scripted-export.js";
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/;
const MODES = new Set(["hierarchical", "swarm"]);

export class SpawnfileExportError extends Error {
  constructor(message) {
    super(message);
    this.name = "SpawnfileExportError";
  }
}

const fail = (message) => {
  throw new SpawnfileExportError(`Spawnfile export failed: ${message}`);
};

const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value, where, { required = false } = {}) => {
  if (value === undefined || value === null) value = "";
  if (typeof value !== "string") fail(`${where} must be a string.`);
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(value)) {
    fail(`${where} contains an invalid Unicode character.`);
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)) {
    fail(`${where} contains a control character.`);
  }
  const clean = value.replace(/\r\n?/g, "\n").trim();
  if (required && clean === "") fail(`${where} must not be empty.`);
  return clean;
};

// Manifest strings may be expanded as ${VAR} by a conforming compiler.
const manifestText = (value, where) => {
  const clean = text(value, where).replace(/\s+/g, " ");
  if (clean.includes("${")) fail(`${where} must not contain "\${" because Spawnfile reads it as a variable.`);
  return clean;
};

const list = (value, where) => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) fail(`${where} must be an array.`);
  return value;
};

const checkId = (value, where) => {
  if (typeof value !== "string" || !ID_PATTERN.test(value)) {
    fail(
      `${where} must be 1-64 letters, digits or hyphens, starting with a letter or digit (got ${JSON.stringify(value)}).`,
    );
  }
  return value;
};

// JSON strings are valid YAML 1.2 double-quoted scalars and escape everything.
const q = (value) => JSON.stringify(value);

const header = (kind, name, description) => [
  `spawnfile_version: "0.1"`,
  `kind: ${kind}`,
  `name: ${q(name)}`,
  ...(description ? [`description: ${q(description)}`] : []),
];

const normalize = (society) => {
  if (!isRecord(society)) fail("society must be an object.");
  const root = {
    prompt: society.prompt,
    networks: society.networks,
    memory: society.memory,
    id: checkId(society.id, "society.id"),
    name: text(society.name, "society.name") || society.id,
    description: manifestText(society.description, "society.description"),
  };
  const taken = new Map([[root.id.toLowerCase(), "the society"]]);
  const claim = (id, owner) => {
    const prior = taken.get(id.toLowerCase());
    if (prior)
      fail(
        `ID ${q(id)} of ${owner} collides with ${prior}. IDs must be unique (case-insensitive) across the society, teams and agents.`,
      );
    taken.set(id.toLowerCase(), owner);
  };

  const teams = new Map();
  list(society.teams, "society.teams").forEach((raw, index) => {
    const where = `team #${index + 1}`;
    if (!isRecord(raw)) fail(`${where} must be an object.`);
    const id = checkId(raw.id, `${where}.id`);
    claim(id, `team ${q(id)}`);
    const at = `team ${q(id)}`;
    const mode = raw.mode;
    if (!MODES.has(mode)) fail(`${at}.mode must be "hierarchical" or "swarm".`);
    const parentId = raw.parentId ?? null;
    if (parentId !== null) checkId(parentId, `${at}.parentId`);
    const leadId = raw.leadId ?? null;
    if (leadId !== null) checkId(leadId, `${at}.leadId`);
    teams.set(id, {
      prompt: raw.prompt,
      networks: raw.networks,
      memory: raw.memory,
      id,
      parentId,
      mode,
      leadId,
      name: text(raw.name, `${at}.name`, { required: true }),
      description: text(raw.description, `${at}.description`),
      summary: manifestText(raw.description, `${at}.description`),
      dynamics: text(raw.dynamics, `${at}.dynamics`),
      people: [],
      children: [],
      relations: [],
    });
  });

  const people = new Map();
  list(society.people, "society.people").forEach((raw, index) => {
    const where = `agent #${index + 1}`;
    if (!isRecord(raw)) fail(`${where} must be an object.`);
    const id = checkId(raw.id, `${where}.id`);
    claim(id, `agent ${q(id)}`);
    const at = `agent ${q(id)}`;
    const teamIds = list(raw.teamIds, `${at}.teamIds`).map((teamId, i) => checkId(teamId, `${at}.teamIds[${i}]`));
    teamIds.forEach((teamId, i) => {
      if (!teams.has(teamId)) fail(`${at}.teamIds references unknown team ${q(teamId)}.`);
      if (teamIds.indexOf(teamId) !== i) fail(`${at}.teamIds lists team ${q(teamId)} twice.`);
    });
    people.set(id, {
      id,
      teamIds,
      name: text(raw.name, `${at}.name`, { required: true }),
      role: text(raw.role, `${at}.role`),
      summary: manifestText(raw.role, `${at}.role`),
      traits: Array.isArray(raw.traits) ? raw.traits.map((v) => text(v, "trait")) : [],
      story: text(raw.story, `${at}.story`),
      goal: text(raw.goal, `${at}.goal`),
      instructions: text(raw.instructions, `${at}.instructions`),
      trips: list(raw.trips, `${at}.trips`).map((trip) => {
        if (!validTrip(trip)) fail(`${at} has an invalid journey.`);
        return trip;
      }),
      tools: effectiveConnections(society, raw),
      toolNotes: [
        ...new Set(
          scopes(society, raw).flatMap((group) =>
            (group.toolsets || []).filter((a) => a.notes?.trim()).map((a) => a.notes),
          ),
        ),
      ].join("\n\n"),
      runtime: raw.runtime,
      execution: raw.execution,
      schedule: raw.schedule,
      surfaces: raw.surfaces,
      memory: raw.memory,
      prompt: raw.prompt ?? (raw.nativePrompt ? raw.instructions : undefined),
      soul: raw.soul,
      seed: raw.seed,
      relations: [],
    });
  });
  return { root, teams, people, relations: society.relations };
};

const buildTree = (model) => {
  const { root, teams, people } = model;
  root.people = [];
  root.children = [];
  root.relations = [];
  for (const team of teams.values()) {
    if (team.parentId === null) root.children.push(team.id);
    else if (!teams.has(team.parentId))
      fail(`team ${q(team.id)}.parentId references unknown team ${q(team.parentId)}.`);
    else teams.get(team.parentId).children.push(team.id);
  }
  for (const team of teams.values()) {
    const seen = new Set([team.id]);
    for (let cursor = team.parentId; cursor !== null; cursor = teams.get(cursor).parentId) {
      if (seen.has(cursor)) fail(`team ${q(team.id)} is part of a parent cycle; teams must form a tree.`);
      seen.add(cursor);
    }
  }
  for (const person of people.values()) {
    if (person.teamIds.length === 0) root.people.push(person.id);
    for (const teamId of person.teamIds) teams.get(teamId).people.push(person.id);
  }
  if (root.people.length + root.children.length === 0) fail("the society has no agents or teams to export.");
  for (const team of teams.values()) {
    const at = `team ${q(team.id)}`;
    if (team.people.length + team.children.length === 0)
      fail(`${at} is empty. Add an agent or a subgroup before exporting.`);
    if (team.mode === "swarm" && team.leadId !== null) fail(`${at} is a swarm and must not have a lead.`);
    if (team.mode === "hierarchical") {
      if (team.leadId === null) fail(`${at} is hierarchical and needs a lead.`);
      if (!team.people.includes(team.leadId) && !team.children.includes(team.leadId)) {
        fail(`${at}.leadId ${q(team.leadId)} is not a direct member or sub-team of that team.`);
      }
    }
  }
};

// Ancestor chain from a scope up to the root; null is the root scope.
const chain = (teams, teamId) => {
  const out = [];
  for (let cursor = teamId; cursor !== null; cursor = teams.get(cursor).parentId) out.push(cursor);
  out.push(null);
  return out;
};

const placeRelations = (model) => {
  const { root, teams, people } = model;
  const seen = new Set();
  list(model.relations, "society.relations").forEach((raw, index) => {
    const where = `relation #${index + 1}`;
    if (!isRecord(raw)) fail(`${where} must be an object.`);
    const id = checkId(raw.id, `${where}.id`);
    const at = `relation ${q(id)}`;
    if (seen.has(id.toLowerCase())) fail(`${at} is defined twice.`);
    seen.add(id.toLowerCase());
    const from = checkId(raw.from, `${at}.from`);
    const to = checkId(raw.to, `${at}.to`);
    const chainsFor = (endpoint) => {
      if (people.has(endpoint)) {
        const ids = people.get(endpoint).teamIds;
        return ids.length ? ids.map((teamId) => chain(teams, teamId)) : [[null]];
      }
      if (teams.has(endpoint)) return [chain(teams, endpoint)];
      return fail(`${at} points to unknown agent or team ${q(endpoint)}.`);
    };
    const fromChains = chainsFor(from);
    const toChains = chainsFor(to);
    if (from === to) fail(`${at} connects ${q(from)} to itself.`);
    const relation = {
      id,
      from,
      to,
      type: text(raw.type, `${at}.type`, { required: true }).replace(/\s+/g, " "),
      note: text(raw.note, `${at}.note`),
    };
    // Place it in the deepest team that can see both ends.
    const found = new Map();
    for (const a of fromChains)
      for (const b of toChains) {
        const scope = a.find((s) => b.includes(s));
        found.set(scope, a.length - a.indexOf(scope));
      }
    const depth = Math.max(...found.values());
    for (const [scope, d] of found)
      if (d === depth) (scope === null ? root : teams.get(scope)).relations.push(relation);
    for (const end of [from, to]) if (people.has(end)) people.get(end).relations.push(relation);
  });
};

const label = (model, id) => {
  const entry = model.people.get(id) ?? model.teams.get(id);
  return entry ? `\`${id}\` (${entry.name})` : `\`${id}\``;
};

const section = (title, body) => (body ? [`## ${title}`, "", body, ""] : []);

const relationLines = (model, relations) =>
  relations
    .map(
      (r) =>
        `- ${label(model, r.from)} -> ${label(model, r.to)}: ${r.type}${r.note ? `. ${r.note.replace(/\n+/g, " ")}` : ""} [relation \`${r.id}\`]`,
    )
    .join("\n");

const teamDoc = (model, team, isRoot) => {
  const { people, teams } = model;
  const shape =
    team.mode === "hierarchical"
      ? `Hierarchical: ${label(model, team.leadId)} leads, delegates and speaks for the team.`
      : "Swarm: all members are peers and coordinate directly.";
  const members = [
    ...team.people.map(
      (id) => `- ${label(model, id)}${people.get(id).role ? `: ${people.get(id).role.replace(/\n+/g, " ")}` : ""}`,
    ),
    ...team.children.map(
      (id) => `- ${label(model, id)}: sub-team${teams.get(id).summary ? `, ${teams.get(id).summary}` : ""}`,
    ),
  ].join("\n");
  return (
    [
      `# ${team.name.replace(/\n+/g, " ")}`,
      "",
      `${isRoot ? "Society" : "Team"} id: \`${team.id}\`. ${shape}`,
      "",
      ...section("Purpose", team.description),
      ...section("Members", members),
      ...section("Dynamics", team.dynamics),
      ...section("Relations", relationLines(model, team.relations)),
    ]
      .join("\n")
      .trimEnd() + "\n"
  );
};

const teamManifest = (team, personRef, teamRef) => {
  const lines = header("team", team.id, team.summary);
  lines.push("", `mode: ${team.mode}`);
  if (team.mode === "hierarchical") lines.push(`lead: ${q(team.leadId)}`);
  lines.push("", "shared:", "  workspace:", "    docs:", "      system: TEAM.md", "", "members:");
  for (const id of team.people) lines.push(`  - id: ${q(id)}`, `    ref: ${q(personRef(id))}`);
  for (const id of team.children) lines.push(`  - id: ${q(id)}`, `    ref: ${q(teamRef(id))}`);
  if (team.networks?.length) lines.push("", yamlText({ networks: team.networks }).trimEnd());
  if (team.memory?.length) lines.push("", yamlText({ memory: team.memory }).trimEnd());
  return lines.join("\n") + "\n";
};

const agentDoc = (model, person) => {
  const memberships = person.teamIds.length
    ? person.teamIds
        .map((id) => `- ${label(model, id)}${model.teams.get(id).leadId === person.id ? ", as lead" : ""}`)
        .join("\n")
    : `- Direct member of the society \`${model.root.id}\` (${model.root.name.replace(/\n+/g, " ")})`;
  const tools = person.tools.map((tool) => `- \`${tool.name}\`: ${tool.url || tool.command}`).join("\n");
  const journeys = person.trips.map((t) =>
    `- ${t.departure} from ${t.from} to ${t.to} by ${t.mode} (${t.minutes} min).` +
    (t.channels.length ? ` Along the way: ${t.channels.join(", ")}.` : ""),
  ).join("\n");
  return (
    [
      `# ${person.name.replace(/\n+/g, " ")}`,
      "",
      `Agent id: \`${person.id}\`.`,
      "",
      ...section("Role", person.role),
      ...section("Personality", person.traits.join(", ")),
      ...section("Story", person.story),
      ...section("Goal", person.goal),
      ...section("Daily journeys", journeys),
      ...section("Instructions", person.instructions),
      ...section("Teams", memberships),
      ...section("Relations", relationLines(model, person.relations)),
      ...section("Tools", tools),
    ]
      .join("\n")
      .trimEnd() + "\n"
  );
};

export const projectFiles = (society) => {
  if (society.people?.length === 0 && (society.worldFiles?.Simfile || cityEnvironment(society))) {
    const files = worldFiles(society);
    if (!society.follows?.length) delete files.Moltnet;
    return { ...files, ...liveSessionFiles(society, files) };
  }
  const model = normalize(society);
  buildTree(model);
  placeRelations(model);
  const { root, teams, people } = model;
  const rootTeam = { ...root, mode: "swarm", leadId: null, summary: root.description, dynamics: "" };
  const files = society.rootGroupId && !society.worldFiles?.Simfile ? {} : worldFiles(society);
  const groups = society.rootGroupId ? teams.values() : [rootTeam, ...teams.values()];
  for (const team of groups) {
    const isSociety = team === rootTeam;
    const path = isSociety ? "" : teamDirectory(society, team.id);
    const prefix = path ? path + "/" : "";
    const up = path ? "../".repeat(path.split("/").length) : "./";
    files[prefix + "Spawnfile"] = teamManifest(
      team,
      (id) => up + "agents/" + id,
      (id) => "./teams/" + id,
    );
    files[prefix + "TEAM.md"] = team.prompt ?? teamDoc(model, team, isSociety);
  }
  for (const person of people.values()) {
    const path = "agents/" + person.id + "/";
    const { source, filter } = agentSource(person);
    files[path + "Spawnfile"] = source;
    if (filter && !files[filterTar]) files[filterTar] = filterArchive();
    files[path + "AGENTS.md"] = person.prompt ?? agentDoc(model, person);
    if (person.soul !== undefined) files[path + "SOUL.md"] = person.soul;
    if (person.seed) files[path + "MEMORY.md"] = person.seed;
    if (person.toolNotes) files[path + "TOOLS.md"] = person.toolNotes;
  }
  addScriptedHarness(files, society, teams, teams.get(society.rootGroupId) || rootTeam);
  Object.assign(files, liveSessionFiles(society, files));
  return files;
};
export function promptPreview(s, id) {
  try {
    const model = normalize(s);
    buildTree(model);
    placeRelations(model);
    const person = model.people.get(id);
    if (person) return person.prompt ?? agentDoc(model, person);
    const team = model.teams.get(id) || model.root;
    return teamDoc(model, team, team === model.root);
  } catch {
    return "";
  }
}
