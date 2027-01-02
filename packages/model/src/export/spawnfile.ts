import { effectiveConnections, scopes } from "../project/access.ts";
import { cityEnvironment } from "../project/city-environment.ts";
import { validTrip } from "../project/model-schema.ts";
import { agentSource, teamDirectory, worldFiles, yamlText } from "../project/project-config.ts";
import type { MemoryBinding, Network, Person, ProjectFiles, Society, Trip } from "../project/schema.ts";
import { filterArchive, filterTar } from "../project/tool-wiring.ts";
import { composedMembers, withComposedWorld } from "./composed-world.ts";
import { occupiedView } from "./occupied-view.ts";
import { addScriptedHarness } from "./scripted-export.ts";
import { civicOrderDoc, civicRoleDoc, civicsBundle, civicsTar, wireRulebook } from "../civics/civics-spawnfile.ts";
import { civicSimfile } from "../civics/civics-simfile.ts";
import { gitResourceYaml, repoHarnessDoc, repoMcpConnections } from "./git-resources.ts";
import { groupMeetingSchema } from "../project/group-meeting-schema.ts";
import { exportPayload, loadPayload } from "#export-payload";
import { expandInnerMinds, relativeTeamRef } from "./inner-mind-export.ts";
import { agentDoc, teamDoc, withSection } from "./spawnfile-docs.ts";
import type { ExportModel, ExportPerson, ExportRelation, ExportRoot, ExportTeam } from "./spawnfile-model.ts";
export type { ExportModel, ExportPerson, ExportRelation, ExportRoot, ExportTeam } from "./spawnfile-model.ts";
export {
  hasInnerMindExport, INNER_COUNCIL_HELD_BACK, INNER_COUNCIL_STREAK, innerCouncilProtocolDoc,
  innerCouncilRoomId, innerLifeMemoryId, innerMindTeamId, innerPartAgentId, shadowVaultMemoryId,
} from "./inner-mind-export.ts";

// Adds the browser preview session to the compiled files. The street skins supply it from their
// geometry (liveSessionFiles in @noopolis/builder/live); it may rewrite the Simfile.
export type LiveSessionFiles = (project: Society, files: ProjectFiles) => Record<string, string>;

type Loose = Record<string, unknown>;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/;
const MODES = new Set(["hierarchical", "swarm"]);

export class SpawnfileExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SpawnfileExportError";
  }
}

const fail: (message: string) => never = (message) => {
  throw new SpawnfileExportError(`Spawnfile export failed: ${message}`);
};

const isRecord = (value: unknown): value is Loose => typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown, where: string, { required = false } = {}): string => {
  if (value === undefined || value === null) value = "";
  if (typeof value !== "string") return fail(`${where} must be a string.`);
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(value)) {
    fail(`${where} contains an invalid Unicode character.`);
  }
  // eslint-disable-next-line no-control-regex -- the check exists to reject control characters
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)) {
    fail(`${where} contains a control character.`);
  }
  const clean = value.replace(/\r\n?/g, "\n").trim();
  if (required && clean === "") fail(`${where} must not be empty.`);
  return clean;
};

// Manifest strings may be expanded as ${VAR} by a conforming compiler.
const manifestText = (value: unknown, where: string): string => {
  const clean = text(value, where).replace(/\s+/g, " ");
  if (clean.includes("${")) fail(`${where} must not contain "\${" because Spawnfile reads it as a variable.`);
  return clean;
};

const list = (value: unknown, where: string): unknown[] => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return fail(`${where} must be an array.`);
  return value;
};

const checkId = (value: unknown, where: string): string => {
  if (typeof value !== "string" || !ID_PATTERN.test(value)) {
    return fail(
      `${where} must be 1-64 letters, digits or hyphens, starting with a letter or digit (got ${JSON.stringify(value)}).`,
    );
  }
  return value;
};

// JSON strings are valid YAML 1.2 double-quoted scalars and escape everything.
export const q = (value: unknown): string => JSON.stringify(value);

const header = (kind: string, name: string, description: string) => [
  `spawnfile_version: "0.1"`,
  `kind: ${kind}`,
  `name: ${q(name)}`,
  ...(description ? [`description: ${q(description)}`] : []),
];

