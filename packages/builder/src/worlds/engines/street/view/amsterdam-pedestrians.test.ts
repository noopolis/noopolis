// Amsterdam Crowdmonitor hourly pedestrian counts. Weekday medians for 2 to 13 October 2023.
// https://api.data.amsterdam.nl/v1/crowdmonitor/passanten/?periode=uur&datumUur%5Bgte%5D=2023-10-02T00%3A00%3A00&datumUur%5Blt%5D=2023-10-14T00%3A00%3A00&sensor%5Bin%5D=GACM-04%2CCMSA-GAWW-21%2CGACM-01%2CGACM-03&_pageSize=1000&_sort=id
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "vitest";
import { cityProjection, crowdMember, validateSociety, type PopulationDay } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { engineModule, prepareSession, recordedTick, type LiveStep, type LiveSession, type SessionInput } from "../../../../simulation/live/index.ts";
import { sceneCamera } from "../../../shared/layout/index.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { CLEARANCE, resolvePeople, type PersonPosition } from "../layout/street-crowd-lives.ts";
import { createStreetWalkers } from "./street-walkers.ts";

// Local street tangents follow the mapped footways. Cut a perpendicular screen line through
// each counter, long enough for both sidewalks but short of the next parallel street.
const project = cityProjection([52.3731, 4.8929]);
const counters = [
  ["GACM-04", 52.377014003, 4.898080934, 0.64, -0.77, 1424],
  ["CMSA-GAWW-21", 52.371930003, 4.895599934, 0.88, 0.47, 999],
  ["GACM-01", 52.370525003, 4.891661934, 0.28, -0.96, 270.5],
  ["GACM-03", 52.370566003, 4.892481934, 0.16, -0.99, 362.5],
] as const;

function screenLines() {
  return counters.map(([id, lat, lon, dx, dz, expected]) => {
    const [x, z] = project.project(lat, lon);
    return { id, expected, actual: 0, crosses(path: number[], i: number) {
      const u = path[i - 2]! - x, v = path[i - 1]! - z;
      const a = u * dx + v * dz, b = (path[i]! - x) * dx + (path[i + 1]! - z) * dz;
      if ((a >= 0) === (b >= 0)) return false;
      const t = a / (a - b);
      return Math.abs((u + t * (path[i]! - path[i - 2]!)) * dz - (v + t * (path[i + 1]! - path[i - 1]!)) * dx) <= 4;
    } };
  });
}

function auditIdentity(day: PopulationDay, input: SessionInput) {
  const ids = new Set<string>();
  for (const walk of day.walks) {
    assert.ok(input.places[walk.to], "unknown destination " + walk.to);
    for (const id of walk.members) {
      assert.ok(!ids.has(id), "two legs for " + id);
      ids.add(id);
      const person = crowdMember(day, id);
      assert.ok(person.home && input.places[person.home] && person.role, "missing home or role for " + id);
      assert.equal(person.at, undefined, "already inside " + id);
    }
  }
  return ids.size;
}

