import assert from "node:assert/strict";
import { it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { PEOPLE_SCALE, ROAD_Y } from "./city-map-levels.ts";
import { HALF_STEP } from "./street-road-curves.ts";
import { buildRoadRoom } from "./street-road-room.ts";
import { appendRoadTrafficPoses, buildSessionRoadTraffic, roadClock } from "./street-traffic-placement.ts";

const nodes: number[] = [], there: number[] = [], back: number[] = [];
for (let i = 0; i <= 10; i++) { nodes.push(i * 50, 0); if (i) { there.push(i - 1, i); back.push(i, i - 1); } }
const half = 14, halves = half.toString(36), width = half * HALF_STEP;
const twoWay = { nodes: nodes.join(","), links: [...there, ...back].join(","), halves: halves.repeat(20) };
const oneWay = { nodes: nodes.join(","), links: there.join(","), halves: halves.repeat(10) };

it("a vehicle may move to the kerb and to the centre line, and into the other half only to pass something parked", () => {
  const room = buildRoadRoom(twoWay, "right")!, wide = .38, z = .6, over = .1 / CITY_UNIT;
  const [left, right, farLeft, farRight] = room(120, z, 0, 1, wide);
  assert.ok(Math.abs(right - (width + over - z - wide)) < 1e-6 && Math.abs(farRight - right) < 1e-6);
  assert.ok(z + left - wide >= -.3 / CITY_UNIT, `${left} crosses the centre`);
  assert.ok(Math.abs(farLeft - (wide - width - over - z)) < 1e-6);
  const across = buildRoadRoom(oneWay, "right")!(120, 0, 0, 1, wide);
  assert.ok(Math.abs(across[0] + across[1]) < 1e-6 && across[0] < -.9, "a one-way street is free to both kerbs");
  assert.equal(buildRoadRoom({ nodes: oneWay.nodes, links: oneWay.links }, "right"), undefined, "an old recording knows no widths");
});

it("cars stay between the kerbs beside parked cars, and one that stands clear of the lane bends nobody's way", () => {
  const scale = PEOPLE_SCALE, laneZ = .56 * scale, edge = width - .18; // it stands partly on the pavement
  const view = buildSessionRoadTraffic({
    signals: [] as never, road: twoWay,
    places: { a: { id: "a", label: "a", kind: "street", at: [200, ROAD_Y, edge], capacity: 1, spots: [[200, ROAD_Y, edge, 0]] } },
  })!;
  const clock = roadClock(), counts = { car: Array(16).fill(30) };
  let passed = 0;
  for (let j = 0; j < 600; j++) {
    const road = clock({ renderTick: j / 30 / 15, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: { from: 0, every: 60, counts } } });
    for (const car of appendRoadTrafficPoses(view, [], { parkedAt: { a: { car: 1 } }, seed: "kerb", ...road }, [-1e6, 1e6, -1e6, 1e6], road.tick, scale, "city")) {
      if (!car.id?.startsWith("flow/")) continue;
      const [x, , z] = car.at!;
      if (x! < 25 || x! > 475) continue; // where the street ends they turn round
      const own = Math.cos(car.heading!) > 0 ? z! : -z!;
      assert.ok(own + .38 <= width + .02 && own - .38 >= -.3 / CITY_UNIT, `${car.id} at ${x!.toFixed(1)}, ${z!.toFixed(2)}`);
      if (Math.abs(x! - 200) < 2 && own === z) { passed++; assert.ok(Math.abs(z! - laneZ) < .5, `${car.id} swings out to ${z!.toFixed(2)}`); }
    }
  }
  assert.ok(passed > 20, `${passed} passed it`);
});
