// @ts-check
// Runs from the checks folder of an extracted Noopolis project.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
// @ts-expect-error The bundled support file exists only beside this file in an exported project.
import bundled from "./wiring-support.cjs";
// @ts-expect-error native.mjs is native-checks.mjs, copied beside this file in an exported project.
import * as nativeChecks from "./native.mjs";

/**
 * @typedef {{ simfile_version?: string, clock?: unknown, access?: Record<string, unknown>,
 *   actors?: Record<string, unknown>, world?: { grants?: unknown },
 *   places?: Record<string, unknown>, presence?: Record<string, string>,
 *   routes?: Record<string, { from: string, to: string, travel_ticks: number }>,
 *   spawnfile?: string }} ParsedWorld
 * @typedef {{ parse: typeof import("yaml").parse, effectiveConnections: typeof import("../src/core/access.js").effectiveConnections,
 *   simfileAgentIds: (world: { actors?: Record<string, unknown>, world?: Record<string, unknown> }) => string[],
 *   upgradeSimfileWorld: <T extends Record<string, unknown>>(world: T) => T,
 *   simulationSource: typeof import("../src/core/project-config.js").simulationSource,
 *   teamDirectory: typeof import("../src/core/project-config.js").teamDirectory,
 *   parseProjectWorld: (files: Readonly<Record<string, unknown>>, worldPath?: string) => { world: ParsedWorld, sidecars: Record<string, string> },
 *   referencedWorldFiles: (source: string) => string[],
 *   worldDirectoryPrefix: (worldPath: string) => string, stripComposedWorld: (source: string) => string,
 *   readDesign: (input: unknown) => ReturnType<typeof JSON.parse> }} Support
 * @typedef {{ id: string, mode?: string, leadId?: string, parentId?: string | null, networks?: unknown[] }} Group
 * @typedef {{ id: string, ref: string }} Member
 */
const support = /** @type {Support} */ (bundled);
const { native } = /** @type {typeof import("./native-checks.mjs")} */ (nativeChecks);

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const { parse, effectiveConnections, simfileAgentIds, upgradeSimfileWorld, simulationSource, teamDirectory, parseProjectWorld, referencedWorldFiles, worldDirectoryPrefix, stripComposedWorld, readDesign } = support;
// The same reader the editor and the CLI use: a compact design opens with its v1 defaults filled in.
const society = readDesign(readFileSync(path.join(root, "noopolis.json"), "utf8"));
// A simulation whose people are mostly mechanical deploys only its LLM agents at the root; live-session.json names
// the organization that seats everyone (preview/organization/Spawnfile), and that one matches the whole design.
const session = existsSync(path.join(root, "live-session.json")) ? JSON.parse(readFileSync(path.join(root, "live-session.json"), "utf8")) : {};
const seated = typeof session.organization === "string" ? path.join(root, path.dirname(session.organization)) : root;
const groups = society.rootGroupId ? society.teams : [society, ...society.teams];
/** @param {Group} group */
const groupPath = (group) => group === society ? seated : path.join(seated, teamDirectory(society, group.id));
/** @param {string} id */
const agentPath = (id) => path.join(seated, "agents", id);
/** @param {unknown} runtime */
const runtimeName = (runtime) => typeof runtime === "object" && runtime && "name" in runtime ? runtime.name : runtime;
/** @param {Iterable<string>} values */
const sorted = (values) => [...values].sort();

/** @param {string} base @param {unknown} ref */
function inside(base, ref) {
  assert.ok(typeof ref === "string", "Expected a project reference");
  assert.ok(ref.length && !path.isAbsolute(ref), "Expected a relative project reference");
  const file = realpathSync(path.resolve(base, ref));
  const relative = path.relative(root, file);
  assert.ok(relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative),
    "Reference leaves this project: " + ref);
  return file;
}

/** @param {string} base @param {string} name */
function readYaml(base, name) {
  return parse(readFileSync(inside(base, name), "utf8"));
}

/** @param {string} base @param {Record<string, unknown>} docs */
function checkDocs(base, docs) {
  for (const ref of Object.values(docs)) {
    if (typeof ref === "object" && ref !== null) checkDocs(base, /** @type {Record<string, unknown>} */ (ref));
    else assert.ok(statSync(inside(base, ref)).isFile(), "Missing document " + ref);
  }
}

