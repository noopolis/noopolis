import { afterAll, test } from "vitest";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";
import { MAX_WORLD_UTF8_BYTES, compileProject, utf8ByteLength, validateSociety, type SimWorld } from "@noopolis/model";
import { amsterdamSociety } from "../catalog/index.ts";
import { liveSessionFiles } from "./live-design.ts";
import { engineModule } from "./live-engine.ts";
import { sessionInput } from "./live-input.ts";
import type { LiveSession } from "./live-runtime.ts";
import type { SessionInput } from "./live-types.ts";

interface Engine { createSession(input: SessionInput): LiveSession }

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-pop-test-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const moduleFile = path.join(dir, "engine.mjs");
await writeFile(moduleFile, engineModule());
const { createSession } = (await import(pathToFileURL(moduleFile).href)) as Engine;

test("Amsterdam compiles with 63 named residents plus 2,000 crowd members under 1 MB and runs with route planner and adaptive foot detail", () => {
  const project = validateSociety(amsterdamSociety());
  const files = compileProject(project, liveSessionFiles);
  const simfile = String(files["preview/Simfile"]);
  const bytes = utf8ByteLength(simfile);
  assert.ok(bytes > 0 && bytes <= MAX_WORLD_UTF8_BYTES, `Amsterdam Simfile is ${bytes} bytes (cap ${MAX_WORLD_UTF8_BYTES})`);

  // Same seed produces byte-identical compiled output.
  assert.equal(String(compileProject(validateSociety(amsterdamSociety()), liveSessionFiles)["preview/Simfile"]), simfile);

  const world = parse(simfile) as SimWorld;
  assert.equal(world.simfile_version, "0.2");
  assert.equal(Object.keys(world.presence ?? {}).length, 63);
  assert.equal(world.navigation?.foot_detail, "adaptive");
  assert.equal(world.instruments?.planner?.kind, "route_planner");

  const cohorts = Object.entries(world.cohorts ?? {});
  assert.ok(cohorts.length >= 4, `${cohorts.length} cohorts`);
  const totalCrowd = cohorts.reduce((sum, [, c]) => sum + (c.count ?? 0), 0);
  assert.equal(totalCrowd, 2000);

  const plannerUsers = cohorts
    .filter(([, c]) => c.policy && world.policies?.[c.policy]?.estimate === "planner")
    .reduce((sum, [, c]) => sum + (c.count ?? 0), 0);
  assert.ok(plannerUsers > 1400, `most residents use the route planner (${plannerUsers}/2000)`);

  // Open and step the compiled world in the real Simfile 0.2 engine through the morning commute.
  const input = sessionInput(files);
  const session = createSession(input);
  assert.deepEqual(session.warnings, []);

  // Tick 0 is 04:59 local; 1200 ticks at 5s = 100 minutes (06:39 local).
  let maxCrowdTravelling = 0;
  let maxVisibleCrowdWalkers = 0;
  let tick0Ms = 0;
  let totalMs = 0;
  for (let i = 0; i < 1200; i++) {
    const start = performance.now();
    const step = session.step();
    const dt = performance.now() - start;
    if (i === 0) tick0Ms = dt;
    totalMs += dt;
    const travelling = step.frame.crowd?.travelling ?? 0;
    if (travelling > maxCrowdTravelling) maxCrowdTravelling = travelling;
    const walkers = step.frame.agents.filter((a) => a.id.includes(".") && a.at).length;
    if (walkers > maxVisibleCrowdWalkers) maxVisibleCrowdWalkers = walkers;
  }
  console.log(
    `Amsterdam 2000 crowd: simfile=${bytes} bytes, cohorts=${cohorts.length}, planner=${plannerUsers}/2000, ` +
    `tick0=${tick0Ms.toFixed(1)}ms, 1200ticks=${totalMs.toFixed(0)}ms (${(totalMs / 1200).toFixed(2)}ms/tick), ` +
    `maxTravelling=${maxCrowdTravelling}, maxVisibleWalkers=${maxVisibleCrowdWalkers}`,
  );
  assert.ok(maxCrowdTravelling > 50, `expected crowd travelling in morning rush (got ${maxCrowdTravelling})`);
  assert.ok(maxVisibleCrowdWalkers > 20, `expected crowd walkers with street poses (got ${maxVisibleCrowdWalkers})`);
}, 60_000);
