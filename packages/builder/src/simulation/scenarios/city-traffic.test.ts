// Per-city road traffic tests across all five real cities (Amsterdam, Berlin, Paris, Tokyo, Florence):
// validates Simfile 0.2 movement profiles, OSM signals, crossings, parking (rest_capacity),
// determinism, red-light queuing, pedestrian/tram crossing yielding, park-and-walk (switch_to),
// delivery vans, taxis, and 60x playback stepping budget.
import { benchmarkTimer } from "../../../scripts/benchmark-driver.ts";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, it } from "vitest";
import { stringify } from "yaml";
import { MAX_WORLD_UTF8_BYTES, parseWorldSource, sidecarDigests, utf8ByteLength, validateSociety } from "@noopolis/model";
import { registryDocument } from "../catalog/index.ts";
import { appendRoadTrafficPoses, buildSessionRoadTraffic } from "../../worlds/contract/index.ts";
import { engineModule } from "../live/live-engine.ts";
import { prepareSession } from "../live/session-compile.ts";
import type { LiveSession } from "../live/live-runtime.ts";
import type { SessionInput } from "../live/live-types.ts";

interface EngineModule {
  createSession(input: SessionInput): LiveSession;
}

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-city-traffic-test-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const moduleFile = path.join(dir, "engine.mjs");
await writeFile(moduleFile, engineModule());
const { createSession } = (await import(pathToFileURL(moduleFile).href)) as EngineModule;

// The session with `navigation.trip_detail: everyone` in its navigation sidecar, re-pinned in the world.
function listEveryTrip(input: SessionInput): SessionInput {
  const file = "./world-data/navigation.json", text = input.worldFiles?.[file];
  if (text === undefined) throw Error("Expected the navigation sidecar");
  const body = JSON.stringify({ ...(JSON.parse(text) as object), trip_detail: "everyone" });
  const [before, after] = [text, body].map((t) => sidecarDigests({ [file]: t })[file]!);
  return { ...input, world: input.world.replace(before!, after!), worldFiles: { ...input.worldFiles, [file]: body } };
}

const CITIES = [
  { ref: "society/amsterdam", id: "amsterdam", driveSide: "right", minTramVia: 1, minDrawnAt0810: 35 },
  { ref: "society/berlin", id: "berlin", driveSide: "right", minTramVia: 1, minDrawnAt0810: 55 },
  { ref: "society/paris", id: "paris", driveSide: "right", minTramVia: 0, minDrawnAt0810: 45 },
  { ref: "society/tokyo", id: "tokyo", driveSide: "left", minTramVia: 0, minDrawnAt0810: 30 },
  // Florence's legacy tram stub sits inside the stop-cleared SMN plaza; Amsterdam & Berlin enforce real tram-road crossings.
  { ref: "society/florence", id: "florence", driveSide: "right", minTramVia: 0, minDrawnAt0810: 25 },
] as const;

