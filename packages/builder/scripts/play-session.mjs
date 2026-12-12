// @ts-check
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { deepStrictEqual } from "node:assert";
// @ts-expect-error engine.mjs exists only beside this file in an exported project.
import * as engine from "./engine.mjs";
import { pedestrianVerifier, terminalVerifier, verifyClearance } from "./verify-clearance.mjs";

/** @typedef {import("./verify-clearance.mjs").Sample} ClearanceSample */
/**
 * @typedef {ClearanceSample & { sim_time: string, transit: { agent: string }[], occupancy: Record<string, string[]>,
 *   variables: Record<string, number>, closedSections?: string[] }} TickSample
 * @typedef {{ sample: TickSample, frame: { weather?: Record<string, unknown> }, events: import("./verify-clearance.mjs").WorldEvent[],
 *   messages: { status: string }[], actions: unknown[], done: boolean }} Step
 * @typedef {{ tick: number, section: string, closed: boolean }} RoadChange
 * @typedef {{ settings: { ticks: number }, inputTape?: unknown[], seed: unknown, terminals?: Parameters<typeof terminalVerifier>[0],
 *   pedestrianClearance?: Parameters<typeof pedestrianVerifier>[0], bodySizes?: Parameters<typeof verifyClearance>[1],
 *   roadChanges?: RoadChange[], roadSections?: string[], places: Record<string, unknown> }} SessionInput
 * @typedef {{ step(): Step, sceneRecord?(): {path: string, chunks: string[]}[], organization?: { agentIds: string[] } }} Session
 */
const { createSession, sessionInput, recordedTick, referencedWorldFiles } = /** @type {{ createSession(input: SessionInput): Session,
  sessionInput(files: Record<string, string>): SessionInput, recordedTick(step: Step): string,
  referencedWorldFiles?: (source: string) => string[] }} */ (engine);

