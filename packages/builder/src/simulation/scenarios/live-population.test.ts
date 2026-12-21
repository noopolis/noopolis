import { afterAll, test } from "vitest";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  MAX_WORLD_UTF8_BYTES, compileProject, parseProjectWorld, utf8ByteLength, validatePopulation, validateSociety,
  type Society,
} from "@noopolis/model";
import { populations } from "../../worlds/contract/index.ts";
import { amsterdamSociety, berlinSociety, florenceSociety, parisSociety, tokyoSociety } from "../cities/index.ts";
import { liveSessionFiles } from "../live/live-design.ts";
import { engineModule } from "../live/live-engine.ts";
import { sessionInput } from "../live/live-input.ts";
import type { LiveSession, LiveStep } from "../live/live-runtime.ts";
import type { SessionInput } from "../live/live-types.ts";

interface Engine { createSession(input: SessionInput): LiveSession }

interface CityCrowdCase {
  name: string;
  preset: string;
  make: () => Society;
  namedResidents: number;
  expectedCrowd: number;
  realLines?: boolean;
}

const CITIES: readonly CityCrowdCase[] = [
  { name: "Amsterdam", preset: "population/amsterdam-centre", make: amsterdamSociety, namedResidents: 63, expectedCrowd: 230000, realLines: true },
  { name: "Florence", preset: "population/florence-centro", make: florenceSociety, namedResidents: 48, expectedCrowd: 130000, realLines: true },
  { name: "Paris", preset: "population/paris-centre", make: parisSociety, namedResidents: 68, expectedCrowd: 920000, realLines: true },
  { name: "Berlin", preset: "population/berlin-mitte", make: berlinSociety, namedResidents: 60, expectedCrowd: 360000, realLines: true },
  { name: "Tokyo", preset: "population/tokyo-chiyoda-chuo", make: tokyoSociety, namedResidents: 54, expectedCrowd: 980000, realLines: true },
];

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-pop-test-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const moduleFile = path.join(dir, "engine.mjs");
await writeFile(moduleFile, engineModule());
const { createSession } = (await import(pathToFileURL(moduleFile).href)) as Engine;