describe("real-city road traffic (Simfile 0.2 movement profiles)", () => {
  const preparedByCity = new Map<string, ReturnType<typeof prepareSession>>();
  const peakCarByCity = new Map<string, number>();

  for (const spec of CITIES) {
    it(`${spec.id}: validates under 1 MB, deterministic, queues at reds, parks and walks, runs vans & taxis within 60x budget`, async () => {
      const project = validateSociety(registryDocument(spec.ref));
      const prepared = prepareSession(project);
      preparedByCity.set(spec.id, prepared);
      assert.ok(prepared.input, `${spec.id} compiled cleanly: ${prepared.error ?? ""}`);
      const input = prepared.input;
      const minutesPerTick = input.minutesPerTick;
      assert.ok(minutesPerTick);
      const rushTick = Math.round((490 - input.settings.startMinute) / minutesPerTick);
      const bytes = utf8ByteLength(input.world);
      assert.ok(bytes > 0 && bytes <= MAX_WORLD_UTF8_BYTES, `${spec.id} Simfile ${bytes} bytes exceeds 1 MB`);
      assert.equal(input.settings.trafficDriveSide, spec.driveSide);
      const signals = input.settings.trafficSignals;
      assert.ok(signals);
      type SignalLocation = Pick<(typeof signals)[number], "id" | "at" | "cycleTicks">;
      const trafficFile = createRequire(import.meta.url).resolve(`@noopolis/registry/cities/${spec.id}/traffic.json`);
      const baked = JSON.parse(await readFile(trafficFile, "utf8")) as { signals: SignalLocation[] };
      // The full-size car can use 12 signalised junctions in Florence's connected road network.
      assert.equal(signals.length, spec.id === "florence" ? 12 : 28);
      const signalLocations = (rows: readonly SignalLocation[]) =>
        rows.map(({ id, at, cycleTicks }) => ({ id, at, cycleTicks }));
      assert.deepEqual(signalLocations(signals), signalLocations(baked.signals));
      assert.ok(Object.keys(input.settings.trafficPlaces ?? {}).length >= 10, `${spec.id} has parking, depots and ranks`);

      const parsed = parseWorldSource(input.world, input.worldFiles) as {
        movement_profiles?: Record<string, { yield_priority?: number; switch_to?: string[]; rest_classes?: string[] }>;
        navigation?: { openings?: unknown[]; links?: unknown[][] };
        places?: Record<string, { rest_capacity?: Record<string, number> }>;
        cohorts?: Record<string, { count?: number; group_size?: unknown }>;
        presence?: Record<string, string>;
        actors?: Record<string, { walk_speed?: number; goals?: { at?: string; not_before?: unknown; by?: unknown }[] }>;
        probes?: Record<string, unknown>;
        services?: Record<string, { mode?: string; stops?: { via?: unknown[] }[] }>;
      };
      // No vacuous traffic-fleet probe is emitted to force recording.
      assert.equal(parsed.probes?.["traffic-fleet"], undefined, `${spec.id} emits no vacuous traffic-fleet probe`);
      // Grouped cohorts (`group_size` set) must never be split into `*-drivers`, and traffic cohorts stagger off tick 0.
      for (const [cohortId, cohort] of Object.entries(parsed.cohorts ?? {})) {
        if (cohort.group_size !== undefined) {
          assert.equal(parsed.cohorts?.[`${cohortId}-drivers`], undefined, `${spec.id} did not split grouped cohort ${cohortId}`);
          assert.equal(cohortId.endsWith("-drivers"), false, `${spec.id} grouped cohort ${cohortId} is not a driver cohort`);
        }
        if (/^(rush-drivers|delivery-vans|city-taxis|curb-errands)$|-drivers$/.test(cohortId)) {
          const c = cohort as { start?: string; goals?: { at?: string; not_before?: unknown }[] };
          const goals = c.goals ?? [];
          assert.ok(goals.length >= 2 && goals[0]?.at === c.start && goals[0]?.not_before !== undefined,
            `${spec.id} ${cohortId} staggers initial wake off tick 0`);
          for (let gi = 1; gi < goals.length; gi++) {
            if (goals[gi]?.at !== c.start) {
              assert.equal(goals[gi]?.not_before, undefined, `${spec.id} ${cohortId} goal[${gi}] does not trigger tick-0 planning`);
            }
          }
        }
      }
      // Named walking residents stagger their opening wake off tick 0 while keeping scheduled trip deadlines.
      const goalActors = Object.entries(parsed.actors ?? {}).filter(([, a]) => Array.isArray(a.goals) && a.goals.length > 0);
      if (spec.id === "amsterdam" || spec.id === "berlin") {
        assert.ok(goalActors.length >= 20, `${spec.id} has named goal actors (${goalActors.length})`);
      }
      for (const [actorId, actor] of goalActors) {
        const home = parsed.presence?.[actorId];
        const goals = actor.goals!;
        assert.ok(goals.length >= 2 && goals[0]?.at === home && goals[0]?.not_before !== undefined,
          `${spec.id} named resident ${actorId} staggers initial wake off tick 0`);
        for (let gi = 1; gi < goals.length; gi++) {
          assert.ok(goals[gi]?.by !== undefined, `${spec.id} named resident ${actorId} goal[${gi}] keeps deadline`);
          if (goals[gi]?.at !== home) {
            assert.equal(goals[gi]?.not_before, undefined, `${spec.id} named resident ${actorId} goal[${gi}] does not trigger tick-0 planning`);
          }
        }
      }
      assert.ok(parsed.movement_profiles?.walk && parsed.movement_profiles?.car && parsed.movement_profiles?.van && parsed.movement_profiles?.taxi && parsed.movement_profiles?.tram);
      assert.ok((parsed.movement_profiles.tram.yield_priority ?? 0) > (parsed.movement_profiles.walk.yield_priority ?? 0));
      assert.ok((parsed.movement_profiles.walk.yield_priority ?? 0) > (parsed.movement_profiles.car.yield_priority ?? 0));
      assert.deepEqual(parsed.movement_profiles.car.switch_to, ["walk"]);
      assert.ok((parsed.navigation?.openings?.length ?? 0) >= 20, `${spec.id} emits cyclic openings`);
      const parkingWithCap = Object.values(parsed.places ?? {}).filter((p) => (p.rest_capacity?.car ?? 0) > 0);
      assert.ok(parkingWithCap.length >= 8, `${spec.id} registers parking rest_capacity`);

      const tramViaCount = Object.values(parsed.services ?? {})
        .filter((s) => s.mode === "tram")
        .flatMap((s) => s.stops ?? [])
        .filter((st) => Array.isArray(st.via) && st.via.length >= 2).length;
      assert.ok(tramViaCount >= spec.minTramVia, `${spec.id} binds tram-road crossing via gates (${tramViaCount})`);

      // Determinism check over opening window (two independent sessions produce identical frames). At a city's real
      // size the engine counts the crowd's car trips without listing them, so these runs list every trip to show
      // each car that stops at a red light.
      const listed = listEveryTrip(input);
      const runA = createSession(listed);
      const runB = createSession(listed);
      assert.deepEqual(runA.warnings, [], `${spec.id} has zero warnings`);
      const countParked = (parkedAt?: Readonly<Record<string, Readonly<Record<string, number>>>>): number =>
        Object.values(parkedAt ?? {}).reduce((sum, byMode) => sum + Object.values(byMode).reduce((s, n) => s + n, 0), 0);
      let maxParkedAt = 0;
      for (let t = 0; t < 40; t++) {
        const a = runA.step(), b = runB.step();
        assert.deepEqual(a.sample.flows, b.sample.flows);
        assert.deepEqual(a.sample.crowd, b.sample.crowd);
        assert.deepEqual(a.events, b.events);
        maxParkedAt = Math.max(maxParkedAt, countParked(a.frame.parkedAt));
      }

      // Step through morning rush hour and verify cars, vans, taxis, red-light queuing, park-and-walk,
      // vehicle reclaim, smooth green-light resumption (no jump), and 60x budget.
      let maxCar = 0, maxVan = 0, maxTaxi = 0;
      let signalWaitTicks = 0, parkedSwitches = 0, reclaimedSwitches = 0;
      let maxPostWaitStep = 0;
      let lastFrame = runA.step().frame;
      const prevRoad = new Map<string, { x: number; z: number; waiting: boolean }>();
      const timer = benchmarkTimer();
      const remaining = rushTick - 41;
      for (let t = 0; t < remaining; t++) {
        const step = runA.step();
        lastFrame = step.frame;
        maxParkedAt = Math.max(maxParkedAt, countParked(step.frame.parkedAt));
        const byProfile = step.frame.flows?.byProfile ?? step.frame.crowd?.byProfile ?? {};
        maxCar = Math.max(maxCar, byProfile["car"] ?? 0);
        maxVan = Math.max(maxVan, byProfile["van"] ?? 0);
        maxTaxi = Math.max(maxTaxi, byProfile["taxi"] ?? 0);
        const seenNow = new Set<string>();
        for (const a of step.frame.agents) {
          if (a.service && !a.service.startsWith("lift/")) assert.notEqual(a.mode, "walk", `${spec.id} service trip ${a.id} keeps transit mode`);
          if (a.mode === "car" || a.mode === "van" || a.mode === "taxi") {
            seenNow.add(a.id);
            const waiting = a.navigation === "waiting";
            if (waiting) signalWaitTicks++;
            if (Array.isArray(a.at) && a.at.length >= 3) {
              const x = a.at[0]!, z = a.at[2]!;
              const prev = prevRoad.get(a.id);
              if (prev && prev.waiting && !waiting) {
                const jump = Math.hypot(x - prev.x, z - prev.z);
                maxPostWaitStep = Math.max(maxPostWaitStep, jump);
              }
              prevRoad.set(a.id, { x, z, waiting });
            }
          }
        }
        for (const id of prevRoad.keys()) if (!seenNow.has(id)) prevRoad.delete(id);
        for (const ev of step.events) {
          if (ev.kind === "profile.switched") {
            const payload = ev.payload as { parked?: boolean; reclaimed?: boolean } | undefined;
            if (payload?.parked) parkedSwitches++;
            if (payload?.reclaimed) reclaimedSwitches++;
          }
        }
      }
      const elapsed = timer?.();
      peakCarByCity.set(spec.id, maxCar);

      // Verify rush-hour 08:10 moving vehicles drawn strictly from session flows.byProfile exceed per-city floor.
      const view = buildSessionRoadTraffic({
        driveSide: input.settings.trafficDriveSide,
        signals: input.settings.trafficSignals,
        places: input.settings.trafficPlaces,
        road: input.settings.trafficRoad,
      });
      assert.ok(view, `${spec.id} builds session road traffic view`);
      const bpEnd = lastFrame.flows?.byProfile ?? lastFrame.crowd?.byProfile ?? {};
      const sessionMovingTotal = (bpEnd["car"] ?? 0) + (bpEnd["van"] ?? 0) + (bpEnd["taxi"] ?? 0);
      const drawnEnd = appendRoadTrafficPoses(view, [], {
        crowdAt: lastFrame.crowd?.at,
        parkedAt: lastFrame.parkedAt,
        flowsByProfile: bpEnd,
        seed: spec.id,
      }, [-10_000, 10_000, -10_000, 10_000], rushTick, 0.5, spec.id);
      const movingDrawnEnd = drawnEnd.filter((p) => !p.parked && (p.mode === "car" || p.mode === "van" || p.mode === "taxi"));
      assert.ok(
        movingDrawnEnd.length >= spec.minDrawnAt0810 && movingDrawnEnd.length <= sessionMovingTotal,
        `${spec.id} draws ${movingDrawnEnd.length} moving vehicles at 08:10 (floor ${spec.minDrawnAt0810}, session total ${sessionMovingTotal})`,
      );

      assert.ok(maxCar >= 1, `${spec.id} drives cars (peak ${maxCar})`);
      assert.ok(maxVan >= 1, `${spec.id} runs morning delivery vans (peak ${maxVan})`);
      assert.ok(maxTaxi >= 1, `${spec.id} circulates taxis from ranks (peak ${maxTaxi})`);
      assert.ok(parkedSwitches >= 1, `${spec.id} parks vehicles and switches to walk (${parkedSwitches})`);
      assert.ok(maxParkedAt >= 1, `${spec.id} reports real parked counts in frame.parkedAt (peak ${maxParkedAt})`);
      assert.ok(reclaimedSwitches >= 1, `${spec.id} reclaims parked vehicles (${reclaimedSwitches})`);
      assert.ok(signalWaitTicks * minutesPerTick * 60 >= 25, `${spec.id} queues vehicles at red signals (${signalWaitTicks} ticks)`);
      // Keep post-wait motion below five scene units per simulated second.
      assert.ok(maxPostWaitStep <= 5 * minutesPerTick * 60, `${spec.id} resumes smoothly on green (max post-wait step ${maxPostWaitStep.toFixed(2)})`);
      // At 60x the engine has one wall-clock second per simulated minute.
      if (elapsed !== undefined) {
        const msPerTick = elapsed / remaining;
        assert.ok(msPerTick <= minutesPerTick * 1000, `${spec.id} meets 60x playback budget (${msPerTick.toFixed(1)} ms/tick)`);
      }
      // A whole-city run, nightly only: Paris nears three minutes on a busy runner.
    }, 360_000);
  }

  it("reflects city mode shares: Berlin drives more private cars than Amsterdam", () => {
    const berlin = peakCarByCity.get("berlin") ?? 0;
    const amsterdam = peakCarByCity.get("amsterdam") ?? 0;
    assert.ok(berlin > amsterdam, `Berlin peak cars (${berlin}) should exceed Amsterdam (${amsterdam})`);
  });

  it("cars yield to pedestrians and trams at shared crossings and reclaim parked vehicles", () => {
    const amsterdam = (preparedByCity.get("amsterdam") ?? prepareSession(validateSociety(registryDocument("society/amsterdam")))).input;
    assert.ok(amsterdam, "Amsterdam prepared input available");
    const lowered = parseWorldSource(amsterdam.world, amsterdam.worldFiles) as { movement_profiles: Record<string, Record<string, unknown>> };
    const profiles = lowered.movement_profiles;

    // Build a deterministic cross-intersection using the exact lowered Noopolis city profiles:
    // north-south walkway crossing an east-west car road & tram line, plus limited parking and office.
    const scenario = {
      simfile_version: "0.2",
      name: "crossing-yield",
      world: { id: "crossing-yield" },
      clock: { seed: "crossing-yield-1", tick: "1s", sim_per_tick: "1s" },
      movement: { walk_speed: 2.0 },
      movement_profiles: {
        walk: { ...profiles["walk"], speed: 0.55 },
        car: { ...profiles["car"], speed: 4.0 },
        tram: { ...profiles["tram"], speed: 4.0 },
      },
      places: {
        home: { label: "Home", at: 0, classes: ["building", "home_curb"] },
        lot: { label: "Parking", at: 3, classes: ["parking"], rest_capacity: { car: 2 } },
        office: { label: "Office", at: 4, classes: ["building"] },
        ped_n: { label: "North", at: 5, classes: ["building"] },
        ped_s: { label: "South", at: 6, classes: ["building"] },
      },
      navigation: {
        foot_spacing: 0.65,
        foot_detail: "full",
        trip_detail: "everyone",
        nodes: [
          [-16, 0, 0, 0],   // 0 home
          [-6, 0, 0, 0],    // 1 approach
          [0, 0, 0, 0],     // 2 shared crossing (road + walkway + tram)
          [12, 0, 0, 0],    // 3 parking lot
          [18, 0, 0, 0],    // 4 office (walk only)
          [0, 0, -6, 1.57], // 5 ped north
          [0, 0, 6, 1.57],  // 6 ped south
          [-12, 0, 0, 0],   // 7 tram west
          [10, 0, 0, 0],    // 8 tram east
        ],
        links: [
          [0, 1, { classes: ["r"] }],
          [1, 0, { classes: ["r"] }],
          [1, 2, { classes: ["r", "s"] }],
          [2, 1, { classes: ["r", "s"] }],
          [2, 3, { classes: ["r"] }],
          [3, 2, { classes: ["r"] }],
          [3, 4, { classes: ["w"] }],
          [4, 3, { classes: ["w"] }],
          [5, 2, { classes: ["w", "x"] }],
          [2, 5, { classes: ["w", "x"] }],
          [2, 6, { classes: ["w", "x"] }],
          [6, 2, { classes: ["w", "x"] }],
          [7, 2, { classes: ["t"] }],
          [2, 8, { classes: ["t"] }],
          [8, 2, { classes: ["t"] }],
          [2, 7, { classes: ["t"] }],
        ],
        openings: [{ node: 1, cycle_ticks: 12, open_ticks: 3, offset_ticks: 0, classes: ["r", "s"] }],
      },
      services: {
        tram1: {
          mode: "tram",
          stops: [
            { id: "w", dwell_ticks: 1, travel_ticks: 6, path: [[0, -12, 0, 0, 0], [0.545, 0, 0, 0, 0], [1, 10, 0, 0, 0]], via: [[0, 7], [0.545, 2], [1, 8]] },
            { id: "e", dwell_ticks: 1, travel_ticks: 6, path: [[0, 10, 0, 0, 0], [0.455, 0, 0, 0, 0], [1, -12, 0, 0, 0]], via: [[0, 8], [0.455, 2], [1, 7]] },
          ],
        },
      },
      bodies: {
        tram_a: { at: [-12, 0, 0, 0], size: [4, 1, 1.2], profile: "tram", service: { line: "tram1", start: "w" } },
      },
      instruments: { planner: { kind: "route_planner", latency: "1s", refresh: "5s" } },
      access: {
        drv: { senses: ["sense:agenda", "sense:here", "sense:instrument/planner"], affordances: ["affordance:go"], profile: "car" },
        ped: { senses: ["sense:agenda", "sense:here"], affordances: ["affordance:go"], profile: "walk" },
      },
      policies: {
        drv_pol: { kind: "goal_seeker", estimate: "planner", planner: "planner", margin: "0s", modes: { car: 1, walk: 0.4 } },
        ped_pol: { kind: "goal_seeker", margin: "0s" },
      },
      cohorts: {
        drivers: {
          count: 1, seed: "drv-1", access: "drv", policy: "drv_pol", start: "origin",
          anchors: { origin: ["home"], dest: ["office"] },
          goals: [
            { at: "dest", by: "00:00", stay: "3s" },
            { at: "origin", not_before: "00:01", by: "00:02" },
          ],
        },
        walkers: {
          count: 8, seed: "ped-1", access: "ped", policy: "ped_pol", start: "n",
          anchors: { n: ["ped_n"], s: ["ped_s"] },
          goals: [
            { at: "s", by: "00:00", stay: "1s" },
            { at: "n", by: "00:00", stay: "1s" },
            { at: "s", by: "00:00", stay: "1s" },
            { at: "n", by: "00:00", stay: "1s" },
          ],
        },
      },
    };

    const runScenario = (withCrossingTraffic: boolean) => {
      const copy = structuredClone(scenario);
      if (!withCrossingTraffic) {
        delete (copy as { services?: unknown }).services;
        delete (copy as { bodies?: unknown }).bodies;
        delete (copy.cohorts as { walkers?: unknown }).walkers;
      }
      const session = createSession({
        world: stringify(copy),
        manifests: {},
        seed: "crossing-yield-1",
        organizationRoot: "",
        publicVariables: [],
        places: copy.places,
        cohortIds: Object.keys(copy.cohorts),
        minutesPerTick: 1 / 60,
        settings: { version: 1, warnings: [], world: "Simfile", ticks: 140, worldOnly: true, startMinute: 480 },
      });
      assert.deepEqual(session.warnings, []);
      let sawRedWait = false, sawParked = false, sawReclaimed = false, crossedAt = -1;
      for (let t = 0; t < 130; t++) {
        const step = session.step();
        const drv = step.frame.agents.find((a) => a.id.startsWith("drivers."));
        if (drv?.mode === "car" && drv.navigation === "waiting") sawRedWait = true;
        if (crossedAt < 0 && drv?.mode === "car" && (drv.at?.[0] ?? -99) > 0.5) crossedAt = t;
        for (const ev of step.events) {
          if (ev.kind === "profile.switched" && String(ev.actor).startsWith("drivers.")) {
            const p = ev.payload as { from?: string; to?: string; parked?: boolean; reclaimed?: boolean } | undefined;
            if (p?.from === "car" && p?.to === "walk" && p?.parked) sawParked = true;
            if (p?.from === "walk" && p?.to === "car" && p?.reclaimed) sawReclaimed = true;
          }
        }
      }
      return { sawRedWait, sawParked, sawReclaimed, crossedAt };
    };
    const solo = runScenario(false);
    const shared = runScenario(true);
    assert.ok(shared.sawRedWait, "car waits at closed cyclic signal opening");
    assert.ok(solo.crossedAt > 0 && shared.crossedAt > solo.crossedAt, `car yields at shared pedestrian/tram crossing (solo t=${solo.crossedAt}, shared t=${shared.crossedAt})`);
    assert.ok(shared.sawParked, "car parks in rest_capacity lot and switches to walk");
    assert.ok(shared.sawReclaimed, "driver returns to lot and reclaims parked car");
  });
});