test("Every team contains its designed members and every shared agent resolves to one source", () => {
  for (const group of groups) {
    const dir = groupPath(group);
    const native = readYaml(dir, "Spawnfile");
    assert.equal(native.kind, "team", group.id);
    assert.equal(native.name, group.id);
    assert.equal(native.mode, group === society ? "swarm" : group.mode);
    if (native.mode === "hierarchical") assert.equal(native.lead, group.leadId);
    assert.ok(native.shared?.workspace?.docs?.system, "Missing team instructions for " + group.id);
    checkDocs(dir, native.shared.workspace.docs);
    const expected = new Map();
    for (const child of society.teams)
      if ((child.parentId ?? null) === (group === society ? null : group.id)) expected.set(child.id, groupPath(child));
    for (const person of society.people) {
      const memberships = person.teamIds || [];
      if (group === society ? !memberships.length : memberships.includes(group.id)) expected.set(person.id, agentPath(person.id));
    }
    assert.deepEqual(sorted(native.members.map((/** @type {Member} */ m) => m.id)), sorted(expected.keys()), "Member list for " + group.id);
    for (const { id, ref } of native.members)
      assert.equal(inside(dir, ref), realpathSync(expected.get(id)), "Member source for " + id);
  }
});

test("Each agent has its configured runtime, documents, schedule, memory and exact MCP grants", () => {
  for (const person of society.people) {
    const dir = agentPath(person.id);
    const agent = readYaml(dir, "Spawnfile");
    assert.equal(agent.kind, "agent", person.id);
    assert.equal(agent.name, person.id);
    // A seated organization binds each mechanical NPC to the browser runtime; an LLM agent with none runs on Daimon.
    const mechanical = seated !== root && person.mind?.body !== "llm";
    assert.deepEqual(agent.runtime, mechanical ? "mechanical" : person.runtime || "daimon", "Runtime for " + person.id);
    assert.deepEqual(agent.schedule, person.schedule, "Schedule for " + person.id);
    assert.deepEqual(agent.memory || [], person.memory || [], "Memory for " + person.id);
    assert.deepEqual(agent.execution, person.execution, "Execution settings for " + person.id);
    assert.ok(agent.workspace?.docs?.system, "Missing agent instructions for " + person.id);
    checkDocs(dir, agent.workspace.docs);
    const grants = effectiveConnections(society, person);
    const servers = agent.environment?.mcp_servers || [];
    assert.deepEqual(sorted(servers.map((/** @type {{ name: string }} */ s) => s.name)), sorted(grants.map((s) => s.name)), "Tool servers for " + person.id);
    const runtime = agent.runtime.name || agent.runtime;
    for (const grant of grants) {
      const server = servers.find((/** @type {{ name: string }} */ entry) => entry.name === grant.name);
      const label = person.id + " / " + grant.name;
      if (grant.tools?.length && ["openclaw", "picoclaw"].includes(runtime)) {
        assert.equal(server.transport, "stdio", label);
        assert.equal(server.command, "node", label);
        assert.equal(server.args.length, 2, label);
        assert.equal(server.args[0], "${workspace}/.noopolis-tools/tool-access.cjs", label);
        assert.deepEqual(server.tools, grant.tools, label);
        assert.deepEqual(JSON.parse(server.args[1]), grant, "Forwarded tool permissions for " + label);
        const filter = agent.workspace.resources.find((/** @type {{ mount: string }} */ r) => r.mount === "./.noopolis-tools");
        assert.equal(filter?.mode, "readonly", label);
        assert.ok(statSync(inside(dir, filter.source)).isFile(), "Missing tool filter for " + label);
      } else {
        assert.deepEqual(server, grant, label);
      }
    }
  }
});

/** @type {Map<string, { tools: string[], disabled: Set<string> }>} */
const filters = new Map();
for (const person of society.people) {
  const runtime = person.runtime?.name || person.runtime || "daimon";
  if (!["openclaw", "picoclaw"].includes(runtime)) continue;
  for (const grant of effectiveConnections(society, person)) {
    if (!grant.tools?.length) continue;
    const tools = sorted(grant.tools);
    const key = JSON.stringify(tools);
    const filter = filters.get(key) || { tools, disabled: new Set() };
    for (const tool of person.disabledTools?.[grant.name] || []) filter.disabled.add(tool);
    filters.set(key, filter);
  }
}
if (filters.size) test("The packaged MCP filter forwards allowed calls and blocks excluded tools", async () => {
  const { probeToolFilter } = await import("./tool-probe.mjs");
  const archive = inside(seated, "infrastructure/tool-access.tar");
  for (const { tools, disabled } of filters.values()) await probeToolFilter(archive, tools, [...disabled]);
});

