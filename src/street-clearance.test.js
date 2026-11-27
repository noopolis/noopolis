import assert from "node:assert/strict";
import test from "node:test";
import { parse, stringify } from "yaml";
import { canalMetropolis } from "./canal-ward.js";
import { liveSessionFiles } from "./live-design.js";
import { romanEmpire } from "./roman-empire-preset.js";
import { romanEmpireScene } from "./roman-empire-scene.js";
import { installStreetClearance } from "./street-clearance.js";
import { indoorTripFraction } from "./street-clearance-path.js";
import { metropolisScene } from "./street-models.js";
import { createStreetRouter } from "./street-paths.js";

test("the 200-resident preset fits all private trips in the public browser source budget", () => {
  const project = canalMetropolis();
  const files = liveSessionFiles(project, {});
  const session = JSON.parse(files["live-session.json"]);
  const native = parse(files[session.world]);
  installStreetClearance(project, native, session);
  const routes = Object.values(native.routes).filter(route => route.mode === "car");
  assert.equal(Object.values(native.bodies).filter(body => !body.service).length, 10);
  assert.equal(routes.length, 20);
  assert.ok(routes.every(route => Object.values(route.clearance).every(c => c.body && c.path.length > 1)));
  assert.ok(Buffer.byteLength(stringify(native, { lineWidth: 0 })) < 1024 * 1024);
});

const home = "home-alder",
  office = "lockside-works",
  driver = "relay-001";
const angle = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const settings = () => ({ anchors: { apartment: home, desk: office } });
function world(people = [driver], mode = "car") {
  return {
    places: { apartment: {}, desk: {} },
    presence: Object.fromEntries(people.map((id) => [id, "apartment"])),
    routes: { commute: { from: "apartment", to: "desk", direction: "bidirectional", travel_ticks: 3, mode } },
    rules: Object.fromEntries(
      people.map((actor) => [
        "depart_" + actor,
        { fire: "once", when: { tick: 4 }, do: [{ action: "move", route: "commute", agent: actor, to: "desk" }] },
      ]),
    ),
  };
}
function interpolate(rows, p) {
  const i = rows.findIndex((row) => row[0] >= p);
  if (i <= 0) return rows[i === 0 ? 0 : rows.length - 1].slice(1);
  const a = rows[i - 1],
    b = rows[i],
    t = (p - a[0]) / (b[0] - a[0]);
  return [1, 2, 3, 4].map((k) => a[k] + t * (k === 4 ? angle(a[k], b[k]) : b[k] - a[k]));
}

test("native paths hold the real parked car during access walks and follow both directed lanes within 2.5 cm", () => {
  const design = canalMetropolis(1),
    native = world(),
    config = settings();
  native.rules["depart_" + driver].do[0].with = [design.people[1].id];
  const original = structuredClone(native.rules);
  assert.equal(installStreetClearance(design, native, config), true);
  assert.deepEqual(native.rules, original);
  const id = "car:" + driver,
    body = native.bodies[id],
    clearance = native.routes.commute.clearance[driver];
  assert.deepEqual(Object.keys(native.bodies), [id]);
  assert.equal(clearance.body, id);
  assert.equal(body.place, "apartment");
  const slots = config.parking[id];
  assert.ok(slots[home] && slots[office] && slots[home] !== slots[office]);
  const router = createStreetRouter(metropolisScene(design));
  assert.deepEqual(body.at, clearance.path[0].slice(1));
  for (const [a, b, rows] of [
    [home, office, clearance.path],
    [office, home, clearance.reverse_path],
  ]) {
    const path = router(a, b, "car", { vehicleId: id, fromParking: slots[a], toParking: slots[b] });
    assert.equal(rows[0][0], 0);
    assert.equal(rows.at(-1)[0], 1);
    assert.deepEqual(rows[0].slice(1), rows[1].slice(1));
    assert.deepEqual(rows.at(-1).slice(1), rows.at(-2).slice(1));
    assert.ok(rows.length < 100, "straight segments need only endpoints");
    assert.ok(rows.every((r, i) => !i || r[0] > rows[i - 1][0]));
    for (let i = 0; i <= 2500; i++) {
      const p = i / 2500;
      const d = ((p - indoorTripFraction) / (1 - 2 * indoorTripFraction)) * path.length;
      const expected =
        d <= path.driveRange.start
          ? path.driveRange.entry
          : d >= path.driveRange.end
            ? path.driveRange.exit
            : path.atDistance(d);
      const actual = interpolate(rows, p);
      const error = Math.hypot(...expected.at.map((v, k) => v - actual[k]));
      assert.ok(error <= 0.025, "native straight interpolation deviated " + error + " m");
      assert.ok(Math.abs(angle(expected.heading, actual[3])) < 0.025, "body yaw agrees with the street tangent");
    }
  }
  assert.deepEqual(clearance.path.at(-1).slice(1), clearance.reverse_path[0].slice(1));
  assert.equal(installStreetClearance(design, native, config), false);
});

