import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { crash, crashPose, type CarBody } from "../layout/index.ts";
import { cityMesh } from "./city-mesh.ts";
import { detailedCrash } from "./street-car-traffic.ts";
import { crashTilt } from "./street-car-layer.ts";
import { CrashPieces } from "./street-car-pieces.ts";
import { recoveryParts } from "./street-recovery.ts";
import type { BodyTraffic } from "./body-parts.ts";
import type { TrafficItem } from "./scene-input.ts";

const body: TrafficItem = { at: [3, .31, 0], turn: [1, 0], scale: 1, step: 0, ink: [1, 1, 1], mesh: cityMesh() };
const truck = (amber: boolean, reach = 0): TrafficItem => ({
  ...body, tow: { kind: "flatbed", amber, loaded: !reach, reach, height: .96 },
});
const span = (item: TrafficItem, axis: number) => {
  const values = item.mesh.vertices.filter((_, n) => n % 6 === axis);
  return Math.max(...values) - Math.min(...values);
};

test("a recovery truck has a clear deck, amber lamps, translucent glass cab and seated occupants", () => {
  const [on] = recoveryParts(truck(true)), [off] = recoveryParts(truck(false));
  const cab = on as BodyTraffic;
  assert.equal(on!.scale, 1 / CITY_UNIT);
  assert.ok(span(on!, 0) > 8.9 && span(on!, 2) > 2.2);
  assert.notDeepEqual(on!.mesh.vertices, off!.mesh.vertices);
  assert.equal(on!.mesh, recoveryParts(truck(true))[0]!.mesh);
  assert.ok(cab.canopy && cab.canopy.alpha > 0 && cab.canopy.alpha < .6 && cab.canopy.mesh.vertices.length > 0);
  assert.equal(cab.riders?.length, 1);
  const withPassenger = recoveryParts({ ...body, tow: { kind: "flatbed", amber: true, loaded: true, reach: 0, height: .96, passenger: "driver/7" } })[0] as BodyTraffic;
  assert.equal(withPassenger.riders?.length, 2);
  const winch = recoveryParts(truck(true, 4));
  assert.equal(winch.length, 2);
  assert.ok(winch[1]!.at[0]! < 1 && winch[1]!.at[1]! > .7);
});

test("crashTilt keeps all four wheels within 2 cm of the road even on hard impacts", () => {
  for (const [rawDip, rawLean] of [[.12, .08], [-.12, -.08], [.25, .2]]) {
    const [dip, lean, lift] = crashTilt(rawDip!, rawLean!);
    for (const az of [1.65, -1.65]) for (const ax of [-.85, .85]) {
      const wy = lift - Math.sin(dip) * az + Math.sin(lean) * ax;
      assert.ok(Math.abs(wy) <= .02, `wheel at (${ax}, ${az}) moved ${wy.toFixed(4)} m`);
    }
  }
});

test("detailedCrash keeps taxi livery and roof sign and seats a van driver", () => {
  const carShape: CarBody = { half: .82, nose: 1.94, tail: -1.95, mass: 1040, axles: [1.13, -1.38], track: 1.37 };
  const vanShape: CarBody = { half: .99, nose: 2.6, tail: -2.6, mass: 2200, axles: [1.55, -1.65], track: 1.65 };
  const hit = crash({ cars: [{ body: carShape, at: [0, -8], heading: 0, speed: 13 }], things: [{ at: [0, 1], half: [4, 1], heading: 0 }], seed: 9 });
  const taxiItem = { ...body, mode: "taxi", fleet: { pose: {}, road: { carForm: "sedan" as const, carPalette: ["#fff"], van: { main: "#eee", stripe: "#444", trim: "#222" }, taxi: { body: "#f2c12e", sign: "#fff09c", stripe: "#111111" } } },
    damage: { body: carShape, pose: crashPose(hit, 0, hit.rest), right: false, dents: hit.cars[0]!.wreck } };
  const taxiOut = detailedCrash([taxiItem], [1, 1, 1]);
  assert.equal(taxiOut.cars[0]!.paintHex, 0xf2c12e);
  assert.equal(taxiOut.rest.length, 1);
  const vanOut = detailedCrash([{ ...body, mode: "van", damage: { body: vanShape, pose: crashPose(hit, 0, hit.rest), right: false, dents: hit.cars[0]!.wreck } }], [1, 1, 1]);
  assert.equal(vanOut.cars[0]!.id, "van-delivery-a");
  assert.equal(vanOut.riders.length, 1);
});

test("CrashPieces skips stain pool allocation when there are no stains", () => {
  const pieces = new CrashPieces([], CITY_UNIT, { value: [1, 0, 0] }, []);
  assert.equal(pieces.pools.length, 0);
  pieces.dispose();
});

test("a roadside triangle replaces the signal placeholder in every look", () => {
  const triangle = { ...body, tow: { kind: "triangle" } as const };
  for (const eye of [undefined, [1, 1, 1]]) {
    const { rest } = detailedCrash([truck(true), triangle], eye);
    assert.equal(rest.length, 2);
    assert.ok(span(rest[0]!, 1) > 2.9);
    assert.ok(span(rest[1]!, 1) > .5 && span(rest[1]!, 1) < .7);
    assert.ok(rest.every(item => item.mesh !== body.mesh));
  }
});

test("Find keeps the same damaged body as the street camera in the detailed look", () => {
  const shape: CarBody = { half: .82, nose: 1.94, tail: -1.95, mass: 1040, axles: [1.13, -1.38], track: 1.37 };
  const hit = crash({ cars: [{ body: shape, at: [0, -8], heading: 0, speed: 13 }],
    things: [{ at: [0, 1], half: [4, 1], heading: 0 }], seed: 5 });
  const items = [{ ...body, damage: { body: shape, pose: crashPose(hit, 0, hit.rest), right: false, dents: hit.cars[0]!.wreck } }];
  const street = detailedCrash(items, [1, 1, 1]), found = detailedCrash(items, undefined, 9);
  assert.equal(street.cars.length, 1);
  assert.deepEqual(found.cars, street.cars);
  assert.equal(found.rest.length, 0);
  assert.deepEqual(detailedCrash(items, undefined).rest, items);
});

test("two cars in the same crash never share both body model and paint colour", () => {
  const shape: CarBody = { half: .82, nose: 1.94, tail: -1.95, mass: 1040, axles: [1.13, -1.38], track: 1.37 };
  const hit = crash({ cars: [{ body: shape, at: [0, -8], heading: 0, speed: 13 }], things: [{ at: [0, 1], half: [4, 1], heading: 0 }], seed: 5 });
  const wreckA = { ...hit.cars[0]!.wreck, seed: 12 }, wreckB = { ...hit.cars[0]!.wreck, seed: 16 };
  const pair = [
    { ...body, mode: "car", damage: { crashId: 77, body: shape, pose: crashPose(hit, 0, hit.rest), right: false, dents: wreckA } },
    { ...body, mode: "car", damage: { crashId: 77, body: shape, pose: crashPose(hit, 0, hit.rest), right: false, dents: wreckB } },
  ];
  const out = detailedCrash(pair, [1, 1, 1]);
  assert.equal(out.cars.length, 2);
  assert.notEqual(out.cars[0]!.paintHex, out.cars[1]!.paintHex);
  const taxis = pair.map(p => ({ ...p, mode: "taxi" }));
  const taxiOut = detailedCrash(taxis, [1, 1, 1]);
  assert.equal(taxiOut.cars.length, 2);
  assert.notEqual(taxiOut.cars[0]!.paintHex, taxiOut.cars[1]!.paintHex);
  assert.equal(taxiOut.rest.length, 1);
});
