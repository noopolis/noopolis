import assert from "node:assert/strict";
import { test } from "vitest";
import { eyeCamera, roadVehicleSize } from "../layout/index.ts";
import type { TrafficItem } from "./scene-input.ts";
import { STREET_CAR_SPECS } from "./street-car-catalog.ts";
import { drivingLook, StreetDrivers } from "./street-car-drive.ts";
import { StreetCarView } from "./street-car-view.ts";

const drive = (model: string, id = "17", z = 2) => ({
  id, model, at: [0, 0, z], turn: [1, 0], step: 0, ink: [.3, .4, .5], scale: 1, mesh: { radius: 1 } as TrafficItem["mesh"],
  fleet: { pose: { driver: "driver", passengers: ["rider"] }, road: { taxi: { body: "#ffe325" }, van: { main: "#eeeeef" } }, braking: true, signal: -1 },
} as const);
const eye = eyeCamera([0, .66, 0], Math.PI, 0, 70, 1200, 800);

test("a moving taxi uses one saloon, the local paint, the brake switch and its two occupants", () => {
  const view = new StreetDrivers(), traffic = [drive("taxi"), drive("bus"), drive("car", "beyond-view", 5000), drive("van", "behind", -6)];
  assert.equal(view.take(traffic, "tokyo", eye, () => false), traffic);
  assert.equal(view.vehicles.size, 0);
  assert.deepEqual(view.take(traffic, "tokyo", eye, () => true), traffic.slice(1));
  assert.equal(view.vehicles.size, 1);
  const [taxi] = view.vehicles.keys();
  assert.ok(taxi?.right && taxi.moving && taxi.braking && taxi.taxi);
  assert.equal(taxi.signal, -1);
  assert.equal(taxi.id, "saloon-mid");
  assert.equal(taxi.paintHex, 0xffe325);
  view.seat(taxi);
  assert.deepEqual(view.riders.map((r) => r.character?.id), ["driver", "rider"]);
  assert.equal(view.riders[0]!.character?.grip, "wheel");
  assert.equal(view.riders[1]!.character?.grip, undefined);
});

test("street traffic uses the local car pool, even in cities without surveyed parking", () => {
  const view = new StreetDrivers();
  const traffic = Array.from({ length: 16 }, (_, i) => drive(i < 12 ? "car" : "van", String(i)));
  for (const city of ["new-york", "tokyo", "buenos-aires", "berlin"]) {
    assert.equal(view.take(traffic, city, eye, () => true).length, 0);
    const ids = new Set([...view.vehicles.keys()].map((car) => car.id));
    assert.equal(ids.has("box-city"), city === "tokyo");
    assert.equal(ids.has("pickup-crew"), false);
    assert.equal(ids.has("suv-large"), false);
    for (const [car, item] of view.vehicles) {
      const slot = roadVehicleSize(item.model), body = STREET_CAR_SPECS[car.id];
      assert.ok(body.lengthM <= slot.length && body.widthM <= slot.width, car.id);
      if (item.model === "van") assert.equal(body.category, "van");
    }
    assert.equal(ids.has("hatch-classic"), city === "buenos-aires");
  }
});

test("switching distance keeps the loaded car on screen with independent taxi, brake and indicator lights", async () => {
  const { StreetCarLayer } = await import("./street-car-layer.ts");
  const layer = new StreetCarLayer();
  const far = [drive("taxi", "same", 11)], close = [drive("taxi", "same", 7)];
  const inner = layer as unknown as { batches: Map<string, { count: number; paint: { getW(index: number): number } }> };
  try {
    assert.equal(layer.drive(far, "berlin", eye), far);
    for (let i = 0; i < 80 && layer.drive(far, "berlin", eye).length; i++) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(layer.drive(far, "berlin", eye), []);
    assert.deepEqual(layer.drive(close, "berlin", eye), []);
    layer.emit([], eye, { gain: [1, 1, 1], glow: 1 }, []);
    const batch = inner.batches.get("saloon-mid:mid");
    assert.equal(batch?.count, 1);
    assert.equal(batch.paint.getW(0), -13);
  } finally { layer.dispose(); }
});

