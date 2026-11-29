import { readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { deepStrictEqual } from "node:assert";
import { createSession, sessionInput, recordedTick } from "./engine.mjs";
import { pedestrianVerifier, terminalVerifier, verifyClearance } from "./verify-clearance.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = relative => readFile(path.join(root, relative), "utf8");
const settings = JSON.parse(await read("live-session.json"));
if (!["Simfile", "preview/Simfile"].includes(settings.world)) throw Error("Unknown session world path.");
const files = {
  "live-session.json": JSON.stringify(settings), "browser-agents.json": await read("browser-agents.json"),
  [settings.world]: await read(settings.world),
};
async function manifests(folder) {
  for (const entry of await readdir(path.join(root, folder), { withFileTypes: true })) {
    const filename = path.posix.join(folder, entry.name);
    if (entry.isFile() && entry.name === "Spawnfile") files[filename] = await read(filename);
    if (entry.isDirectory() && !entry.name.startsWith(".") && (folder || ["agents", "teams"].includes(entry.name))) await manifests(filename);
  }
}
await manifests("");
const input = sessionInput(files);
const argv = process.argv.slice(2);
if (argv.some(arg => !["--record", "--verify", "--acts", "--pace"].includes(arg))) throw Error("Use --record, --verify, --acts or --pace.");
async function publishWeather(step) {
  const target = path.join(root, "weather-state.json"), temp = target + "." + randomUUID();
  const reading = { tick: step.sample.tick, sim_time: step.sample.sim_time, ...step.frame.weather };
  try { await writeFile(temp, JSON.stringify(reading) + "\n", { flag: "wx" }); await rename(temp, target); }
  finally { await rm(temp, { force: true }); }
}
async function run(record) {
  const session = createSession(input), hash = createHash("sha256");
  const verifyTerminals = terminalVerifier(input.terminals);
  const verifyPedestrians = pedestrianVerifier(input.pedestrianClearance);
  const lines = [], acts = [];
  const closed = new Set(), roadChanges = new Map();
  for (const change of input.roadChanges || []) {
    if (!roadChanges.has(change.tick)) roadChanges.set(change.tick, []);
    roadChanges.get(change.tick).push(change);
  }
  let delivered = 0, refused = 0, last;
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
        const value = last.sample.variables[check.variable];
        if (!Number.isFinite(value) || !Number.isFinite(check.risesAbove) || !session.organization?.agentIds.includes(check.agent) || !Object.hasOwn(input.places, check.place))
          throw Error("Invalid place requirement for " + check.variable);
        if (value > check.risesAbove && !(previous[check.variable] > check.risesAbove) && !last.sample.occupancy[check.place]?.includes(check.agent))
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
  if (record && argv.includes("--record") && last.frame.weather && !argv.includes("--pace")) await publishWeather(last);
  return { digest: hash.digest("hex"), delivered, refused, last: last.sample, acts, lines };
}
const result = await run(true);
if (argv.includes("--verify")) deepStrictEqual((await run(false)).digest, result.digest);
if (argv.includes("--record")) await writeFile(path.join(root, "session.jsonl"), result.lines.join(""));
if (argv.includes("--acts")) await writeFile(path.join(root, "session-acts.json"), JSON.stringify(result.acts, null, 2) + "\n");
console.log(JSON.stringify({ world: settings.world, seed: input.seed, ticks: settings.ticks, messages: result.delivered,
  refused: result.refused, digest: result.digest, verified: argv.includes("--verify"), final: result.last }, null, 2));