test("Room members and agent subscriptions refer to declared Moltnet rooms", () => {
  /** @type {Map<string, Set<string>>} */
  const rooms = new Map();
  for (const group of groups) {
    const team = readYaml(groupPath(group), "Spawnfile");
    assert.deepEqual(team.networks || [], group.networks || [], "Networks for " + group.id);
    const slots = new Set(team.members.map((/** @type {Member} */ m) => m.id));
    for (const network of (team.networks || []).filter((/** @type {{ provider: string }} */ n) => n.provider === "moltnet")) {
      const declared = rooms.get(network.id) ?? new Set();
      rooms.set(network.id, declared);
      for (const room of network.rooms || []) {
        declared.add(room.id);
        for (const member of room.members || []) assert.ok(slots.has(member), "Unknown room member " + member + " in " + room.id);
      }
    }
  }
  for (const person of society.people) {
    const { surfaces } = readYaml(agentPath(person.id), "Spawnfile");
    assert.deepEqual(surfaces, person.surfaces, "Communication surfaces for " + person.id);
    for (const link of surfaces?.moltnet || []) {
      assert.ok(rooms.has(link.network), "Unknown network " + link.network + " for " + person.id);
      for (const room of Object.keys(link.rooms || {}))
        assert.ok(rooms.get(link.network)?.has(room), "Unknown room " + link.network + "/" + room);
    }
  }
});

/** @type {Set<string>} */
const worldFiles = new Set(Object.keys(society.worldFiles || {}).filter((name) => path.basename(name) === "Simfile"));
if (!society.rootGroupId) worldFiles.add("Simfile");

/** @param {string} base @param {unknown} ref @returns {string} */
function manifestPath(base, ref) {
  const start = inside(base, ref);
  return statSync(start).isDirectory() ? inside(start, "Spawnfile") : start;
}

/** @param {string} base @param {unknown} ref */
function linkedAgents(base, ref) {
  /** @type {Set<string>} */
  const agents = new Set(), visited = new Set();
  const pending = [manifestPath(base, ref)];
  for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
    if (visited.has(file)) continue;
    visited.add(file);
    const member = parse(readFileSync(file, "utf8"));
    if (member.kind === "agent") agents.add(member.name);
    else {
      assert.equal(member.kind, "team", "World reference must resolve to a Spawnfile");
      for (const child of member.members) pending.push(manifestPath(path.dirname(file), child.ref));
    }
  }
  return agents;
}

/** @param {string} name @param {boolean} [authored] leave out the composed-run blocks the export appends */
function readWorld(name, authored = false) {
  const file = inside(root, name);
  const full = readFileSync(file, "utf8");
  const source = authored ? stripComposedWorld(full) : full;
  /** @type {Record<string, string>} */
  const files = { [name]: source };
  const prefix = worldDirectoryPrefix(name);
  const base = path.dirname(file);
  for (const ref of referencedWorldFiles(source)) {
    files[prefix + ref.slice(2)] = readFileSync(inside(base, ref), "utf8");
  }
  return parseProjectWorld(files, name).world;
}