const root = fileURLToPath(new URL("../", import.meta.url));
/** @param {string} relative */
const read = relative => readFile(path.join(root, relative), "utf8");
/** @type {{ world: string, ticks: number, organization?: string, checks?: { variable: string, risesAbove: number, agent: string, place: string }[] }} */
const settings = JSON.parse(await read("live-session.json"));
if (!["Simfile", "preview/Simfile"].includes(settings.world)) throw Error("Unknown session world path.");
const worldSource = await read(settings.world);
/** @type {Record<string, string>} */
const files = {
  "live-session.json": JSON.stringify(settings), "browser-agents.json": await read("browser-agents.json"),
  [settings.world]: worldSource,
};
const worldDir = settings.world.includes("/") ? settings.world.slice(0, settings.world.lastIndexOf("/") + 1) : "";
for (const ref of referencedWorldFiles?.(worldSource) ?? []) {
  const rel = worldDir + ref.slice(2);
  files[rel] = await read(rel);
}
// An export whose root Spawnfile holds only its LLM agents names the organization that seats everyone; its
// manifests stand in for the root ones, where the world links them.
const seated = settings.organization?.endsWith("/Spawnfile") ? settings.organization.slice(0, -"Spawnfile".length) : "";
/** @param {string} folder */
async function manifests(folder) {
  for (const entry of await readdir(path.join(root, seated, folder), { withFileTypes: true })) {
    const filename = path.posix.join(folder, entry.name);
    if (entry.isFile() && entry.name === "Spawnfile") files[filename] = await read(seated + filename);
    if (entry.isDirectory() && !entry.name.startsWith(".") && (folder || ["agents", "teams"].includes(entry.name))) await manifests(filename);
  }
}
await manifests("");
const input = sessionInput(files);
const argv = process.argv.slice(2);
if (argv.some(arg => !["--record", "--verify", "--acts", "--pace"].includes(arg))) throw Error("Use --record, --verify, --acts or --pace.");
/** @param {Step} step */
async function publishWeather(step) {
  const target = path.join(root, "weather-state.json"), temp = target + "." + randomUUID();
  const reading = { tick: step.sample.tick, sim_time: step.sample.sim_time, ...step.frame.weather };
  try { await writeFile(temp, JSON.stringify(reading) + "\n", { flag: "wx" }); await rename(temp, target); }
  finally { await rm(temp, { force: true }); }
}
/** @param {boolean} record @param {unknown[]} [inputTape] */
async function run(record, inputTape) {
  const session = createSession(inputTape ? { ...input, inputTape } : input), hash = createHash("sha256");
  const verifyTerminals = terminalVerifier(input.terminals);
  const verifyPedestrians = pedestrianVerifier(input.pedestrianClearance);
  /** @type {string[]} */
  const lines = [];
  /** @type {unknown[]} */
  const acts = [];
  /** @type {Set<string>} */
  const closed = new Set();
  /** @type {Map<number, RoadChange[]>} */
  const roadChanges = new Map();
  for (const change of input.roadChanges || []) {
    roadChanges.set(change.tick, [...roadChanges.get(change.tick) ?? [], change]);
  }
  let delivered = 0, refused = 0;
  /** @type {Step | undefined} */
  let last;
  /** @type {Record<string, number>} */
  let previous = {};
  for (let tick = 0; tick < input.settings.ticks; tick++) {
    last = session.step();
    if (argv.includes("--verify")) {
      verifyClearance(last.sample, input.bodySizes);
      verifyTerminals(last.sample);
      verifyPedestrians(last.sample, last.events);
      if (input.roadSections?.length) {
        for (const { section, closed: block } of roadChanges.get(tick) || []) {
          if (block) closed.add(section);
          else closed.delete(section);
        }
        deepStrictEqual(last.sample.closedSections ?? [], [...closed].sort(), "Closed streets and walkways differ from the Simfile at tick " + tick);
      }
      const seen = [...Object.values(last.sample.occupancy).flat(), ...last.sample.transit.map(a => a.agent)];
      if (new Set(seen).size !== seen.length) throw Error("An agent occupies two places at tick " + tick);
      for (const check of settings.checks || []) {
        const value = last.sample.variables[check.variable] ?? NaN;
        if (!Number.isFinite(value) || !Number.isFinite(check.risesAbove) || !session.organization?.agentIds.includes(check.agent) || !Object.hasOwn(input.places, check.place))
          throw Error("Invalid place requirement for " + check.variable);
        if (value > check.risesAbove && !(/** @type {number} */ (previous[check.variable]) > check.risesAbove) && !last.sample.occupancy[check.place]?.includes(check.agent))
          throw Error(check.variable + " changed while " + check.agent + " was away from " + check.place + " at tick " + tick);
      }
      previous = last.sample.variables;
    }
    delivered += last.messages.filter(message => message.status === "delivered").length;
    refused += last.messages.filter(message => message.status === "denied").length;
    const line = recordedTick(last);
    hash.update(line);
    if (record && argv.includes("--record")) lines.push(line);
    if (record && argv.includes("--acts")) acts.push(...last.actions);
    if (record && argv.includes("--pace")) {
      if (last.frame.weather) await publishWeather(last);
      if (!last.done) await delay(650);
    }
  }
  if (!last) throw Error("The session has no ticks.");
  if (record && argv.includes("--record") && last.frame.weather && !argv.includes("--pace")) await publishWeather(last);
  const archive = Object.fromEntries((session.sceneRecord?.() ?? []).map(f => [f.path, f.chunks.join("")]));
  return { archive, digest: hash.digest("hex"), delivered, refused, last: last.sample, acts, lines };
}
const result = await run(true);
const scene = "scene-run", tape = "world-input/inputs.json";
const captured = result.archive[tape];
const saved = captured && (await readdir(root)).includes(scene);
if (argv.includes("--verify")) {
  const replay = await run(false, captured ? JSON.parse(saved ? await read(scene + "/" + tape) : captured) : undefined);
  deepStrictEqual(replay.digest, result.digest);
  deepStrictEqual(replay.archive, result.archive, "The replay changed the sealed scene.");
}
if (captured && (argv.includes("--verify") || argv.includes("--record"))) {
  if (!saved && argv.includes("--record")) await mkdir(path.join(root, scene));
  for (const [name, data] of Object.entries(result.archive)) {
    if (name.split("/").some(part => !/^[a-zA-Z0-9._-]+$/u.test(part) || part === "." || part === ".."))
      throw Error("Invalid scene file name.");
    const file = scene + "/" + name;
    if (saved) {
      if (await read(file) !== data) throw Error("Recorded file differs from replay at " + name);
    } else if (argv.includes("--record")) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), data, { flag: "wx" });
    }
  }
}
if (argv.includes("--record")) await writeFile(path.join(root, "session.jsonl"), result.lines.join(""));
if (argv.includes("--acts")) await writeFile(path.join(root, "session-acts.json"), JSON.stringify(result.acts, null, 2) + "\n");
console.log(JSON.stringify({ world: settings.world, seed: input.seed, ticks: settings.ticks, messages: result.delivered,
  refused: result.refused, digest: result.digest, verified: argv.includes("--verify"), final: result.last }, null, 2));
