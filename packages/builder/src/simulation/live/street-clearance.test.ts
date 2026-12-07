import assert from "node:assert/strict";
import { test } from "vitest";
import { parseProjectWorld } from "@noopolis/model";
import { amsterdamGrid, registryWorld } from "../catalog/index.ts";
import { liveSessionFiles } from "./live-design.ts";
import { romanEmpireScene, metropolisScene } from "../../worlds/contract/index.ts";
import { installStreetClearance } from "./street-clearance.ts";
import type { ClearanceSettings } from "./street-clearance.ts";
import type { RoutedPath } from "./live-streets.ts";
import { indoorTripFraction, createStreetRouter } from "../../worlds/contract/index.ts";

type Rows = number[][];
type TestClearance = { body?: string; blocked?: boolean; path?: Rows; reverse_path?: Rows };
type TestRoute = { from: string; to: string; direction: string; travel_ticks?: number; mode?: string; clearance?: Record<string, TestClearance> };
type TestMove = { action: string; route: string; agent: string; to: string; with?: string[] };
type TestBody = { place?: string; at?: number[]; size?: number[]; service?: unknown };
type TestWorld = {
  places: Record<string, object>;
  presence: Record<string, string>;
  routes: { commute: TestRoute } & Record<string, TestRoute>;
  rules: Record<string, { fire: string; when: object; do: TestMove[] }>;
  bodies?: Record<string, TestBody>;
};
const n = (values: number[] | undefined, i: number): number => values?.[i] ?? NaN;
type Sampled = NonNullable<RoutedPath>;
function assertSampled(path: RoutedPath): asserts path is Sampled & { driveRange: NonNullable<Sampled["driveRange"]> } {
  assert.ok(path?.driveRange);
}

test("the full real-city grid fits all private trips in the public browser source budget", () => {
  const project = amsterdamGrid(20, { layout: "metropolis" });
  // Assign 10 distinct households a car commuter so both cars and bicycles are exercised under the 1 MB budget.
  const carHomes = new Set<string>();
  for (const person of project.people) {
    const homeId = person.teamIds[0] ?? "";
    if (person.householdRole !== "adult" || carHomes.has(homeId) || carHomes.size >= 10) continue;
    carHomes.add(homeId);
    for (const trip of person.trips ?? []) {
      if (trip.id === "out" || trip.id === "back") trip.mode = "Car";
    }
  }
  const files = liveSessionFiles(project, {});
  const session = JSON.parse(String(files["live-session.json"])) as ClearanceSettings & { world: string };
  const source = String(files[session.world]);
  const native = parseProjectWorld(files, session.world).world;
  installStreetClearance(project, native, session);
  const routes = Object.values((native.routes ?? {}) as Record<string, TestRoute>);
  const bodies = Object.entries((native.bodies ?? {}) as Record<string, TestBody>);
  const carRoutes = routes.filter(route => route.mode === "car");
  const bikeRoutes = routes.filter(route => route.mode === "bicycle");
  const privateBodies = bodies.filter(([, body]) => !body.service);
  assert.equal(privateBodies.filter(([id]) => id.startsWith("car:")).length, 10);
  assert.ok(privateBodies.filter(([id]) => id.startsWith("bicycle:")).length > 0);
  assert.ok(carRoutes.length >= 10);
  assert.ok(bikeRoutes.length > 0);
  assert.ok([...carRoutes, ...bikeRoutes].every(route => Object.values(route.clearance ?? {}).every(c => c.body && Number(c.path?.length) > 1)));
  assert.ok(Buffer.byteLength(source) < 1024 * 1024);
});

const home = "home-de-vries",
  office = "zeedijk-press",
  driver = "pieter-de-vries";
const angle = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const settings = (): ClearanceSettings => ({ anchors: { apartment: home, desk: office } });
function world(people = [driver], mode = "car"): TestWorld {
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
function interpolate(rows: Rows, p: number): number[] {
  const i = rows.findIndex((row) => n(row, 0) >= p);
  if (i <= 0) return (rows[i === 0 ? 0 : rows.length - 1] ?? []).slice(1);
  const a = rows[i - 1],
    b = rows[i],
    t = (p - n(a, 0)) / (n(b, 0) - n(a, 0));
  return [1, 2, 3, 4].map((k) => n(a, k) + t * (k === 4 ? angle(n(a, k), n(b, k)) : n(b, k) - n(a, k)));
}

test("native paths hold the real parked car during access walks and follow both directed lanes within 2.5 cm", () => {
  const design = amsterdamGrid(1, { layout: "metropolis" }),
    native = world(),
    config = settings();
  const departure = native.rules["depart_" + driver]?.do[0];
  const passenger = design.people[1];
  assert.ok(departure && passenger);
  departure.with = [passenger.id];
  const original = structuredClone(native.rules);
  assert.equal(installStreetClearance(design, native, config), true);
  assert.deepEqual(native.rules, original);
  const id = "car:" + driver,
    body = native.bodies?.[id],
    clearance = native.routes.commute.clearance?.[driver];
  assert.ok(body && clearance?.path && clearance.reverse_path);
  assert.deepEqual(Object.keys(native.bodies ?? {}), [id]);
  assert.equal(clearance.body, id);
  assert.equal(body.place, "apartment");
  const slots = config.parking?.[id];
  assert.ok(slots && slots[home] && slots[office] && slots[home] !== slots[office]);
  const router = createStreetRouter(metropolisScene(design));
  assert.deepEqual(body.at, clearance.path[0]?.slice(1));
  for (const [a, b, rows] of [
    [home, office, clearance.path],
    [office, home, clearance.reverse_path],
  ] as const) {
    const path = router(a, b, "car", { vehicleId: id, fromParking: slots[a], toParking: slots[b] }) as RoutedPath;
    assertSampled(path);
    assert.equal(rows[0]?.[0], 0);
    assert.equal(rows.at(-1)?.[0], 1);
    assert.deepEqual(rows[0]?.slice(1), rows[1]?.slice(1));
    assert.deepEqual(rows.at(-1)?.slice(1), rows.at(-2)?.slice(1));
    assert.ok(rows.length < 100, "straight segments need only endpoints");
    assert.ok(rows.every((r, i) => !i || n(r, 0) > n(rows[i - 1], 0)));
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
      const error = Math.hypot(...expected.at.map((v, k) => v - n(actual, k)));
      assert.ok(error <= 0.025, "native straight interpolation deviated " + error + " m");
      assert.ok(Math.abs(angle(expected.heading, n(actual, 3))) < 0.025, "body yaw agrees with the street tangent");
    }
  }
  assert.deepEqual(clearance.path.at(-1)?.slice(1), clearance.reverse_path[0]?.slice(1));
  assert.equal(installStreetClearance(design, native, config), false);
});

