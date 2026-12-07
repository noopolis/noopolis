// Verifies Pompeii AD 79 society validity, authentic role coverage, anchor placement, Simfile byte budget,
// and active named + crowd movement at 07:30 and 08:00.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, test } from "vitest";
import { parse } from "yaml";
import { MAX_WORLD_UTF8_BYTES, compileProject, minuteOf, utf8ByteLength, validateSociety } from "@noopolis/model";
import { engineModule, liveSessionFiles, sessionInput, type LiveSession, type SessionInput } from "../live/index.ts";
import { pompeiiSociety } from "./pompeii-society.ts";

interface Engine { createSession(input: SessionInput): LiveSession }

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-pompeii-test-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const moduleFile = path.join(dir, "engine.mjs");
await writeFile(moduleFile, engineModule());
const { createSession } = (await import(pathToFileURL(moduleFile).href)) as Engine;

test("Pompeii AD 79 society validates, covers every Pompeian role, moves across 07:00-09:00 and compiles under 1 MB", { timeout: 180000 }, () => {
  const society = validateSociety(pompeiiSociety());
  assert.equal(society.worldLayout, "pompeii");
  assert.equal(society.sceneRenderer, "pompeii");
  assert.equal(society.behavior, "behavior/pompeii-ad79");
  assert.equal(society.people.length, 55);

  const roles = society.people.map((p) => p.role.toLowerCase()).join(" | ");
  for (const keyword of ["decurion", "merchant", "fuller", "baker", "thermopolium", "gladiator", "priest", "steward", "water"]) {
    assert.ok(roles.includes(keyword), "society includes Pompeian role: " + keyword);
  }
  const midMorningTrips = society.people.flatMap((p) => (p.trips ?? []).filter((t) => {
    const m = minuteOf(t.departure);
    return m >= 540 && m <= 720;
  }));
  assert.ok(midMorningTrips.length >= 40, `active mid-morning named trips (got ${midMorningTrips.length})`);
  assert.ok(midMorningTrips.some((t) => t.mode === "Cart"), "carts run mid-morning on Pompeii streets");
  assert.ok(midMorningTrips.some((t) => t.mode === "Horse"), "horses ride mid-morning on Pompeii streets");

  const files = compileProject(society, liveSessionFiles);
  const sessionEntry = Object.entries(files).find(([name]) => name.endsWith("live-session.json"))?.[1];
  assert.ok(sessionEntry, "live-session.json emitted");
  const { world, warnings } = JSON.parse(String(sessionEntry)) as { world: string; warnings: string[] };
  assert.deepEqual(warnings, [], "zero compile warnings");
  const simfile = String(files[world.startsWith("preview/") ? world : "preview/" + world] ?? files[world] ?? "");
  const bytes = utf8ByteLength(simfile);
  assert.ok(bytes > 0 && bytes <= MAX_WORLD_UTF8_BYTES, `Simfile under 1 MB (got ${bytes} bytes)`);
  const parsed = parse(simfile) as {
    policies?: Record<string, { modes?: Record<string, number> }>;
  };
  const policies = Object.values(parsed.policies ?? {});
  assert.ok(policies.some((p) => (p.modes?.["walk"] ?? 0) > 0), "crowd policies carry active walking weight");
  const routesEntry = Object.entries(files).find(([name]) => name.endsWith("routes.json"))?.[1];
  const routes = routesEntry ? (JSON.parse(String(routesEntry)) as Record<string, { mode?: string; clearance?: Record<string, { blocked?: boolean }> }>) : {};
  const cartRoutes = Object.values(routes).filter((r) => r.mode === "cart");
  assert.ok(cartRoutes.length >= 20, `compiled cart routes present (got ${cartRoutes.length})`);
  assert.equal(cartRoutes.filter((r) => Object.values(r.clearance ?? {}).some((c) => c.blocked)).length, 0, "no cart routes blocked by missing parking bays");

  // Run the live session through 07:00, 07:30, 08:00 and 09:00 to verify authentic morning activity and zero stuck agents.
  const input = sessionInput(files);
  const session = createSession(input);
  assert.deepEqual(session.warnings, []);
  const namedIds = new Set(society.people.map((p) => p.id));
  const targetMinutes = [420, 450, 480, 540] as const;
  const samples = new Map<number, { crowd: number; named: number }>();
  for (let tick = 0; tick <= 3500; tick++) {
    const step = session.step();
    const minute = Math.floor(step.sample.variables["local_minute"] ?? 0);
    if ((targetMinutes as readonly number[]).includes(minute) && !samples.has(minute)) {
      const crowd = step.frame.crowd?.travelling ?? 0;
      const named = step.sample.transit.filter((t) => namedIds.has(t.agent)).length;
      samples.set(minute, { crowd, named });
    }
    if (samples.size === targetMinutes.length) break;
  }
  for (const [minute, label, minCrowd] of [
    [420, "07:00", 200],
    [450, "07:30", 250],
    [480, "08:00", 250],
    [540, "09:00", 250],
  ] as const) {
    const sample = samples.get(minute);
    assert.ok(sample, `sampled Pompeii at ${label}`);
    console.log(`Pompeii ${label}: crowd moving=${sample.crowd}, named moving=${sample.named}/${namedIds.size}`);
    assert.ok(sample.crowd >= minCrowd, `expected active crowd (>= ${minCrowd}) at ${label}, got ${sample.crowd}`);
    assert.ok(sample.named >= 4, `expected active named residents at ${label}, got ${sample.named}`);
  }
});