test("only available starting bays get bodies, occupied destination bays can queue, and allocation is deterministic", () => {
  const design = canalMetropolis(1),
    city = metropolisScene(design),
    router = createStreetRouter(city);
  const capacity = router.parkingSpaces(home).length;
  const people = Array.from({ length: capacity + 2 }, (_, i) => "pilot-" + String(i).padStart(2, "0"));
  for (const id of people) design.people.push({ ...structuredClone(design.people[0]), id, name: id });
  const native = world(people),
    reversed = world([...people].reverse()),
    cfg = settings(),
    other = settings();
  assert.equal(installStreetClearance(design, native, cfg), true);
  assert.equal(installStreetClearance(design, reversed, other), true);
  assert.deepEqual(cfg.parking, other.parking);
  assert.deepEqual(native.routes.commute.clearance, reversed.routes.commute.clearance);
  assert.equal(Object.keys(native.bodies).length, capacity);
  const initial = new Set(Object.values(cfg.parking).map((place) => place[home]));
  assert.equal(initial.size, capacity);
  assert.ok(
    Object.values(cfg.parking).every((s) => initial.has(s[office])),
    "all arrivals must share occupied space",
  );
  assert.equal(Object.values(native.routes.commute.clearance).filter((c) => c.blocked).length, 2);
});

test("authored bodies and clearance declarations are kept and unmapped car moves fail closed", () => {
  const design = canalMetropolis(1),
    native = world(),
    cfg = settings();
  const supplied = {
    body: "my-car",
    path: [
      [0, 1, 0, 1, 0.3],
      [1, 2, 0, 2, 0.6],
    ],
  };
  native.routes.commute.clearance = { [driver]: supplied };
  native.bodies = { "my-car": { place: "apartment", at: [1, 0, 1, 0.3], size: [3, 1, 1] } };
  const initial = structuredClone(native);
  assert.equal(installStreetClearance(design, native, cfg), false);
  assert.deepEqual(native, initial);
  const unknown = world(),
    settingsWithGap = { ...settings(), unmapped: ["apartment"] };
  assert.equal(installStreetClearance(design, unknown, settingsWithGap), true);
  assert.deepEqual(unknown.routes.commute.clearance[driver], { blocked: true });
  assert.equal(unknown.bodies, undefined);
  const bus = world([driver], "bus");
  assert.equal(installStreetClearance(design, bus, cfg), false);
  assert.equal(bus.routes.commute.clearance, undefined);
});

test("a Roman cart follows the composed regional road and the turnaround at the provincial gate", () => {
  const design = romanEmpire(),
    lead = design.people[0].id,
    id = "cart:" + lead;
  const native = world([lead], "cart");
  native.routes.commute.direction = "one_way";
  const from = "rome-household",
    to = "ostia-workplace",
    config = { anchors: { apartment: from, desk: to } };
  installStreetClearance(design, native, config);
  const data = native.routes.commute.clearance[lead],
    car = native.bodies[id],
    slots = config.parking[id];
  assert.equal(data.body, id);
  assert.equal(car.size[0], 3.18);
  const plan = createStreetRouter(romanEmpireScene(design))(from, to, "cart", {
    vehicleId: id,
    fromParking: slots[from],
    toParking: slots[to],
  });
  assert.ok(plan.legs.some((leg) => leg.surface === "regional-road"));
  for (let i = 0; i <= 5000; i++) {
    const p = i / 5000,
      distance = ((p - indoorTripFraction) / (1 - 2 * indoorTripFraction)) * plan.length;
    const expected =
      distance <= plan.driveRange.start
        ? plan.driveRange.entry
        : distance >= plan.driveRange.end
          ? plan.driveRange.exit
          : plan.atDistance(distance);
    const actual = interpolate(data.path, p);
    assert.ok(Math.abs(angle(expected.heading, actual[3])) < 0.025);
    assert.ok(Math.hypot(...expected.at.map((v, k) => v - actual[k])) < 0.025);
  }
});
