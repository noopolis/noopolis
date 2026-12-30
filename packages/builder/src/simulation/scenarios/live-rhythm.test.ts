// The day's rhythm a city's population declares reaches the live session: in Imperial Rome nobody strolls the dark
// streets before dawn; only the carters who may drive wagons by night are out, and by day the streets are never empty. Rome's world borrowed Amsterdam's
// nightlife and 05:00 early starters before outings became population data (4.2% out at 05:00).
import { afterAll, test } from "vitest";
import assert from "node:assert/strict";
import { once } from "node:events";
import { Worker } from "node:worker_threads";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { compileProject, parseProjectWorld, validatePopulation, validateSociety } from "@noopolis/model";
import { populations } from "../../worlds/contract/index.ts";
import { amsterdamSociety, romeSociety } from "../cities/index.ts";
import { liveSessionFiles } from "../live/live-design.ts";
import { engineModule, worldWorkerSource } from "../live/live-engine.ts";
import { sessionInput } from "../live/live-input.ts";
import type { LiveSession } from "../live/live-runtime.ts";
import type { SessionInput, WorkerCommand } from "../live/live-types.ts";

interface Engine { createSession(input: SessionInput): LiveSession }

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-rhythm-test-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
await writeFile(path.join(dir, "engine.mjs"), engineModule());
const { createSession } = (await import(pathToFileURL(path.join(dir, "engine.mjs")).href)) as Engine;

test("cities declare their own outings; Rome's keep to the hours of light and early evening", () => {
  const outings = (files: Record<string, unknown>) => parseProjectWorld(files, "preview/Simfile").world.navigation?.outings ?? [];
  // A later opening writes an outing that is under way as two.
  const rome = outings(compileProject(validateSociety({ ...romeSociety(), liveSession: { simSecondsPerTick: 30, startMinute: 300 } }), liveSessionFiles)).map((outing) => outing.id);
  assert.deepEqual(rome, ["salutatio", "market", "prandium", "errands", "cena", "taverns"]);
  const amsterdam = outings(compileProject(validateSociety(amsterdamSociety()), liveSessionFiles)).map((outing) => outing.id);
  assert.ok(amsterdam.includes("nightlife") && amsterdam.includes("lunch"), `Amsterdam keeps its own rhythm (${amsterdam.join(", ")})`);
});

test("Imperial Rome is busy all day, and dark and still at 05:00 but for carters, who haul by night", () => {
  const input = sessionInput(compileProject(validateSociety(romeSociety()), liveSessionFiles));
  const session = createSession(input);
  const minutesPerTick = input.minutesPerTick;
  assert.ok(minutesPerTick);
  // Local minutes from the opening to 05:00 the next morning.
  const until0500 = (((300 - input.settings.startMinute) % 1440) + 1440) % 1440;
  let night = 0, quiet = 0, population = 0, at0500 = -1, quietest = Infinity;
  for (let tick = 0; tick <= Math.round(until0500 / minutesPerTick); tick++) {
    const { frame, sample } = session.step();
    const minute = Math.round(sample.variables["local_minute"] ?? 0) % 1440;
    const crowd = frame.crowd;
    const travelling = crowd?.travelling ?? 0;
    population = Math.max(population, travelling + Object.values(crowd?.at ?? {}).reduce((sum, n) => sum + n, 0));
    if (minute >= 60 && minute < 180) night = Math.max(night, travelling);
    if (tick * minutesPerTick < 720 && minute >= 450 && minute < 1080) quietest = Math.min(quietest, travelling);
    // Every load is in by 01:00 and the first carters start home at 01:30.
    if (minute >= 60 && minute < 90) quiet = Math.max(quiet, travelling);
    if (minute === 300) at0500 = travelling;
  }
  assert.ok(population >= 20000, `Rome's crowd is counted (${population})`);
  assert.ok(quietest > population * 0.03, `at least 3% of Rome is under way at any time between 07:30 and 18:00, got ${quietest} of ${population}`);
  assert.ok(at0500 >= 0, "the session reached 05:00");
  assert.ok(at0500 <= population * 0.002, `at most 0.2% of Rome is out at 05:00, got ${at0500} of ${population}`);
  const preset = populations.preset("imperial-rome");
  assert.ok(preset);
  const size = validatePopulation(preset).groups?.find((group) => group.id === "night-carters")?.size;
  const carters = population * (size && "share" in size ? size.share : 0);
  assert.ok(night > 0 && night <= carters, `only the ${carters} carters are out between 01:00 and 03:00 (${night})`);
  assert.equal(quiet, 0, "nobody is out while the carters unload");
}, 180_000);

test("Imperial Rome can jump through the evening rush on a small worker stack", { timeout: 300_000 }, async () => {
  const input = sessionInput(compileProject(validateSociety(romeSociety()), liveSessionFiles));
  const minutesPerTick = input.minutesPerTick;
  assert.ok(minutesPerTick);
  // A normal server stack can hide an oversized argument list when the crowd finishes its walks.
  const source = `
    const { parentPort } = require("node:worker_threads");
    globalThis.WorkerGlobalScope = class {};
    globalThis.self = new WorkerGlobalScope();
    self.postMessage = message => { if (message.type !== "seek-progress") parentPort.postMessage(message); };
    parentPort.on("message", data => self.onmessage({ data }));
  ` + worldWorkerSource();
  const worker = new Worker(source, { eval: true, resourceLimits: { stackSizeMb: 0.5 } });
  async function land(command: WorkerCommand, minute: number) {
    const reply = once(worker, "message");
    worker.postMessage(command);
    const result = (await reply)[0] as { type: string; localMinute?: number; message?: string };
    assert.equal(result.type, "frame", result.message);
    assert.equal(result.localMinute, minute);
  }
  try {
    await land({ type: "open", input }, input.settings.startMinute);
    for (const minute of [18 * 60, 19 * 60 + 30, 22 * 60 + 10]) {
      const tick = (minute - input.settings.startMinute) / minutesPerTick;
      await land({ type: "seek", tick, fidelity: "coarse" }, minute);
    }
    await land({ type: "step" }, 22 * 60 + 10 + minutesPerTick);
  } finally { await worker.terminate(); }
});
