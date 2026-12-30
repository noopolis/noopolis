// Proves passenger manifest conservation at Amsterdam Centraal during the 07:45 to 08:45 morning peak:
// arrivals === exits + genuine through-riders staying aboard, and removing even one exit must fail.
import assert from "node:assert/strict";
import { test } from "vitest";
import { compileProject, validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { engineModule, liveSessionFiles, sessionInput, type LiveSession, type SessionInput } from "../../../../simulation/live/index.ts";
import { analyzeStationManifestBalance, assertStationManifestBalance, type ManifestStep } from "./centraal-manifest-test-support.ts";

interface Engine { createSession(input: SessionInput): LiveSession }
const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;

test("Centraal peak arrivals equal exits plus genuine tram through-riders, and dropping one exit fails", { timeout: 240_000 }, () => {
  const project = structuredClone(amsterdamSociety());
  project.liveSession = { ...project.liveSession, startMinute: 7 * 60 + 45, weather: false, speed: 20 };
  const input = sessionInput(compileProject(validateSociety(project), liveSessionFiles));
  // Run the 07:45 to 08:45 peak (240 ticks) plus 30 follow-up ticks so through-riders reach their next stops.
  input.settings.ticks = 270;
  const run = createSession(input);
  const steps: ManifestStep[] = [];
  for (let i = 0; i < 270 && !run.done; i++) {
    const step = run.step();
    steps.push({ tick: step.frame.tick, bodies: step.sample.bodies, events: step.events });
  }

  const report = analyzeStationManifestBalance(steps, "centraal-station", 240);
  assertStationManifestBalance(report, "Centraal 07:45-08:45");

  // Sprinter at tick 26 discharges all 1,081 inbound riders cleanly.
  const sprinter26 = report.stops.find((row) => row.tick === 26 && row.body === "line-sprinter-zaandam/1");
  assert.ok(sprinter26 && sprinter26.arrive === 1081 && sprinter26.exits === 1081 && sprinter26.stayed.length === 0);

  // Document and verify the exact 65 through-riders staying aboard at Centraal on through-running trams:
  // 41 on line-tram-17/3 (alighting at nieuwezijds-kolk) and 24 on line-tram-14/2 (alighting at dam-r).
  assert.equal(report.totalStayed, 65, "65 through-riders stay aboard trams 17 and 14 at Centraal");
  const byLeg = new Map<string, number>();
  for (const rider of report.throughRiders) {
    assert.ok(rider.alightedAt, `${rider.body} rider ${rider.actor} must alight later`);
    const key = `${rider.body}->${rider.alightedAt.stop}`;
    byLeg.set(key, (byLeg.get(key) ?? 0) + 1);
  }
  assert.deepEqual(
    Object.fromEntries([...byLeg.entries()].sort()),
    { "line-tram-14/2->dam-r": 24, "line-tram-17/3->nieuwezijds-kolk": 41 },
  );

  // Mutation proof: taking away even one exit event from tick 26 Sprinter must fail balance verification.
  const mutated = steps.map((step) => {
    if (step.tick !== 26) return step;
    const events = [...step.events];
    const drop = events.findLastIndex((e) => e.kind === "service.alighted" && e.payload?.body === "line-sprinter-zaandam/1" && e.payload?.stop === "centraal-station");
    assert.ok(drop >= 0);
    events.splice(drop, 1);
    return { ...step, events };
  });
  const badReport = analyzeStationManifestBalance(mutated, "centraal-station", 240);
  assert.throws(
    () => assertStationManifestBalance(badReport, "Centraal mutated"),
    /line-sprinter-zaandam\/1@26 arrive=1081 exits=1080 missing=1/,
  );
});
