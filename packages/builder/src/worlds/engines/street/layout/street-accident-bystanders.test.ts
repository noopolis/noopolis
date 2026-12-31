import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { setRenderLook } from "../../../core/index.ts";
import { cityMap } from "./city-map-data.ts";
import { provideStreetIndex, provideStreetTile, resetStreetTiles } from "./city-street-tiles.ts";
import { provideSurvey, resetSurvey } from "./city-survey-tiles.ts";
import { carAxes } from "./street-car-geometry.ts";
import { aroundOthers, bystanders } from "./street-accident-bystanders.ts";

test("walkers and bicycles wait outside the cars, without shifting a crossing on a different level", () => {
  const car = { at: [3, .316, 4], mode: "car", heading: 0, moving: true };
  assert.equal(bystanders([car]), undefined);
  const avoid = bystanders([{ ...car, damage: {} }, { ...car, at: [3, .316, 5] }])!;
  const walker = avoid([5, .316, 4, 0], false)!, bike = avoid([3, .316, 4, 0], true)!;
  assert.ok(walker[2]! < 3.32 || walker[2]! > 5.68);
  assert.ok(bike[2]! < 3.06 || bike[2]! > 5.94);
  assert.equal(walker[4], 0);
  assert.equal(avoid([3, 5, 4, 0], false), undefined);
  assert.equal(avoid([8, .316, 4, 0], false), undefined);
});

test("the walker starts beside the door and walks towards the kerb on the local driving side", () => {
  const out = (right: boolean, elapsed: number) => bystanders([{ at: [3, .316, 4], mode: "car", heading: 0,
    damage: { right, driver: { id: "driver/1", elapsed } } }])!.drivers[0]!;
  assert.ok(out(true, 0).moving && out(true, 0).at[2]! < 4);
  assert.ok(out(true, 4).at[2]! < out(true, 0).at[2]!);
  assert.ok(out(false, 4).at[2]! > out(false, 0).at[2]!);
  assert.ok(!out(false, 4).moving);
});

test("a driver steps around a lamp and stops off the road when the pavement is free", () => {
  const town = cityMap("berlin");
  const map = { ...town, ways: [], water: [], rails: [], cover: [], trees: [], buildingsNear: () => [],
    furniture: [{ kind: "lamp" as const, at: [3, 4.73] as [number, number] }] };
  const walk = (elapsed: number) => bystanders([{ at: [3, .316, 4], mode: "car", heading: 0,
    damage: { right: false, driver: { id: "driver/1", elapsed } } }], map)!.drivers[0]!;
  for (const t of [0, .05, .2, .5, 1]) {
    const { at } = walk(t);
    assert.ok(Math.hypot(at[0]! - 3, at[2]! - 4.73) > .21);
  }
  assert.ok(walk(1).at[2]! > 4.7);
});

test("drivers clear concrete barriers, bridge parapets, and wide roads onto off-road pavement", () => {
  const town = cityMap("berlin");
  const map = {
    ...town,
    ways: [
      { kind: "main" as const, flags: 0, layer: 0, lanes: 4, points: [[-20, 4], [20, 4]] as [number, number][] },
      { kind: "steps" as const, flags: 1, layer: 0, lanes: 0, points: [[-1, 6.2], [6, 6.2]] as [number, number][] },
    ],
    barriers: [{ kind: "wall" as const, points: [[-1, 6.8], [6, 6.8]] as [number, number][] }],
    water: [], rails: [], cover: [], trees: [], furniture: [], buildingsNear: () => [],
  };
  const waiting = bystanders([{ at: [3, .316, 4], mode: "car", heading: 0,
    damage: { right: false, driver: { id: "driver/bar", elapsed: 20 } } }], map)!.drivers[0]!;
  assert.ok(!waiting.moving);
  // Must stand completely off the 4-lane carriageway and clear of the steps bridge and wall.
  assert.ok(Math.abs(waiting.at[2]! - 4) > 2.2);
  assert.ok(Math.abs(waiting.at[2]! - 6.2) > .7 || waiting.at[0]! < -1.2 || waiting.at[0]! > 6.2);
});

test("on a street walled in on both sides the driver waits at the edge of the road, found once", () => {
  const town = cityMap("berlin");
  let asked = 0;
  const walls = [2.6, 5.4].map(z => ({ kind: "wall" as const, points: [[-40, z], [40, z]] as [number, number][] }));
  const map = { ...town, ways: [{ kind: "main" as const, flags: 0, layer: 0, lanes: 2, points: [[-40, 4], [40, 4]] as [number, number][] }],
    barriers: walls, water: [], rails: [], cover: [], trees: [], furniture: [], buildingsNear: () => (asked++, []) };
  const damage = { right: false, dents: { crush: new Float32Array(1), way: new Float32Array(1), high: new Float32Array(1), broken: [], seed: 1 }, driver: { id: "driver/walled", elapsed: 30 } };
  const look = () => bystanders([{ at: [3, .316, 4], mode: "car", heading: 0, damage }], map)!.drivers;
  const [waiting] = look();
  assert.ok(waiting && !waiting.moving);
  const off = Math.abs(waiting.at[2]! - 4);
  assert.ok(off > .7 && off < 1.4, `stands ${off} from the middle of the road`);
  const once = asked;
  assert.deepEqual(look(), [waiting]);
  assert.equal(asked, once);
});