test("09:00 Amsterdam travellers have destinations and cross observed streets at weekday volumes", { timeout: 600_000 }, async () => {
  const society = validateSociety(amsterdamSociety());
  const { input, error } = prepareSession(society);
  const city = cityMapScene(society, false, false);
  const walkers = createStreetWalkers(city, society);
  const openingBounds = city.frame || city.bounds;
  const basePose = { yaw: 0.4, tilt: 1.28, zoom: 1, orbitPan: { x: 0, y: 0 } };
  const fullFit = sceneCamera(city.bounds, city.height, basePose, 1220, 752, false).fit;
  const frameFit = sceneCamera(openingBounds, city.height, basePose, 1220, 752, false).fit;
  // Zoom 66 was calibrated to city.bounds for the 78 m Damrak segment below; scale it onto the production
  // opening frame (city.frame) so both frame the same real street scale.
  const cameraAt = (x: number, z: number, yaw: number, zoom = 66) =>
    sceneCamera(openingBounds, city.height, { yaw, tilt: 1.28, zoom: zoom * fullFit / frameFit, orbitPan: { x: 0, y: 0 } }, 1220, 752, false, [x, 0, z]);
  const damrak = cameraAt(143, -179, 0.4);
  const fullBoundsDamrak = sceneCamera(city.bounds, city.height, { yaw: 0.4, tilt: 1.28, zoom: 66, orbitPan: { x: 0, y: 0 } }, 1220, 752, false, [143, 0, -179]);
  assert.ok(city.frame, "Amsterdam sets an urban-core opening frame");
  assert.ok(Math.abs(damrak.scale - fullBoundsDamrak.scale) < 1e-9, "opening frame camera matches full-bounds street scale");
  const rendered = (step: LiveStep, camera = damrak) => {
    const view = walkers.prepare({ camera, crowd: step.frame.crowd, renderTick: step.frame.tick, progress: 1,
      walkers: [], recordedCohortMoving: 0, overlay: undefined, selectedId: null });
    return view.robots.filter(p => {
      if (!p.moving || !p.at) return false;
      const { x, y } = camera.project(p.at);
      return x >= 0 && x < camera.w && y >= 0 && y < camera.h;
    });
  };
  assert.ok(input && input.minutesPerTick, error);
  const engine: { createSession(source: SessionInput): LiveSession } =
    await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const session = engine.createSession(input);
  const start = Math.round((540 - input.settings.startMinute) / input.minutesPerTick);
  while (session.tick < start) session.step();
  const first = session.step();
  const day = first.sample.crowd?.detail;
  assert.ok(day);
  for (const [role, place, expected] of [
    ["cashiers", "kalverstraat-market", 30], ["supermarket-staff", "kalverstraat-market", 50], ["bank-clerks", "herengracht-bank", 20],
  ] as const) {
    let staff = 0;
    for (const [group, row] of Object.entries(day.stays)) {
      if (crowdMember(day, group + ".0").role !== role) continue;
      for (let member = 0; member < row.length; member++) {
        assert.equal(crowdMember(day, group + "." + member).work, place);
        staff++;
      }
    }
    assert.equal(staff, expected, role);
  }
  const overview: PersonPosition[] = [];
  resolvePeople(day, 1, [-Infinity, Infinity, -Infinity, Infinity], [], p => overview.push(p));
  overview.sort((a, b) => a.x - b.x);
  for (let i = 0; i < overview.length; i++) {
    const p = overview[i]!;
    for (let j = i + 1; j < overview.length && overview[j]!.x - p.x < CLEARANCE; j++) {
      const q = overview[j]!;
      assert.ok(Math.hypot(p.x - q.x, p.z - q.z) >= CLEARANCE, p.id + " overlaps " + q.id);
    }
  }
  console.info("Placed pedestrians at 09:00", overview.length);
  const count = auditIdentity(day, input);
  assert.ok(count > 0);
  const lines = screenLines(), visible: number[] = [], hashes: string[] = [];
  const digest = (step: LiveStep) => createHash("sha256").update(recordedTick(step)).digest("hex");
  for (let i = 0; i < Math.round(60 / input.minutesPerTick); i++) {
    const step = i === 0 ? first : session.step();
    if (i < 4) {
      hashes.push(digest(step));
      const bodies = rendered(step);
      visible.push(bodies.length);
      if (i === 0) {
        const ids = bodies.map(body => body.id);
        assert.deepEqual(rendered(step, fullBoundsDamrak).map(body => body.id), ids, "opening frame matches full-bounds Damrak street");
        for (const stream of [bodies, rendered(step, cameraAt(70, -90, 0.4)), rendered(step, cameraAt(-130, 0, 0.25))]) {
          const north = stream.filter(p => Math.sin(p.heading ?? 0) < 0).length;
          console.info("Street view, north and south", north, stream.length - north);
          assert.ok(north > 0 && north < stream.length, "two-way traffic");
        }
        // Negative control: an off-map frustum at the same street zoom culls all moving pedestrians.
        assert.equal(rendered(step, cameraAt(city.bounds[0] - 80, city.bounds[2] - 80, 0.4)).length, 0, "off-camera frustum culls pedestrians");
        rendered(step, cameraAt(0, 0, 0, 1));
        assert.deepEqual(rendered(step).map(body => body.id), ids);
      }
    }
    const detail = step.sample.crowd?.detail;
    assert.ok(detail);
    auditIdentity(detail, input);
    for (const { path, members } of detail.walks) for (let j = 2; j < path.length; j += 2) {
      for (const line of lines) if (line.crosses(path, j)) line.actual += members.length;
    }
  }
  console.info("Amsterdam 09:00", count, "active walkers, hourly crossings", lines.map(line => [line.id, line.actual]));
  // Little's law. At 1.34 m/s each walker spends 58 s on the 78 m segment.
  const expected = counters[0][5] * 78 / (3600 * 1.34);
  console.info("Damrak rendered at 15 second intervals", visible, "expected", expected);
  assert.ok(Math.abs(visible[0]! / expected - 1) <= 0.15, "09:00 rendered density");
  assert.ok(visible.every(n => n > 0), "uninterrupted foot traffic");
  assert.ok(Math.abs(visible.reduce((a, b) => a + b) / visible.length / expected - 1) <= 0.15, "first minute density");
  const missed = lines.filter(line => Math.abs(line.actual - line.expected) > line.expected * 0.15);
  assert.deepEqual(missed.map(({ id, actual, expected }) => [id, actual, expected]), [], "09:00 to 10:00 crossings");

  const jump = engine.createSession(input);
  for (let i = 0; i < 7; i++) jump.step();
  // Clock ticks are zero-based. Seek to the end of the target sample, then resume playback.
  const progress: number[] = [];
  const landed = jump.seekCoarse!(start + 1, 0, step => progress.push(step.frame.tick), 90);
  assert.ok(progress.length > 0 && progress.every(tick => tick < start));
  assert.equal(landed.sample.tick, start);
  assert.deepEqual(hashes.map((_, i) => digest(i ? jump.step() : landed)), hashes, "jump and play at 09:00");
});
