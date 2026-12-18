// Verifies Pompeii AD 79 society validity, real P-LOD address binding, required Forum places,
// Simfile byte budget, and believable daytime + modest night movement (08:00, 13:00, 19:00, 22:30).
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, test } from "vitest";
import { parse } from "yaml";
import { MAX_WORLD_UTF8_BYTES, cityProjection, compileProject, minuteOf, utf8ByteLength, validateSociety } from "@noopolis/model";
import { cityMapLayout, cityMapScene, streetLocator } from "../../worlds/contract/index.ts";
import { engineModule, liveSessionFiles, sessionInput, type LiveSession, type SessionInput } from "../live/index.ts";
import { pompeiiPlaces } from "./pompeii-places.ts";
import { pompeiiHouseholds } from "./pompeii-residents.ts";
import { pompeiiSociety } from "./pompeii-society.ts";

interface Engine { createSession(input: SessionInput): LiveSession }

const POMPEII_ORIGIN: readonly [number, number] = [40.75095, 14.4886];
const REQUIRED_FORUM_PLACE_IDS = [
  "vii-7-31-mensa-ponderaria",
  "vii-7-29-forum-holitorium",
  "vii-9-3-public-lares",
  "vii-9-2-temple-of-vespasian",
  "viii-3-32-comitium",
  "vii-4-1-fortuna-augusta",
  "viii-1-3-temple-of-venus",
  "vii-12-18-lupanar",
  "vii-5-17-thermopolium",
  "vii-9-33-thermopolium",
  "vii-2-33-thermopolium",
  "vii-2-20-bakery-priscus",
  "vii-12-15-caupona-paris",
  "vii-1-49-taberna-chryseros",
] as const;

