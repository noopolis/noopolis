// Portable kernel, replay adapter and evidence map for a Noopolis export. Nothing here names an
// absolute path: the Simfile and Spawnfile come from prepareComposedProject, the people and the
// terminal tick from run-meta.json beside this file, and the simfile package from the CLI that loaded us.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { probeBytes, terminalStateBytes } from "./world/evidence.mjs";
import { createWorldSurfaceDefinition } from "./world/surface.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export const projectRoot = path.resolve(here, "..");
export const worldInstanceId = "noopolis-world";

const DEFAULT_TERMINAL_TICK = 5760;
const isSimfilePackage = (dir) => {
  try { return JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")).name === "simfile"; }
  catch { return false; }
};
const findSimfileRoot = () => {
  const starts = [process.env.SIMFILE_PACKAGE_ROOT, process.argv[1]].filter(Boolean);
  for (const start of starts) {
    let dir;
    try { dir = realpathSync(start); } catch { continue; }
    for (let depth = 0; depth < 8; depth += 1) {
      if (isSimfilePackage(dir)) return dir;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return undefined;
};

/** The simfile package this project runs under: the one named by SIMFILE_PACKAGE_ROOT, else the CLI that started the run. */
export const simfileRoot = findSimfileRoot();
const SUBPATHS = {
  compose: "dist/compose/index.js",
  dynamics: "dist/dynamics/index.js",
  schema: "dist/schema/index.js",
  world: "dist/world/index.js",
  "world-artifact": "dist/world-artifact/index.js",
  "world-surface": "dist/world-surface/index.js",
};
export const simfileModule = async (name) => {
  if (simfileRoot === undefined) return import(`simfile/${name}`);
  return import(pathToFileURL(path.join(simfileRoot, SUBPATHS[name])).href);
};

const { loadDynamicsSession } = await simfileModule("dynamics");
const { parseSimfileSource, worldAccess } = await simfileModule("schema");
const { captureWorldCheckpoint, createWorldServiceContract } = await simfileModule("world-artifact");
const { composeWorldRuntimeInput, createWorldRuntime } = await simfileModule("world");
const { parseWorldSurfaceDefinition } = await simfileModule("world-surface");

/** The people and tick budget of this export, from composed/run-meta.json or live-session.json. */
export const readRunMeta = async (root = projectRoot) => {
  const meta = JSON.parse(await readFile(path.join(root, "composed", "run-meta.json"), "utf8"));
  const participants = (Array.isArray(meta.participants) ? meta.participants : []).filter((entry) =>
    typeof entry?.actor === "string" && typeof entry?.member === "string");
  let terminalTick = Number.isSafeInteger(meta.terminalTick) && meta.terminalTick > 0 ? meta.terminalTick : undefined;
  if (terminalTick === undefined && existsSync(path.join(root, "live-session.json"))) {
    const session = JSON.parse(await readFile(path.join(root, "live-session.json"), "utf8"));
    if (Number.isSafeInteger(session.ticks) && session.ticks > 0) terminalTick = session.ticks;
  }
  if (participants.length === 0) throw new TypeError("noopolis world has no participants in run-meta.json");
  return Object.freeze({ participants: Object.freeze(participants), terminalTick: terminalTick ?? DEFAULT_TERMINAL_TICK });
};

export const serviceContract = createWorldServiceContract({
  adapters: { json: "WorldJsonServer", mcp: "WorldMcpProtocolServer" },
  capability_manifest: "simfile.capability-manifest.v1",
  dynamics_provider: "simfile.dynamics-provider.v1",
  handler: "WorldRequestHandler",
  operations: ["status"],
  spawnfile_receipts: ["spawnfile.target-resource.receipt.v1"],
  world_act_request: "simfile.world-act-request.v1",
  world_bindings: "simfile.world-bindings.v1",
  world_checkpoint: "simfile.world-checkpoint.v1",
  world_runtime: "WorldRuntime",
  world_surface: "simfile.world-surface.v1",
});

// A participant is the Simfile actor id; its principal is the compiled organization's canonical member id.
const principalResolver = (participants) => Object.freeze({
  resolveParticipant: (principal) => participants.find((entry) => principal === `agent:${entry.member}`)?.actor,
  resolvePrincipal: (actor) => {
    const entry = participants.find((candidate) => candidate.actor === actor);
    return entry === undefined ? undefined : `agent:${entry.member}`;
  },
});

export const loadKernel = async (simfilePath, runId, seed, participants) => {
  const parsed = parseSimfileSource(await readFile(simfilePath, "utf8"), { path: simfilePath });
  const world = worldAccess(parsed.simfile);
  if (world === undefined) throw new TypeError("noopolis world declaration is missing");
  const session = await loadDynamicsSession(parsed.simfile, { seed, simfilePath });
  if (session === undefined) throw new TypeError("noopolis world dynamics declaration is missing");
  const runtimeInput = composeWorldRuntimeInput({
    principalResolver: principalResolver(participants), runId, session,
    surfaceRegistry: parseWorldSurfaceDefinition(createWorldSurfaceDefinition(participants.map((entry) => entry.actor))),
    world, worldInstanceId,
  });
  return { checkpoint: captureWorldCheckpoint(createWorldRuntime(runtimeInput)),
    parsed, runtimeInput, session, world };
};

export const replayAdapter = (input) => Object.freeze({
  async restore(rawCheckpoint) {
    // The recorded checkpoint omits the ledger secret (see evidence.mjs), so it is not a full world checkpoint:
    // replay restores the dynamics, which the session validates itself.
    const kernel = await loadKernel(input.simfile_path, input.run_id, input.seed, input.participants);
    kernel.session.restore(rawCheckpoint.dynamics);
    return Object.freeze({ session: kernel.session });
  },
  async inject() {
    throw new TypeError("noopolis world replay accepts no recorded actions");
  },
  async finish(state) {
    const remaining = input.terminal_tick - state.session.nextTick;
    if (!Number.isSafeInteger(remaining) || remaining < 0) {
      throw new TypeError("noopolis world replay starts beyond its terminal tick");
    }
    for (let step = 0; step < remaining; step += 1) state.session.step();
    if (state.session.nextTick !== input.terminal_tick) {
      throw new TypeError("noopolis world replay missed its terminal tick");
    }
    return Object.freeze({
      probe: probeBytes(input.run_id, input.terminal_tick),
      terminal_state: terminalStateBytes(state.session.snapshot()),
      terminal_tick: input.terminal_tick,
    });
  },
});

export const evidenceArtifacts = Object.freeze([
  { path: "actions/accepted.json", role: "accepted-action", source: "actions/accepted-strategic-actions.json" },
  { path: "actions/results.jsonl", role: "action-result", source: "actions/results.jsonl" },
  { path: "identity/principals.json", role: "identity", source: "projections/principals.json" },
  { path: "probes/lifecycle-replay.json", role: "probe", source: "projections/lifecycle-replay-probe.json" },
  { path: "replay/accepted-actions.jsonl", role: "accepted-action", source: "actions/replay-accepted-actions.jsonl" },
  { path: "replay/expected.json", role: "terminal", source: "projections/replay-expected.json" },
  { path: "replay/initial-checkpoint.json", role: "world-checkpoint", source: "checkpoints/initial.json" },
  { path: "replay/terminal-checkpoint.json", role: "world-checkpoint", source: "checkpoints/terminal.json" },
  { path: "world/frames.jsonl", role: "world-frame", source: "projections/frames.jsonl" },
  { path: "world/terminal-state.json", role: "provenance", source: "projections/terminal-state.json" },
]);