for (const name of worldFiles) test(name + " binds its clock and world grants to the intended organization", () => {
  // The design is the world as authored; the composed run's actors are checked against the organization below.
  const world = readWorld(name, true);
  const designSource = society.worldFiles?.[name] !== undefined
    ? society.worldFiles[name]
    : simulationSource(society);
  /** @type {Record<string, string>} */
  const designFiles = society.worldFiles?.[name] !== undefined
    ? { ...society.worldFiles }
    : { [name]: designSource };
  const prefix = worldDirectoryPrefix(name);
  const base = path.dirname(inside(root, name));
  const designRaw = parse(designSource);
  if (designRaw && typeof designRaw === "object" && designRaw.data && typeof designRaw.data === "object") {
    for (const [section, entry] of Object.entries(designRaw.data)) {
      if (!entry || typeof entry !== "object" || typeof entry.path !== "string") continue;
      const rel = prefix + entry.path.slice(2);
      if (typeof designFiles[rel] === "string") continue;
      let text;
      try {
        text = readFileSync(inside(base, entry.path), "utf8");
      } catch {
        assert.fail("World " + section + " changed");
      }
      const actual = createHash("sha256").update(text).digest("hex");
      if (typeof entry.sha256 === "string" && actual !== entry.sha256) {
        assert.fail("World " + section + " changed");
      }
      designFiles[rel] = text;
    }
  }
  for (const ref of referencedWorldFiles(designSource)) {
    const rel = prefix + ref.slice(2);
    if (typeof designFiles[rel] !== "string") {
      designFiles[rel] = readFileSync(inside(base, ref), "utf8");
    }
  }
  const design = upgradeSimfileWorld(parseProjectWorld(designFiles, name).world);
  assert.equal(world.simfile_version, "0.2", "Simfile version");
  assert.equal(world.world?.grants, undefined, "Legacy world.grants present");
  assert.deepEqual(world.clock, design.clock, "Simulation clock");
  assert.deepEqual(world.access || {}, design.access || {}, "World access sets changed");
  assert.deepEqual(world.actors || {}, design.actors || {}, "World actors changed");
  for (const key of /** @type {const} */ (["places", "presence", "routes"]))
    assert.deepEqual(world[key] || {}, design[key] || {}, "World " + key + " changed");
  const places = new Set(Object.keys(world.places || {}));
  for (const [id, route] of Object.entries(world.routes || {})) {
    assert.ok(places.has(route.from) && places.has(route.to), "Unknown route endpoint for " + id);
    assert.ok(Number.isSafeInteger(route.travel_ticks) && route.travel_ticks > 0, "Invalid travel time for " + id);
  }
  for (const place of Object.values(world.presence || {})) assert.ok(places.has(place), "Unknown starting place " + place);
  // A world links the organization it was designed with, which deploys only the LLM agents next to a seated one.
  // A simulation of mechanical NPCs deploys none, so none of its worlds links one.
  if (seated === root || existsSync(path.join(root, "Spawnfile"))) assert.equal(world.spawnfile, design.spawnfile, "Linked organization changed");
  else assert.equal(world.spawnfile, undefined, "Linked organization changed");
  if (world.spawnfile !== undefined || seated !== root) {
    const agents = world.spawnfile !== undefined ? linkedAgents(path.dirname(inside(root, name)), world.spawnfile) : linkedAgents(seated, "Spawnfile");
    for (const id of simfileAgentIds(readWorld(name)))
      assert.ok(agents.has(id), "World grant refers to an unknown agent: " + id);
  }
});

if (worldFiles.size) test("The receiving Moltnet server has the designed network and follows", () => {
  const receiver = readYaml(seated, "Moltnet");
  assert.equal(receiver.network.id, society.id);
  assert.deepEqual(receiver.follows || [], society.follows || []);
  if (society.worldFiles?.["reader/follows.yaml"])
    assert.deepEqual(readYaml(root, "reader/follows.yaml").follows, receiver.follows);
});

if (process.argv.includes("--native")) {
  const scripted = society.people.filter((/** @type {{ runtime?: unknown }} */ p) => runtimeName(p.runtime) === "scripted-voice");
  const adapter = scripted.length ? ["--adapter", "./harness/adapter.mjs"] : [];
  // A simulation of mechanical NPCs deploys no organization: there is nothing for Spawnfile to accept.
  if (seated === root || existsSync(path.join(root, "Spawnfile"))) test("Spawnfile accepts the exported organization or each declared rehearsal unit", () => {
    const units = scripted.length && scripted.length === society.people.length
      ? JSON.parse(readFileSync(inside(root, "rehearsal.json"), "utf8")).units.map((/** @type {{ source: string }} */ unit) => unit.source) : ["."];
    assert.ok(units.length, "Missing compile units");
    for (const unit of units) native(root, "spawnfile", [...adapter, "validate", inside(root, unit)]);
  });
  if (worldFiles.size) test("Simfile checks each world against its actual Spawnfile compile report", (t) => {
    const temp = mkdtempSync(path.join(tmpdir(), "noopolis-checks-"));
    t.after(() => rmSync(temp, { recursive: true, force: true }));
    /** @type {Map<string, string>} */
    const reports = new Map();
    for (const name of worldFiles) {
      const world = readYaml(root, name);
      const args = ["validate", name];
      if (world.spawnfile !== undefined) {
        const source = manifestPath(path.dirname(inside(root, name)), world.spawnfile);
        if (!reports.has(source)) {
          const out = path.join(temp, String(reports.size + 1));
          native(root, "spawnfile", [...adapter, "compile", source, "--out", out]);
          reports.set(source, path.join(out, "spawnfile-report.json"));
        }
        args.push("--spawnfile-report", /** @type {string} */ (reports.get(source)));
      }
      native(root, "simfile", args);
    }
  });
}