test("the driver takes the far door of the cab when a wall shuts the near one, and never walks through the truck", () => {
  const town = cityMap("berlin");
  const walls = [3.15, 5].map(z => ({ kind: "wall" as const, points: [[-40, z], [40, z]] as [number, number][] }));
  const map = { ...town, ways: [{ kind: "main" as const, flags: 0, layer: 0, lanes: 2, points: [[-40, 4], [40, 4]] as [number, number][] }],
    barriers: walls, water: [], rails: [], cover: [], trees: [], furniture: [], buildingsNear: () => [] };
  const truck = { id: "response/tow/1", at: [6.6, .316, 4.3], mode: "van", heading: 0, tow: { kind: "flatbed" as const, wheels: 0 } };
  const steps = Array.from({ length: 40 }, (_, k) => bystanders([{ id: "car", at: [3, .316, 4.3], mode: "car", heading: 0,
    damage: { right: false, driver: { id: "driver/door", elapsed: 90, board: { at: [8.2, 4.9], in: .1 + k * .25 } } } }, truck], map)!.drivers[0]!);
  assert.ok(steps[0]!.moving);
  for (const { at } of steps) assert.ok(Math.abs(at[0]! - 6.6) > 4.5 / CITY_UNIT || Math.abs(at[2]! - 4.3) > 1.12 / CITY_UNIT, `walks through the truck at ${at}`);
});

test("car 0 driver boards the tow truck cab and terrain maps lift drivers to ground height", () => {
  const town = cityMap("berlin");
  const hilly = { ...town, hasTerrain: true, groundOffset: () => 16.5, ways: [], barriers: [], water: [], rails: [], cover: [], trees: [], furniture: [], buildingsNear: () => [] };
  const board = (remaining: number) => bystanders([{ at: [3, 16.9, 4], mode: "car", heading: 0,
    damage: { right: false, driver: { id: "driver/tow", elapsed: 90, board: { at: [7, 4.6], in: remaining } } } }], hilly)!.drivers;
  const walking = board(1.5);
  assert.equal(walking.length, 1);
  assert.ok(walking[0]!.moving);
  assert.ok(Math.abs(walking[0]!.at[1]! - (0.33 + 0.08 + 16.5)) < 1e-4);
  assert.deepEqual(board(0), []);
});

test("drivers walk around Detailed parked cars, poles, and trees on exit and on the way to the tow truck", () => {
  const town = cityMap("berlin");
  const amsMap = {
    ...town, city: "amsterdam", hasTerrain: false,
    ways: [{ kind: "street" as const, flags: 0, layer: 0, lanes: 2, points: [[-10, 4], [20, 4]] as [number, number][] }],
    barriers: [], water: [], rails: [], cover: [], buildingsNear: () => [],
    trees: [[5.6, 6.2] as [number, number]],
    furniture: [{ kind: "lamp" as const, at: [4.2, 5.7] as [number, number] }],
  };
  const carX = 5.4, carZ = 5.2, carYaw = Math.PI / 2;
  const cm = (u: number) => Math.round(u * CITY_UNIT * 100);
  setRenderLook("detailed");
  try {
    provideStreetIndex("amsterdam", { version: 2, unit: CITY_UNIT, tileSize: 48, origin: [0, 0], tiles: ["0_0"], sources: [] });
    // Place an SUV (car-saloon-d = index 4) along the kerb directly between the driver's kerb waiting spot and the tow cab door.
    provideStreetTile("amsterdam", 0, 0, { c: [[4, cm(carX), cm(carZ), Math.round(carYaw * 1000), 330]] });
    const dents = { crush: new Float32Array(0), way: new Float32Array(0), high: new Float32Array(0), broken: [], seed: 1 };
    const { fx, fz, rx, rz } = carAxes(carYaw);
    let sawMove = false;
    for (let s = 0; s <= 12; s += 0.1) {
      const board = s >= 6 ? { at: [7.6, 4.6] as readonly [number, number], in: 12 - s } : undefined;
      const drvs = bystanders([{
        at: [3.2, .316, 4], mode: "car", heading: 0,
        damage: { right: false, dents, driver: { id: "driver/ams", elapsed: s, ...(board && { board }) } },
      }], amsMap)!.drivers;
      if (s === 12) continue;
      assert.equal(drvs.length, 1);
      const [px, , pz] = drvs[0]!.at;
      if (s > 6 && drvs[0]!.moving) sawMove = true;
      const dx = (px! - carX) * CITY_UNIT, dz = (pz! - carZ) * CITY_UNIT;
      const insideCar = Math.abs(dx * fx + dz * fz) < 4.62 / 2 + 0.15 && Math.abs(dx * rx + dz * rz) < 1.88 / 2 + 0.15;
      assert.equal(insideCar, false, `driver walked through parked SUV at s=${s.toFixed(1)} (${px!.toFixed(2)}, ${pz!.toFixed(2)})`);
      assert.ok(Math.hypot(px! - 5.6, pz! - 6.2) * CITY_UNIT > 0.35, `driver clipped tree at s=${s.toFixed(1)}`);
      assert.ok(Math.hypot(px! - 4.2, pz! - 5.7) * CITY_UNIT > 0.25, `driver clipped lamp pole at s=${s.toFixed(1)}`);
    }
    assert.ok(sawMove, "driver must walk to board the tow truck");
  } finally {
    resetStreetTiles();
    setRenderLook("current");
  }
});