test("only available starting bays get bodies, occupied destination bays can queue, and allocation is deterministic", () => {
  const design = amsterdamGrid(1, { layout: "metropolis" }),
    city = metropolisScene(design),
    router = createStreetRouter(city);
  const capacity = router.parkingSpaces(home).filter((s) => s.kind !== "bicycle").length;
  const people = Array.from({ length: capacity + 2 }, (_, i) => "pilot-" + String(i).padStart(2, "0"));
  const first = design.people[0];
  assert.ok(first);
  for (const id of people) design.people.push({ ...structuredClone(first), id, name: id });
  const native = world(people),
    reversed = world([...people].reverse()),
    cfg = settings(),
    other = settings();
  assert.equal(installStreetClearance(design, native, cfg), true);
  assert.equal(installStreetClearance(design, reversed, other), true);
  assert.deepEqual(cfg.parking, other.parking);
  assert.deepEqual(native.routes.commute.clearance, reversed.routes.commute.clearance);
  assert.equal(Object.keys(native.bodies ?? {}).length, capacity);
  const initial = new Set(Object.values(cfg.parking ?? {}).map((place) => place[home]));
  assert.equal(initial.size, capacity);
  assert.ok(
    Object.values(cfg.parking ?? {}).every((s) => initial.has(s[office])),
    "all arrivals must share occupied space",
  );
  assert.equal(Object.values(native.routes.commute.clearance ?? {}).filter((c) => c.blocked).length, 2);
});

test("authored bodies and clearance declarations are kept and unmapped car moves fail closed", () => {
  const design = amsterdamGrid(1, { layout: "metropolis" }),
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
  assert.deepEqual(unknown.routes.commute.clearance?.[driver], { blocked: true });
  assert.equal(unknown.bodies, undefined);
  const bus = world([driver], "bus");
  assert.equal(installStreetClearance(design, bus, cfg), false);
  assert.equal(bus.routes.commute.clearance, undefined);
});

test("a Roman cart follows the composed regional road and the turnaround at the provincial gate", () => {
  const design = registryWorld("society/roman-empire"),
    lead = design.people[0]?.id ?? "",
    id = "cart:" + lead;
  const native = world([lead], "cart");
  native.routes.commute.direction = "one_way";
  const from = "rome-household",
    to = "ostia-workplace",
    config: ClearanceSettings = { anchors: { apartment: from, desk: to } };
  installStreetClearance(design, native, config);
  const data = native.routes.commute.clearance?.[lead],
    car = native.bodies?.[id],
    slots = config.parking?.[id];
  assert.ok(data?.path && car && slots);
  const rows = data.path;
  assert.equal(data.body, id);
  assert.equal(car.size?.[0], 3.18);
  const plan = (createStreetRouter(romanEmpireScene(design))(from, to, "cart", {
    vehicleId: id,
    fromParking: slots[from],
    toParking: slots[to],
  }) as RoutedPath);
  assertSampled(plan);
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
    const actual = interpolate(rows, p);
    assert.ok(Math.abs(angle(expected.heading, n(actual, 3))) < 0.025);
    assert.ok(Math.hypot(...expected.at.map((v, k) => v - n(actual, k))) < 0.025);
  }
});

test("bicycles emit slim road clearance bodies and reserve parked slots at origin and destination", () => {
  const design = amsterdamGrid(1, { layout: "metropolis" }),
    native = world([driver], "bicycle"),
    config = settings();
  assert.equal(installStreetClearance(design, native, config), true);
  const id = "bicycle:" + driver,
    body = native.bodies?.[id],
    clearance = native.routes.commute.clearance?.[driver];
  assert.ok(body && clearance?.path && clearance.reverse_path);
  assert.equal(clearance.body, id);
  assert.equal(body.place, "apartment");
  assert.ok(Array.isArray(body.size) && Number(body.size[0]) < 2.0 && Number(body.size[1]) < 0.8);
  const slots = config.parking?.[id];
  assert.ok(slots && slots[home] && slots[office] && slots[home] !== slots[office]);
  assert.deepEqual(body.at, clearance.path[0]?.slice(1));
  assert.deepEqual(clearance.path.at(-1)?.slice(1), clearance.reverse_path[0]?.slice(1));
  assert.deepEqual(clearance.reverse_path.at(-1)?.slice(1), body.at);
});
