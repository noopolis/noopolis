import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { cityMesh } from "./city-mesh.ts";
import { detailedCrash } from "./street-car-traffic.ts";
import { recoveryParts, hazards } from "./street-recovery.ts";
import type { TrafficItem } from "./scene-input.ts";

const body: TrafficItem = { at: [3, .31, 0], turn: [1, 0], scale: 1, step: 0, ink: [1, 1, 1], mesh: cityMesh() };
const truck = (amber: boolean, reach = 0): TrafficItem => ({
  ...body, tow: { kind: "flatbed", amber, loaded: !reach, reach, height: .96 },
});
const span = (item: TrafficItem, axis: number) => {
  const values = item.mesh.vertices.filter((_, n) => n % 6 === axis);
  return Math.max(...values) - Math.min(...values);
};

test("a recovery truck has a clear deck, amber lamps and space for a delivery vehicle", () => {
  const [on] = recoveryParts(truck(true)), [off] = recoveryParts(truck(false));
  assert.equal(on!.scale, 1 / CITY_UNIT);
  assert.ok(span(on!, 0) > 8.9 && span(on!, 2) > 2.2);
  assert.notDeepEqual(on!.mesh.vertices, off!.mesh.vertices);
  assert.equal(on!.mesh, recoveryParts(truck(true))[0]!.mesh);
  const winch = recoveryParts(truck(true, 4));
  assert.equal(winch.length, 2);
  assert.ok(winch[1]!.at[0]! < 1 && winch[1]!.at[1]! > .7);
});

test("a roadside triangle replaces the signal placeholder and four hazards bracket each body", () => {
  const triangle = { ...body, tow: { kind: "triangle" } as const };
  for (const eye of [undefined, [1, 1, 1]]) {
    const { rest } = detailedCrash([truck(true), triangle], eye);
    assert.equal(rest.length, 2);
    assert.ok(span(rest[0]!, 1) > 2.9);
    assert.ok(span(rest[1]!, 1) > .5 && span(rest[1]!, 1) < .7);
    assert.ok(rest.every(item => item.mesh !== body.mesh));
  }
  const blink = hazards(body, { nose: 1.94, tail: -1.95, half: .8125, track: 1.37, mass: 1040, axles: [1.13, -1.38] });
  assert.ok(span(blink, 0) > 3.7 && span(blink, 2) > 1.6);
});
