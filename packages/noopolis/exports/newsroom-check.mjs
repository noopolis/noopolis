// @ts-check
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
// @ts-expect-error The sibling exists only in the exported project.
import support from "./wiring-support.cjs";
// @ts-expect-error The sibling exists only in the exported project.
import { native } from "./native.mjs";

/** @typedef {{ kind: string, actor?: string, target?: string, payload: { tick: number, rule?: string, content?: string } }} WorldEvent */
/** @typedef {{ tick: number, transit: { agent: string }[], occupancy: Record<string, string[]>, variables: Record<string, number> }} Sample */
/** @typedef {{ ledger: string, events: WorldEvent[], samples: Sample[] }} RunRecord */

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const scenario = path.join(root, "checks", "newsroom", "Simfile");
const { parse, stringify } = support;
/** @param {string} file */
const read = (file) => readFileSync(file, "utf8");
/** @param {string} dir @param {string} name @returns {unknown} */
const json = (dir, name) => JSON.parse(read(path.join(dir, name)));
/** @template T @param {T | undefined} value @returns {T} */
const present = (value) => {
  assert.ok(value !== undefined);
  return value;
};

test("The evening edition requires a trip to the press and time to print", async (t) => {
  const work = mkdtempSync(path.join(tmpdir(), "newsroom-check-"));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const world = parse(read(scenario));
  const organization = path.resolve(path.dirname(scenario), world.spawnfile);
  const compiled = path.join(work, "compiled");
  native(root, "spawnfile", ["compile", organization, "--out", compiled]);
  const report = path.join(compiled, "spawnfile-report.json");
  const ticks = world.routes.corridor.travel_ticks + 5;

  /** @param {string} source @param {string} destination @returns {RunRecord} */
  function run(source, destination) {
    native(root, "simfile", ["run", source, "--local", "--ticks", String(ticks), "--run-id", "newsroom-proof",
      "--out", destination, "--spawnfile-report", report]);
    const ledger = read(path.join(destination, "ledger.jsonl"));
    const events = ledger.trimEnd().split("\n").map((line) => /** @type {WorldEvent} */ (JSON.parse(line)));
    const { samples } = /** @type {{ samples: Sample[] }} */ (json(destination, "telemetry.json"));
    return { ledger, events, samples };
  }

  const primary = path.join(work, "first");
  const first = run(scenario, primary);
  const departure = first.events.filter((e) => e.kind === "presence.left" && e.actor === "kit");
  const arrival = first.events.filter((e) => e.kind === "presence.arrived" && e.actor === "kit" && e.target === "press");
  assert.equal(departure.length, 1, "The operator must leave exactly once");
  assert.equal(arrival.length, 1, "The operator must reach the press exactly once");
  const departed = present(departure[0]).payload.tick, arrived = present(arrival[0]).payload.tick;
  assert.equal(arrived - departed, world.routes.corridor.travel_ticks);
  const inTransit = first.samples.filter((s) => s.tick >= departed && s.tick < arrived);
  assert.equal(inTransit.length, world.routes.corridor.travel_ticks);
  assert.ok(inTransit.every((s) => s.transit.some((trip) => trip.agent === "kit") && !s.occupancy.press?.includes("kit")));
  assert.ok(present(first.samples[arrived]).occupancy.press?.includes("kit"));

  // The printer notifies its operator. The reader only sees the published edition.
  const signals = first.events.filter((e) => e.kind === "world.dm");
  const ready = "The evening edition is ready.";
  assert.deepEqual(signals.map((e) => [e.actor, e.target, e.payload.content]), [
    ["@world", "agent:kit", "Please print the evening edition."], ["@world", "agent:kit", ready],
  ]);
  assert.equal(present(signals[0]).payload.tick, departed);
  const finished = present(signals[1]).payload.tick;
  // The arrival rule writes at the end of its tick. The two-minute hold begins on the next tick.
  assert.equal(finished, arrived + 3);
  assert.ok(first.samples.every((s) => s.variables.printed === (s.tick < finished ? 0 : 1)));
  assert.equal(first.events.filter((e) => e.kind === "rule.fired" && e.payload.rule === "finish_edition").length, 1);

  const repeat = run(scenario, path.join(work, "repeat"));
  assert.equal(repeat.ledger, first.ledger, "The same seed must reproduce the event ledger byte for byte");
  assert.deepEqual(repeat.samples, first.samples);

  const stalledWorld = structuredClone(world);
  stalledWorld.spawnfile = organization;
  stalledWorld.rules.dispatch.do = stalledWorld.rules.dispatch.do.filter((/** @type {{ action: string }} */ action) => action.action !== "move");
  const stalledSource = path.join(work, "stalled.Simfile");
  writeFileSync(stalledSource, stringify(stalledWorld));
  const stalled = run(stalledSource, path.join(work, "stalled"));
  assert.ok(stalled.events.some((e) => e.kind === "world.dm" && e.target === "agent:kit"), "The brief must still be sent");
  assert.ok(stalled.samples.every((s) => s.occupancy.desk?.includes("kit") && s.variables.printed === 0),
    "An operator who stays at the desk cannot print");
  /** @param {RunRecord} record */
  const completion = (record) => record.events.find((e) => e.kind === "world.dm" && e.target === "agent:kit" && e.payload.content === ready);
  assert.equal(completion(stalled), undefined);

  /** @type {unknown} */
  let delivery;
  if (process.argv.includes("--delivery")) {
    const { checkDelivery } = await import("./newsroom-delivery.mjs");
    delivery = await checkDelivery(compiled, work, present(completion(first)), completion(stalled));
    t.diagnostic("Moltnet refused the reader's write, accepted the publisher and returned one public bulletin after a retry.");
  }
  if (process.argv.includes("--keep")) {
    const parent = path.join(root, "runs");
    mkdirSync(parent, { recursive: true });
    const destination = mkdtempSync(path.join(parent, "newsroom-"));
    const recordedWorld = path.join(destination, "world");
    cpSync(primary, recordedWorld, { recursive: true });
    if (delivery) writeFileSync(path.join(destination, "delivery.json"), JSON.stringify(delivery, null, 2) + "\n");
    t.diagnostic("View the recorded run with simfile view " + JSON.stringify(recordedWorld));
  }
  t.diagnostic("Operator arrived at tick " + arrived + ". The edition finished at tick " + finished + ".");
  t.diagnostic("The two message records are world cues. Printing is a numeric world effect.");
});
