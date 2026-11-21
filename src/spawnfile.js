// Browser-only Spawnfile 0.1 source exporter for a Noopolis society.
// projectFiles(society) returns { "relative/path": "UTF-8 text" } or throws.
//
// Layout (flat, so nesting depth never changes paths):
//   Spawnfile, TEAM.md                     root team (always swarm)
//   teams/<teamId>/Spawnfile, TEAM.md      one folder per team, nested by ref
//   agents/<personId>/Spawnfile, AGENTS.md one canonical folder per person
// A person in several teams is referenced from each team by the same ref, so
// the compile graph holds one agent source and one runtime identity.

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/;
const TOOL_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const RUNTIME = "openclaw";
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

const checkTool = (tool, where, seen) => {
  if (!isRecord(tool)) fail(`${where} must be an object with name and url.`);
  const name = text(tool.name, `${where}.name`, { required: true });
  if (!TOOL_NAME_PATTERN.test(name)) fail(`${where}.name ${q(name)} must be letters, digits, underscores or hyphens.`);
  if (/^mneme-/i.test(name)) fail(`${where}.name ${q(name)} uses the reserved "mneme-" prefix.`);
  if (seen.has(name.toLowerCase())) fail(`${where}.name ${q(name)} is used twice by the same person.`);
  seen.add(name.toLowerCase());
  const url = manifestText(tool.url, `${where}.url`);
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    fail(`${where}.url ${q(url)} is not a valid URL.`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") fail(`${where}.url must use http or https.`);
  if (parsed.username || parsed.password) fail(`${where}.url must not embed credentials.`);
  return { name, url };
};

const normalize = (society) => {
  if (!isRecord(society)) fail("society must be an object.");
  const root = {
    id: checkId(society.id, "society.id"),
    name: text(society.name, "society.name") || society.id,
    description: manifestText(society.description, "society.description"),
  };
  const taken = new Map([[root.id.toLowerCase(), "the society"]]);
  const claim = (id, owner) => {
    const prior = taken.get(id.toLowerCase());
    if (prior)
      fail(
        `ID ${q(id)} of ${owner} collides with ${prior}; IDs must be unique (case-insensitive) across the society, teams and people.`,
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
    const where = `person #${index + 1}`;
    if (!isRecord(raw)) fail(`${where} must be an object.`);
    const id = checkId(raw.id, `${where}.id`);
    claim(id, `person ${q(id)}`);
    const at = `person ${q(id)}`;
    const seenTools = new Set();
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
      tools: list(raw.tools, `${at}.tools`).map((tool, i) => checkTool(tool, `${at}.tools[${i}]`, seenTools)),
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
    else if (!teams.has(team.parentId)) fail(`team ${q(team.id)}.parentId references unknown team ${q(team.parentId)}.`);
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
  if (root.people.length + root.children.length === 0) fail("the society has no people or teams to export.");
  for (const team of teams.values()) {
    const at = `team ${q(team.id)}`;
    if (team.people.length + team.children.length === 0)
      fail(`${at} is empty; add a person or a sub-team before exporting.`);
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
      return fail(`${at} points to unknown person or team ${q(endpoint)}.`);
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
    for (const [scope, d] of found) if (d === depth) (scope === null ? root : teams.get(scope)).relations.push(relation);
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

const teamManifest = (team, isRoot, personRef, teamRef) => {
  const lines = header("team", team.id, team.summary);
  lines.push("", `mode: ${team.mode}`);
  if (team.mode === "hierarchical") lines.push(`lead: ${q(team.leadId)}`);
  lines.push("", "shared:", "  workspace:", "    docs:", "      system: TEAM.md", "", "members:");
  for (const id of team.people) lines.push(`  - id: ${q(id)}`, `    ref: ${q(personRef(id))}`);
  for (const id of team.children) lines.push(`  - id: ${q(id)}`, `    ref: ${q(teamRef(id))}`);
  return lines.join("\n") + "\n";
};

const agentManifest = (person) => {
  const lines = header("agent", person.id, person.summary);
  lines.push("", `runtime: ${RUNTIME}`, "", "workspace:", "  docs:", "    system: AGENTS.md");
  if (person.tools.length) {
    lines.push("", "environment:", "  mcp_servers:");
    for (const tool of person.tools) {
      lines.push(`    - name: ${q(tool.name)}`, "      transport: streamable_http", `      url: ${q(tool.url)}`);
    }
  }
  return lines.join("\n") + "\n";
};

const agentDoc = (model, person) => {
  const memberships = person.teamIds.length
    ? person.teamIds
        .map((id) => `- ${label(model, id)}${model.teams.get(id).leadId === person.id ? ", as lead" : ""}`)
        .join("\n")
    : `- Direct member of the society \`${model.root.id}\` (${model.root.name.replace(/\n+/g, " ")})`;
  const tools = person.tools.map((tool) => `- \`${tool.name}\`: ${tool.url}`).join("\n");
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
  const model = normalize(society);
  buildTree(model);
  placeRelations(model);
  const { root, teams, people } = model;
  const rootTeam = { ...root, mode: "swarm", leadId: null, summary: root.description, dynamics: "" };
  const files = {
    Spawnfile: teamManifest(
      rootTeam,
      true,
      (id) => `./agents/${id}`,
      (id) => `./teams/${id}`,
    ),
    "TEAM.md": teamDoc(model, rootTeam, true),
  };
  for (const team of teams.values()) {
    files[`teams/${team.id}/Spawnfile`] = teamManifest(
      team,
      false,
      (id) => `../../agents/${id}`,
      (id) => `../${id}`,
    );
    files[`teams/${team.id}/TEAM.md`] = teamDoc(model, team, false);
  }
  for (const person of people.values()) {
    files[`agents/${person.id}/Spawnfile`] = agentManifest(person);
    files[`agents/${person.id}/AGENTS.md`] = agentDoc(model, person);
  }
  return files;
};