const normalize = (society: Society): ExportModel => {
  if (!isRecord(society)) fail("society must be an object.");
  const root: ExportRoot = {
    prompt: society.prompt,
    networks: society.networks,
    memory: society.memory,
    resources: society.resources,
    id: checkId(society.id, "society.id"),
    name: text(society.name, "society.name") || society.id,
    description: manifestText(society.description, "society.description"),
    people: [],
    children: [],
    relations: [],
  };
  const taken = new Map([[root.id.toLowerCase(), "the society"]]);
  const claim = (id: string, owner: string) => {
    const prior = taken.get(id.toLowerCase());
    if (prior)
      fail(
        `ID ${q(id)} of ${owner} collides with ${prior}. IDs must be unique (case-insensitive) across the society, teams and agents.`,
      );
    taken.set(id.toLowerCase(), owner);
  };

  const teams = new Map<string, ExportTeam>();
  list(society.teams, "society.teams").forEach((raw, index) => {
    const where = `team #${index + 1}`;
    if (!isRecord(raw)) return fail(`${where} must be an object.`);
    const id = checkId(raw.id, `${where}.id`);
    claim(id, `team ${q(id)}`);
    const at = `team ${q(id)}`;
    const mode = raw.mode;
    if (typeof mode !== "string" || !MODES.has(mode)) return fail(`${at}.mode must be "hierarchical" or "swarm".`);
    const parentId = raw.parentId === undefined || raw.parentId === null ? null : checkId(raw.parentId, `${at}.parentId`);
    const leadId = raw.leadId === undefined || raw.leadId === null ? null : checkId(raw.leadId, `${at}.leadId`);
    const external = raw.external === undefined ? undefined : list(raw.external, `${at}.external`).map((memberId, i) => checkId(memberId, `${at}.external[${i}]`));
    const linkedTeams = raw.linkedTeams === undefined ? undefined : list(raw.linkedTeams, `${at}.linkedTeams`).map((memberId, i) => checkId(memberId, `${at}.linkedTeams[${i}]`));
    const meets = raw.meets === undefined ? undefined : groupMeetingSchema.safeParse(raw.meets).data;
    teams.set(id, {
      prompt: raw.prompt as string | undefined,
      networks: raw.networks as Network[] | undefined,
      memory: raw.memory as MemoryBinding[] | undefined,
      resources: raw.resources as ExportTeam["resources"],
      id,
      parentId,
      mode,
      leadId,
      ...(external !== undefined ? { external } : {}),
      ...(linkedTeams?.length ? { linkedTeams } : {}),
      name: text(raw.name, `${at}.name`, { required: true }),
      description: text(raw.description, `${at}.description`),
      summary: manifestText(raw.description, `${at}.description`),
      dynamics: text(raw.dynamics, `${at}.dynamics`),
      ...(meets && { meets }),
      people: [],
      children: [],
      relations: [],
    });
  });

  const people = new Map<string, ExportPerson>();
  list(society.people, "society.people").forEach((input, index) => {
    const where = `agent #${index + 1}`;
    if (!isRecord(input)) return fail(`${where} must be an object.`);
    const raw = input as Person;
    const id = checkId(raw.id, `${where}.id`);
    claim(id, `agent ${q(id)}`);
    const at = `agent ${q(id)}`;
    const teamIds = list(raw.teamIds, `${at}.teamIds`).map((teamId, i) => checkId(teamId, `${at}.teamIds[${i}]`));
    teamIds.forEach((teamId, i) => {
      if (!teams.has(teamId)) fail(`${at}.teamIds references unknown team ${q(teamId)}.`);
      if (teamIds.indexOf(teamId) !== i) fail(`${at}.teamIds lists team ${q(teamId)} twice.`);
    });
    const scopeNodes = scopes(society, raw);
    const baseTools = effectiveConnections(society, raw);
    const repoTools = repoMcpConnections(scopeNodes.flatMap((group) => group.resources || []))
      .filter((c) => !baseTools.some((b) => b.name === c.name));
    people.set(id, {
      id,
      teamIds,
      resources: raw.resources,
      name: text(raw.name, `${at}.name`, { required: true }),
      role: text(raw.role, `${at}.role`),
      summary: manifestText(raw.role, `${at}.role`),
      traits: Array.isArray(raw.traits) ? raw.traits.map((v) => text(v, "trait")) : [],
      story: text(raw.story, `${at}.story`),
      goal: text(raw.goal, `${at}.goal`),
      instructions: text(raw.instructions, `${at}.instructions`),
      trips: list(raw.trips, `${at}.trips`).map((trip) => {
        if (!validTrip(trip as Loose)) fail(`${at} has an invalid journey.`);
        return trip as Trip;
      }),
      tools: [...baseTools, ...repoTools],
      toolNotes: [
        ...new Set(
          scopeNodes.flatMap((group) =>
            (group.toolsets || []).filter((a) => a.notes?.trim()).map((a) => a.notes as string),
          ),
        ),
      ].join("\n\n"),
      runtime: raw.runtime,
      ...(raw.civicRole === undefined ? {} : { civicRole: raw.civicRole }),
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
  const civicRoles = new Map([...people.values()].map((person) => [person.id, civicRoleDoc(society, person)]));
  const civic = { home: society.rootGroupId ?? root.id, order: civicOrderDoc(society), roles: civicRoles };
  return { root, teams, people, relations: society.relations, civic };
};

const teamAt = (teams: Map<string, ExportTeam>, id: string): ExportTeam => teams.get(id) as ExportTeam;

const buildTree = (model: ExportModel): void => {
  const { root, teams, people } = model;
  for (const team of teams.values()) {
    if (team.parentId === null) root.children.push(team.id);
    else if (!teams.has(team.parentId))
      fail(`team ${q(team.id)}.parentId references unknown team ${q(team.parentId)}.`);
    else teamAt(teams, team.parentId).children.push(team.id);
  }
  for (const team of teams.values()) {
    const seen = new Set([team.id]);
    for (let cursor: string | null = team.parentId; cursor !== null; cursor = teamAt(teams, cursor).parentId) {
      if (seen.has(cursor)) fail(`team ${q(team.id)} is part of a parent cycle; teams must form a tree.`);
      seen.add(cursor);
    }
  }
  for (const person of people.values()) {
    if (person.teamIds.length === 0) root.people.push(person.id);
    for (const teamId of person.teamIds) teamAt(teams, teamId).people.push(person.id);
  }
  if (root.people.length + root.children.length === 0) fail("the society has no agents or teams to export.");
  for (const team of teams.values()) {
    const at = `team ${q(team.id)}`;
    const teamMembers = [...team.children, ...(team.linkedTeams ?? [])];
    if (team.people.length + teamMembers.length === 0)
      fail(`${at} is empty. Add an agent or a subgroup before exporting.`);
    if (team.mode === "swarm" && team.leadId !== null) fail(`${at} is a swarm and must not have a lead.`);
    if (team.mode === "hierarchical") {
      if (team.leadId === null) fail(`${at} is hierarchical and needs a lead.`);
      if (!team.people.includes(team.leadId) && !teamMembers.includes(team.leadId)) {
        fail(`${at}.leadId ${q(team.leadId)} is not a direct member or sub-team of that team.`);
      }
    }
    for (const memberId of team.external ?? []) {
      if (!team.people.includes(memberId) && !teamMembers.includes(memberId)) {
        fail(`${at}.external member ${q(memberId)} is not a direct member or sub-team of that team.`);
      }
    }
  }
};

// Ancestor chain from a scope up to the root; null is the root scope.
const chain = (teams: Map<string, ExportTeam>, teamId: string): (string | null)[] => {
  const out: (string | null)[] = [];
  for (let cursor: string | null = teamId; cursor !== null; cursor = teamAt(teams, cursor).parentId) out.push(cursor);
  out.push(null);
  return out;
};

const placeRelations = (model: ExportModel): void => {
  const { root, teams, people } = model;
  const seen = new Set<string>();
  list(model.relations, "society.relations").forEach((raw, index) => {
    const where = `relation #${index + 1}`;
    if (!isRecord(raw)) return fail(`${where} must be an object.`);
    const id = checkId(raw.id, `${where}.id`);
    const at = `relation ${q(id)}`;
    if (seen.has(id.toLowerCase())) fail(`${at} is defined twice.`);
    seen.add(id.toLowerCase());
    const from = checkId(raw.from, `${at}.from`);
    const to = checkId(raw.to, `${at}.to`);
    const chainsFor = (endpoint: string): (string | null)[][] => {
      const person = people.get(endpoint);
      if (person) {
        const ids = person.teamIds;
        return ids.length ? ids.map((teamId) => chain(teams, teamId)) : [[null]];
      }
      if (teams.has(endpoint)) return [chain(teams, endpoint)];
      return fail(`${at} points to unknown agent or team ${q(endpoint)}.`);
    };
    const fromChains = chainsFor(from);
    const toChains = chainsFor(to);
    if (from === to) fail(`${at} connects ${q(from)} to itself.`);
    const relation: ExportRelation = {
      id,
      from,
      to,
      type: text(raw.type, `${at}.type`, { required: true }).replace(/\s+/g, " "),
      note: text(raw.note, `${at}.note`),
      ...(typeof raw.strength === "number" ? { strength: raw.strength } : {}),
    };
    // Place it in the deepest team that can see both ends.
    const found = new Map<string | null, number>();
    for (const a of fromChains)
      for (const b of toChains) {
        const scope = a.find((s) => b.includes(s)) ?? null;
        found.set(scope, a.length - a.indexOf(scope));
      }
    const depth = Math.max(...found.values());
    for (const [scope, d] of found)
      if (d === depth) (scope === null ? root : teamAt(teams, scope)).relations.push(relation);
    for (const end of [from, to]) people.get(end)?.relations.push(relation);
  });
};

const teamManifest = (team: ExportTeam, personRef: (id: string) => string, teamRef: (id: string) => string, linkedRef: (id: string) => string): string => {
  const lines = header("team", team.id, team.summary);
  lines.push("", `mode: ${team.mode}`);
  if (team.mode === "hierarchical") lines.push(`lead: ${q(team.leadId)}`);
  if (team.external !== undefined) lines.push(`external: [${team.external.map(q).join(", ")}]`);
  lines.push("", "shared:", "  workspace:", "    docs:", "      system: TEAM.md");
  const resourceLines = gitResourceYaml(team.resources);
  if (resourceLines.length) lines.push(...resourceLines);
  lines.push("", "members:");
  for (const id of team.people) lines.push(`  - id: ${q(id)}`, `    ref: ${q(personRef(id))}`);
  for (const id of team.children) lines.push(`  - id: ${q(id)}`, `    ref: ${q(teamRef(id))}`);
  for (const id of team.linkedTeams ?? []) lines.push(`  - id: ${q(id)}`, `    ref: ${q(linkedRef(id))}`);
  if (team.networks?.length) lines.push("", yamlText({ networks: team.networks }).trimEnd());
  if (team.memory?.length) lines.push("", yamlText({ memory: team.memory }).trimEnd());
  return lines.join("\n") + "\n";
};

/** Resolves once the files an export copies as they are can be written. In Node they always can. */
export const loadExportPayload = async (): Promise<void> => { await loadPayload(); };

// Compiles a design's people as one Spawnfile organization: team and agent sources, documents, the Simfile and the
// Moltnet receiver, plus the preview session that liveSession adds. simfile, when given, is the root world to keep.
// project-export.ts decides who is seated: every person for the browser, LLM agents for the deployable project.
export const compileOrganization = (design: Society, liveSession?: LiveSessionFiles, simfile?: string, innerMinds = true): ProjectFiles => {
  // The world keeps every group as a place; the organization holds only the groups someone is in.
  const occupied = Array.isArray(design.people) && Array.isArray(design.teams) && Array.isArray(design.relations) ? occupiedView(design) : design;
  if (occupied.people?.length === 0 && (occupied.worldFiles?.Simfile || cityEnvironment(occupied))) {
    const files = worldFiles(design);
    if (!occupied.follows?.length) delete files.Moltnet;
    return { ...files, ...liveSession?.(design, files) };
  }
  const physicalIds = Array.isArray(occupied.people) ? occupied.people.map((person) => person.id) : [];
  const { society, protocols } = innerMinds ? expandInnerMinds(occupied) : { society: occupied, protocols: new Map<string, string>() };
  const model = normalize(society);
  buildTree(model);
  placeRelations(model);
  const { root, teams, people } = model, ready = exportPayload();
  const rootTeam: ExportTeam = { ...root, parentId: null, mode: "swarm", leadId: null, summary: root.description, dynamics: "" };
  // An organization brings no world of its own, unless it carries one: a Simfile or a news replay's briefing.
  const ownWorld = !society.rootGroupId || !!society.worldFiles?.Simfile || !!society.newsReplay;
  const files: ProjectFiles = ownWorld ? worldFiles(design) : {};
  if (typeof files.Simfile === "string") files.Simfile = simfile ?? civicSimfile(files.Simfile, design);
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
      (id) => relativeTeamRef(path, teamDirectory(society, id)),
    );
    const baseDoc = team.prompt === undefined ? teamDoc(model, team, isSociety)
      : withSection(team.prompt, "Civic order", team.id === model.civic.home ? model.civic.order : "");
    files[prefix + "TEAM.md"] = withSection(baseDoc, "Repository harness", repoHarnessDoc(team.resources));
  }
  for (const person of people.values()) {
    const path = "agents/" + person.id + "/";
    let civic = false;
    const { source, filter } = agentSource(person, (manifest) => { civic = wireRulebook(society, person, manifest); });
    files[path + "Spawnfile"] = source;
    if (filter && ready && !files[filterTar]) files[filterTar] = filterArchive(ready.filter);
    if (civic && !files[civicsTar]) files[civicsTar] = civicsBundle(society);
    const baseAgentDoc = person.prompt === undefined ? agentDoc(model, person)
      : withSection(person.prompt, "Civic role", model.civic.roles.get(person.id) ?? "");
    const protocol = protocols.get(person.id);
    files[path + "AGENTS.md"] = protocol ? withSection(baseAgentDoc, "Inner Council Protocol", protocol) : baseAgentDoc;
    if (person.soul !== undefined) files[path + "SOUL.md"] = person.soul;
    if (person.seed) files[path + "MEMORY.md"] = person.seed;
    if (person.toolNotes) files[path + "TOOLS.md"] = person.toolNotes;
  }
  addScriptedHarness(files, society, teams, teams.get(society.rootGroupId ?? "") || rootTeam);
  if (liveSession) Object.assign(files, liveSession(design, files));
  return withComposedWorld(files, society, composedMembers(physicalIds, teams, society.rootGroupId));
};
export function promptPreview(s: Society, id: string): string {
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
