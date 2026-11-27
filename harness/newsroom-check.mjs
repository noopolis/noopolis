import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import support from "./wiring-support.cjs";
import { native } from "./native.mjs";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const scenario = path.join(root, "checks", "newsroom", "Simfile");
const { parse, stringify } = support;
const read = (file) => readFileSync(file, "utf8");
const json = (dir, name) => JSON.parse(read(path.join(dir, name)));

test("The evening edition requires a trip to the press and time to print", async (t) => {
  const work = mkdtempSync(path.join(tmpdir(), "newsroom-check-"));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const world = parse(read(scenario));
  const organization = path.resolve(path.dirname(scenario), world.spawnfile);
  const compiled = path.join(work, "compiled");
  native(root, "spawnfile", ["compile", organization, "--out", compiled]);
  const report = path.join(compiled, "spawnfile-report.json");
  const ticks = world.routes.corridor.travel_ticks + 5;

  function run(source, destination) {
    native(root, "simfile", ["run", source, "--local", "--ticks", String(ticks), "--run-id", "newsroom-proof",
      "--out", destination, "--spawnfile-report", report]);
    const ledger = read(path.join(destination, "ledger.jsonl"));
    const events = ledger.trimEnd().split("\n").map((line) => JSON.parse(line));
    return { ledger, events, samples: json(destination, "telemetry.json").samples };
  }

  const primary = path.join(work, "first");
  const first = run(scenario, primary);
  const departure = first.events.filter((e) => e.kind === "presence.left" && e.actor === "kit");
  const arrival = first.events.filter((e) => e.kind === "presence.arrived" && e.actor === "kit" && e.target === "press");
  assert.equal(departure.length, 1, "The operator must leave exactly once");
  assert.equal(arrival.length, 1, "The operator must reach the press exactly once");
  const departed = departure[0].payload.tick, arrived = arrival[0].payload.tick;
  assert.equal(arrived - departed, world.routes.corridor.travel_ticks);
  const inTransit = first.samples.filter((s) => s.tick >= departed && s.tick < arrived);
  assert.equal(inTransit.length, world.routes.corridor.travel_ticks);
  assert.ok(inTransit.every((s) => s.transit.some((trip) => trip.agent === "kit") && !s.occupancy.press.includes("kit")));
  assert.ok(first.samples[arrived].occupancy.press.includes("kit"));

  const signals = first.events.filter((e) => e.kind === "world.dm");
  assert.deepEqual(signals.map((e) => [e.actor, e.target]), [["@world", "agent:kit"], ["@world", "agent:mara"]]);
  assert.equal(signals[0].payload.tick, departed);
  const finished = signals[1].payload.tick;
  // The arrival rule writes at the end of its tick. The two-minute hold begins on the next tick.
  assert.equal(finished, arrived + 3);
  assert.ok(first.samples.every((s) => s.variables.printed === (s.tick < finished ? 0 : 1)));
  assert.equal(first.events.filter((e) => e.kind === "rule.fired" && e.payload.rule === "finish_edition").length, 1);

  const repeat = run(scenario, path.join(work, "repeat"));
  assert.equal(repeat.ledger, first.ledger, "The same seed must reproduce the event ledger byte for byte");
  assert.deepEqual(repeat.samples, first.samples);

  const stalledWorld = structuredClone(world);
  stalledWorld.spawnfile = organization;
  stalledWorld.rules.dispatch.do = stalledWorld.rules.dispatch.do.filter((action) => action.action !== "move");
  const stalledSource = path.join(work, "stalled.Simfile");
  writeFileSync(stalledSource, stringify(stalledWorld));
  const stalled = run(stalledSource, path.join(work, "stalled"));
  assert.ok(stalled.events.some((e) => e.kind === "world.dm" && e.target === "agent:kit"), "The brief must still be sent");
  assert.ok(stalled.samples.every((s) => s.occupancy.desk.includes("kit") && s.variables.printed === 0),
    "An operator who stays at the desk cannot print");
  assert.ok(!stalled.events.some((e) => e.kind === "world.dm" && e.target === "agent:mara"));

  let delivery;
  if (process.argv.includes("--delivery")) {
    const { checkDelivery } = await import("./newsroom-delivery.mjs");
    const completion = (record) => record.events.find((e) => e.kind === "world.dm" && e.target === "agent:mara");
    delivery = await checkDelivery(compiled, work, completion(first), completion(stalled));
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