for (const city of CITIES) {
  test(`${city.name} preset validates, compiles deterministically under 1 MB, and moves + rides transit at 08:00`, () => {
    const slug = city.preset.replace(/^population\//, "");
    const presetSettings = populations.preset(slug);
    assert.ok(presetSettings, `${city.preset} exists in registry`);
    validatePopulation(presetSettings);

    const project = validateSociety(city.make());
    assert.equal(project.population, city.preset);
    const files = compileProject(project, liveSessionFiles);
    const simfile = String(files["preview/Simfile"]);
    const bytes = utf8ByteLength(simfile);
    assert.ok(bytes > 0 && bytes <= MAX_WORLD_UTF8_BYTES, `${city.name} Simfile is ${bytes} bytes (cap ${MAX_WORLD_UTF8_BYTES})`);

    // Same seed produces byte-identical compiled output.
    assert.equal(String(compileProject(validateSociety(city.make()), liveSessionFiles)["preview/Simfile"]), simfile);

    const world = parseProjectWorld(files, "preview/Simfile").world;
    assert.equal(world.simfile_version, "0.2");
    assert.equal(Object.keys(world.presence ?? {}).length, city.namedResidents);
    assert.equal(world.navigation?.foot_detail, "adaptive");
    assert.equal(world.navigation?.trip_detail, undefined);
    assert.equal(world.instruments?.planner?.kind, "route_planner");

    const placeIds = Object.keys(world.places ?? {});
    assert.ok(placeIds.some((id) => id.startsWith("map-home-")), `${city.name} uses baked-map homes`);
    assert.ok(placeIds.some((id) => id.startsWith("map-work-")), `${city.name} uses baked-map workplaces`);
    assert.ok(placeIds.some((id) => id.startsWith("map-gate-")), `${city.name} uses baked-map transit gateways`);
    if (city.name === "Amsterdam") {
      const start = world.cohorts?.["canal-commuters-planner"]?.anchors?.home;
      // Canal commuters come in on NS trains from the west (their railOrigin), so they set out from its rail portal.
      assert.deepEqual(start, ["map-portal-west-rail"], "commuters start at their rail origin's portal");
      const portal = "map-portal-west-rail", node = world.places?.[portal]?.at;
      assert.ok(typeof node === "number" && Array.isArray(world.navigation?.nodes));
      assert.ok(world.navigation.nodes[node], "the regional rail destination has a pose");
      assert.ok(world.navigation.links?.every(([from, to]) => from !== node && to !== node),
        "a city sidewalk cannot lead directly to an off-map train destination");
      for (const [from, to] of [[portal, "hub-centraal-station"], ["hub-centraal-station", portal]]) {
        assert.ok(Object.values(world.routes ?? {}).some(route =>
          route.from === from && route.to === to && route.mode === "train" && route.ride), "NS connects the portal to Centraal in both directions");
      }
      const visitor = world.cohorts?.["independent-visitors-habit"];
      assert.deepEqual(visitor?.goals?.map(g => typeof g.at === "object" ? "venue" : g.at),
        ["home", "hub-centraal-station", "venue", "venue", "hub-centraal-station", "home"]);
      const resident = world.cohorts?.["outbound-rail-habit"];
      assert.deepEqual(resident?.goals?.map(g => g.at), ["home", "hub-centraal-station", "work", "hub-centraal-station", "home"]);
      assert.ok(!placeIds.some((id) => id.startsWith("map-gate-") && world.places?.[id]?.label === "Rembrandtplein"),
        "the same stop has no separate gateway to walk to");
      assert.ok(Object.values(world.routes ?? {}).some((route) => route.from === "hub-rembrandtplein" && route.ride),
        "the shared gateway still boards real transit");
    }

    const cohorts = Object.entries(world.cohorts ?? {});
    assert.ok(cohorts.length >= 6, `${city.name} has ${cohorts.length} cohorts`);
    const totalCrowd = cohorts.reduce((sum, [, c]) => sum + (c.count ?? 0), 0);
    assert.equal(totalCrowd, city.expectedCrowd);
    const groupedCohorts = cohorts.filter(([, c]) => c.group_size !== undefined);
    assert.ok(groupedCohorts.length >= 4, `${city.name} lowers travelGroups to Simfile group_size cohorts (got ${groupedCohorts.length})`);
    assert.ok(
      groupedCohorts.some(([, c]) => typeof c.group_size === "object" && c.group_size !== null && "uniform" in c.group_size && c.group_size.uniform[0] >= 10),
      `${city.name} lowers guided tours to 10..30 group_size cohorts`,
    );

    const plannerUsers = cohorts
      .filter(([, c]) => c.policy && world.policies?.[c.policy]?.estimate === "planner")
      .reduce((sum, [, c]) => sum + (c.count ?? 0), 0);
    assert.ok(plannerUsers > city.expectedCrowd * 0.2, `${city.name} planner users (${plannerUsers}/${city.expectedCrowd})`);

    // Step the compiled world in the Simfile 0.2 browser engine through 08:00 local time.
    const input = sessionInput(files);
    const minutesPerTick = input.minutesPerTick;
    assert.ok(minutesPerTick);
    const tickAt0800 = Math.round((480 - input.settings.startMinute) / minutesPerTick);
    const session = createSession(input);
    assert.deepEqual(session.warnings, []);

    const opening = session.step();
    const detailed = city.preset === "population/amsterdam-centre";
    assert.equal(opening.sample.crowd?.detail?.version, detailed ? 1 : undefined, city.name + " crowd protocol");
    assert.equal(opening.events.some(e => e.kind === "population.decisions"), detailed, city.name + " decision events");
    const rushStart = Math.max(1, tickAt0800 - Math.round(5 / minutesPerTick));
    assert.ok(session.seekCoarse, "the browser supports jumping to rush hour");
    session.seekCoarse(rushStart);
    let last: LiveStep | undefined;
    while (session.tick <= tickAt0800) last = session.step();
    assert.ok(last);

    const localMinute = Math.round(last.sample.variables["local_minute"] ?? 0);
    assert.ok(Math.abs(localMinute - 480) <= 2, `${city.name} reached 08:00 (got minute ${localMinute})`);

    const travelling = last.frame.crowd?.travelling ?? 0;
    const activeGroups = last.frame.crowd?.groups ?? 0;
    const recordedAgents = last.frame.agents.length;
    // Crowd members ride as group counts: each is a passenger of a service body under its own member id.
    const ridingEntries = (last.sample.bodies ?? []).flatMap((body) =>
      body.service ? (body.passengers ?? []).filter((rider) => rider.includes(".")).map(() => body.service) : []);
    const servicesUsed = [...new Set(ridingEntries)].sort();

    assert.ok(travelling > 300, `${city.name} crowd travelling at 08:00 (got ${travelling})`);
    assert.ok(travelling > (opening.frame.crowd?.travelling ?? 0), `${city.name} adds more outdoor activity at rush hour`);
    assert.ok(activeGroups > 10, `${city.name} active travel groups at 08:00 (got ${activeGroups})`);
    assert.ok(recordedAgents < totalCrowd / 20, `${city.name} keeps recorded frame agents lean under trip_detail=crowd (got ${recordedAgents})`);
    assert.ok(ridingEntries.length > 0, `${city.name} crowd riding city transit at 08:00 (got ${ridingEntries.length})`);
    if (city.realLines) {
      assert.ok(servicesUsed.some((s) => s?.startsWith("line-")), `${city.name} crowd rides real transit lines (${servicesUsed.join(", ")})`);
    }
    assert.ok(servicesUsed.every((s) => !s?.startsWith("lift/")), `${city.name} excludes indoor lifts (${servicesUsed.join(", ")})`);
  }, 180_000);
}