test("the canal fleet follows registrations while preserving distinct shades for adjacent bays", async () => {
  const { registeredPaint } = await import("./street-car-catalog.ts");
  const counts = new Map<number, number>();
  for (let i = 0; i < 1000; i++) {
    const paint = registeredPaint(i, 5);
    counts.set(paint, 1 + (counts.get(paint) ?? 0));
    assert.notEqual(paint, registeredPaint(i, 6));
  }
  assert.equal((counts.get(0x383a3e) ?? 0) + (counts.get(0x73767a) ?? 0) + (counts.get(0xa2a6a8) ?? 0), 332);
  assert.deepEqual([0x1a1b20, 0xcacbc9, 0x18233b, 0x1b302c, 0x5d1529].map(key => counts.get(key)), [251, 151, 122, 75, 38]);
});

test("the renderer waits until a moving or parked body first enters the picture", () => {
  const view = new StreetCarView({} as never);
  const frame = (z: number, glows?: readonly object[]): Parameters<StreetCarView["draw"]> => [{ view: eye, lighting: { glows }, backdrop: { tiles: [{ tile: { cars: [{ at: [0, 0, z] }] } }] } } as never, [], null, () => {}];
  const draw = (z: number) => view.draw(...frame(z));
  try {
    assert.equal(view.loading, false);
    draw(-8);
    draw(80);
    view.drive([drive("bus"), drive("van", "beyond-view", 5000)], "berlin", eye);
    assert.equal(view.loading, false);
    draw(8);
    assert.equal(view.loading, true);
  } finally { view.dispose(); }

  // The light a tram throws on the road at night is drawn by the same layer.
  const lit = new StreetCarView({} as never);
  try {
    lit.draw(...frame(80, [{}]));
    assert.equal(lit.loading, true);
  } finally { lit.dispose(); }

  const road = new StreetCarView({} as never);
  try {
    road.drive([drive("car", "far", 25)], "berlin", eye);
    assert.equal(road.loading, true);
  } finally { road.dispose(); }
});

test("the same moving car keeps its type and paint at every range and in a crowd", () => {
  const view = new StreetDrivers();
  for (const city of ["amsterdam", "berlin", "new-york"]) {
    const cars = (z: number) => Array.from({ length: 60 }, (_, i) => drive(i % 3 ? "car" : "van", String(i), z));
    const choices = (z: number) => {
      assert.deepEqual(view.take(cars(z), city, eye, () => true), []);
      return [...view.vehicles.keys()].map(({ id, paintHex }) => [id, paintHex]);
    };
    const close = choices(2);
    for (const z of [11, 19.99, 20.01, 25, 30, 75]) assert.deepEqual(choices(z), close);
  }
});

test("cars that follow each other on one line do not look alike three in a row", () => {
  for (const city of ["berlin", "paris", "new-york", "tokyo"]) for (let line = 0; line < 40; line++) {
    // Along a line the numbers step by neighbouring Fibonacci numbers, forward and back.
    for (const [on, back] of [[2, 1], [5, 8], [34, 21], [34, 55], [89, 55], [89, 144]] as const) for (let first = 10144; first < 10200; first++) {
      // A shade moves all three channels alike, so their differences name the paint.
      const looks = [first, first + on, first + on - back].map((n) => {
        const { id, paintHex } = drivingLook(city, "car", `flow/car/${line}/${n}`), [r, g, b] = [16, 8, 0].map((bit) => paintHex >> bit & 255);
        return `${id} ${r! - g!} ${g! - b!}`;
      });
      const alike = new Set(looks).size === 1;
      assert.equal(alike, false, `${city} line ${line} number ${first}`);
    }
  }
});