test("drivers and pushed-aside bystanders avoid simulated and surveyed parked cars", () => {
  const town = cityMap("berlin");
  const berlinMap = {
    ...town, city: "berlin", hasTerrain: false,
    ways: [{ kind: "street" as const, flags: 0, layer: 0, lanes: 2, points: [[-10, 4], [20, 4]] as [number, number][] }],
    barriers: [], water: [], rails: [], cover: [], trees: [], furniture: [], buildingsNear: () => [],
  };
  const parkedCar = { id: "parked/1", mode: "car", parked: true, at: [4.8, .316, 5.1], heading: 0 };
  const cm = (u: number) => Math.round(u * CITY_UNIT * 100);
  setRenderLook("detailed");
  try {
    // Also place a surveyed parked car (SURVEY_OBJECTS index 17 = "car") further along the kerb.
    provideSurvey("berlin", { version: 1, unit: CITY_UNIT, tileSize: 48, origin: [0, 0], tiles: ["0_0"], sources: [] }, {
      "0_0": { o: [[17, cm(7.5), cm(5.1), 0, 1]] },
    });
    const dents = { crush: new Float32Array(0), way: new Float32Array(0), high: new Float32Array(0), broken: [], seed: 1 };
    for (let s = 0; s <= 12; s += 0.1) {
      const board = s >= 6 ? { at: [9.2, 4.5] as readonly [number, number], in: 12 - s } : undefined;
      const avoid = bystanders([
        { at: [3.2, .316, 4], mode: "car", heading: 0, damage: { right: false, dents, driver: { id: "driver/ber", elapsed: s, ...(board && { board }) } } },
        parkedCar,
      ], berlinMap)!;
      if (s === 12) continue;
      const [px, , pz] = avoid.drivers[0]!.at;
      const inSim = Math.abs(px! - 4.8) * CITY_UNIT < 4.7 / 2 + 0.15 && Math.abs(pz! - 5.1) * CITY_UNIT < 1.85 / 2 + 0.15;
      const inSurvey = Math.abs(px! - 7.5) * CITY_UNIT < 4.7 / 2 + 0.15 && Math.abs(pz! - 5.1) * CITY_UNIT < 1.85 / 2 + 0.15;
      assert.equal(inSim, false, `driver walked through simulated parked car at s=${s.toFixed(1)}`);
      assert.equal(inSurvey, false, `driver walked through surveyed parked car at s=${s.toFixed(1)}`);
    }
    // A passing walker pushed off the crash lane must not be pushed inside the simulated parked car.
    const avoid = bystanders([
      { at: [4.8, .316, 4], mode: "car", heading: 0, damage: {} },
      parkedCar,
    ], berlinMap)!;
    const moved = avoid([4.8, .316, 4.1, 0], false)!;
    assert.ok(moved.length >= 3);
    const inSim = Math.abs(moved[0]! - 4.8) * CITY_UNIT < 4.7 / 2 + 0.15 && Math.abs(moved[2]! - 5.1) * CITY_UNIT < 1.85 / 2 + 0.15;
    assert.equal(inSim, false, "bystander must not be pushed into a parked car");
    assert.equal(avoid.near(4.8, 5.5), true, "standing bystander near accident is marked calm");
    assert.equal(avoid.near(40, 40), false, "distant walker is unaffected");
  } finally {
    resetSurvey();
    setRenderLook("current");
  }
});

test("a driver who walks past the other one keeps half a metre away, without a jump and back on the same way", () => {
  const M = 1 / CITY_UNIT, stands = { id: "driver/1", at: [3 * M, 0, .1 * M], heading: 2, moving: false };
  let last: number[] | undefined;
  for (let m = 0; m <= 6; m += .05) {
    const [other, walks] = aroundOthers([stands, { id: "driver/2", at: [m * M, 0, 0], heading: 0, moving: true, left: Math.min(m, 6 - m) * M }]);
    assert.equal(other, stands);
    const at = walks!.at, near = Math.hypot(at[0]! - stands.at[0]!, at[2]! - stands.at[2]!) * CITY_UNIT;
    assert.ok(near > .5, `${m.toFixed(2)} m: ${near.toFixed(2)}`);
    if (last) assert.ok(Math.hypot(at[0]! - last[0]!, at[2]! - last[2]!) * CITY_UNIT < .09);
    if (m < 1.4 || m > 4.6) assert.ok(Math.abs(at[2]!) < .02 * M);
    last = at;
  }
});