function pointInsideRing(pt: readonly [number, number], ring: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!;
    const [xj, zj] = ring[j]!;
    if ((zi > pt[1]) !== (zj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-pompeii-test-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const moduleFile = path.join(dir, "engine.mjs");
await writeFile(moduleFile, engineModule());
const { createSession } = (await import(pathToFileURL(moduleFile).href)) as Engine;

test("Pompeii binds every household to its real P-LOD address and includes every required Forum place", () => {
  const society = validateSociety(pompeiiSociety());
  const placeIds = new Set(pompeiiPlaces.map((p) => p.id));
  for (const id of REQUIRED_FORUM_PLACE_IDS) {
    assert.ok(placeIds.has(id), "required Forum district place present: " + id);
  }
  const layout = cityMapLayout(society);
  const projection = cityProjection(POMPEII_ORIGIN);
  const claimed = new Map<number, string>();

  for (const home of pompeiiHouseholds) {
    const site = layout.sites.get(home.id);
    assert.ok(site?.building, `household ${home.id} (${home.address}) bound to a map building`);
    const pt = projection.point([home.mapAt[0], home.mapAt[1]]);
    assert.ok(
      pointInsideRing(pt, site.building.rings[0] ?? []),
      `household ${home.id} (${home.address}) bound to building #${site.building.index} containing its P-LOD point`,
    );
    assert.equal(claimed.get(site.building.index), undefined, `building #${site.building.index} unique to ${home.id}`);
    claimed.set(site.building.index, home.id);
  }

  for (const place of pompeiiPlaces) {
    const site = layout.sites.get(place.id);
    if (place.outdoor) {
      assert.ok(site?.cover, `outdoor place ${place.id} bound to a map cover`);
      continue;
    }
    assert.ok(site?.building, `place ${place.id} (${place.address}) bound to a map building`);
    assert.equal(claimed.get(site.building.index), undefined, `building #${site.building.index} unique to ${place.id}`);
    claimed.set(site.building.index, place.id);
  }

  // Pilot district bbox: lon 14.4822..14.4884, lat 40.7479..40.7512.
  const inDistrict = (ll: readonly [number, number]): boolean =>
    ll[1] >= 14.4822 && ll[1] <= 14.4884 && ll[0] >= 40.7479 && ll[0] <= 40.7512;
  const districtHomes = pompeiiHouseholds.filter((h) => inDistrict(h.mapAt));
  assert.ok(districtHomes.length >= 16, `at least 16 households in Forum district (got ${districtHomes.length})`);
  const districtResidents = districtHomes.reduce((sum, h) => sum + h.members.length, 0);
  assert.ok(districtResidents >= 48, `at least 48 named residents in Forum district (got ${districtResidents})`);

  // Unhidden Temple of Venus and housekit service stops (thermopolia + Lupanar) bind to their exact plots.
  assert.equal(layout.sites.get("viii-1-3-temple-of-venus")?.building?.name, "Temple of Venus");
  const scene = cityMapScene(society);
  const locate = streetLocator(scene, society, (key) => ({ site: scene.places.get(key) }));
  for (const [placeId, staffId, guestId] of [
    ["vii-5-17-thermopolium", "tullia-tullius", "marcus-gavius-rufus"],
    ["vii-2-33-thermopolium", "optata-optatio", "lucius-caecilius-capella"],
    ["vii-12-18-lupanar", "africanus-africanus", "decimus-caprasius-primus"],
  ] as const) {
    const building = scene.buildings.get(placeId);
    assert.ok(building?.serviceStops, `housekit serviceStops wired for ${placeId}`);
    const staffSpot = locate(placeId, staffId);
    const guestSpot = locate(placeId, guestId);
    assert.ok(!staffSpot.offstage && !staffSpot.inside, `${staffId} stands visibly at ${placeId} staff stop`);
    assert.ok(!guestSpot.offstage && !guestSpot.inside, `${guestId} stands visibly at ${placeId} visitor stop`);
    assert.notDeepEqual(staffSpot.at, guestSpot.at, `staff and guest hold distinct stops at ${placeId}`);
  }
});

test("Pompeii AD 79 society compiles under 1 MB and has believable day and night walkers (08:00, 13:00, 19:00, 22:30)", { timeout: 180000 }, () => {
  const society = validateSociety(pompeiiSociety());
  assert.equal(society.worldLayout, "pompeii");
  assert.equal(society.sceneRenderer, "pompeii");
  assert.equal(society.behavior, "behavior/pompeii-ad79");
  assert.ok(society.people.length >= 90, `at least 90 named residents citywide (got ${society.people.length})`);

  const roles = society.people.map((p) => p.role.toLowerCase()).join(" | ");
  for (const keyword of ["decurion", "merchant", "fuller", "baker", "thermopolium", "gladiator", "priest", "steward", "water", "watchman"]) {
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
  const parsed = parse(simfile) as { policies?: Record<string, { modes?: Record<string, number> }> };
  assert.ok(Object.values(parsed.policies ?? {}).some((p) => (p.modes?.["walk"] ?? 0) > 0), "crowd policies carry active walking weight");

  const routesEntry = Object.entries(files).find(([name]) => name.endsWith("routes.json"))?.[1];
  const routes = routesEntry ? (JSON.parse(String(routesEntry)) as Record<string, { mode?: string; clearance?: Record<string, { blocked?: boolean }> }>) : {};
  const cartRoutes = Object.values(routes).filter((r) => r.mode === "cart");
  assert.ok(cartRoutes.length >= 20, `compiled cart routes present (got ${cartRoutes.length})`);
  assert.equal(cartRoutes.filter((r) => Object.values(r.clearance ?? {}).some((c) => c.blocked)).length, 0, "no cart routes blocked");

  // Run the live session through 08:00, 13:00, 19:00 and 22:30 to verify daytime and modest night activity.
  const session = createSession(sessionInput(files));
  assert.deepEqual(session.warnings, []);
  const namedIds = new Set(society.people.map((p) => p.id));
  const targetMinutes = [480, 780, 1140, 1350] as const;
  const samples = new Map<number, { crowd: number; named: number }>();
  for (let tick = 0; tick <= 2400; tick++) {
    const step = session.step();
    const minute = Math.floor(step.sample.variables["local_minute"] ?? 0);
    if ((targetMinutes as readonly number[]).includes(minute) && !samples.has(minute)) {
      const crowd = step.frame.crowd?.travelling ?? 0;
      const named = step.sample.transit.filter((t) => namedIds.has(t.agent)).length;
      samples.set(minute, { crowd, named });
    }
    if (samples.size === targetMinutes.length) break;
  }
  for (const [minute, label, minCrowd, minNamed] of [
    [480, "08:00", 250, 4],
    [780, "13:00", 150, 2],
    [1140, "19:00", 200, 4],
    [1350, "22:30", 15, 2],
  ] as const) {
    const sample = samples.get(minute);
    assert.ok(sample, `sampled Pompeii at ${label}`);
    assert.ok(sample.crowd >= minCrowd, `expected crowd >= ${minCrowd} at ${label}, got ${sample.crowd}`);
    assert.ok(sample.named >= minNamed, `expected named >= ${minNamed} at ${label}, got ${sample.named}`);
  }
  // Night crowd stays modest relative to morning daytime peak.
  assert.ok(samples.get(1350)!.crowd < samples.get(480)!.crowd * 0.5, "night crowd at 22:30 stays modest compared to 08:00");
});
