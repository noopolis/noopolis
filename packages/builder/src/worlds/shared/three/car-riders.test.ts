// Where the people in a car hold on and sit: hands on the rim of the wheel, feet on the floor, each on a seat of its own.
import assert from "node:assert/strict";
import { test } from "vitest";
import type { Triple } from "../layout/index.ts";
import { CAR_CABINS, carRider, type CarSpot } from "./car-riders.ts";

const SPOTS: readonly CarSpot[] = ["driver", "passenger", "rear-left", "rear-right"], id = "hatch-compact-b", cabin = CAR_CABINS[id]!;
const car = ([ahead, up, right]: Triple): Triple => [-right, up, ahead];

test("the driver holds the rim, also with the wheel turned and on the right", () => {
  for (const right of [false, true]) for (const turn of [0, .5, -.6]) {
    const { arms, palms } = carRider(id, "driver", right, turn)!, middle: Triple = [right ? -cabin.wheel[0] : cabin.wheel[0], cabin.wheel[1], cabin.wheel[2]];
    for (const [i, arm] of arms.entries()) {
      const wrist = car(arm.end), far = Math.hypot(...wrist.map((v, k) => v - middle[k]!)), toMiddle = wrist.map((v, k) => middle[k]! - v), palm = car(palms![i]!);
      assert.ok(far > cabin.rim && far < cabin.rim + .07, `wrist ${far.toFixed(3)} m from the middle`);
      assert.ok(palm.reduce((sum, v, k) => sum + v * toMiddle[k]!, 0) > .1, "the palm faces the middle of the wheel");
    }
  }
});

test("everybody has a seat, leans back and puts the feet on the floor", () => {
  for (const right of [false, true]) {
    const hips = SPOTS.map((spot) => car(carRider(id, spot, right)!.pelvis));
    for (const [i, a] of hips.entries()) for (const b of hips.slice(i + 1)) assert.ok(Math.hypot(a[0] - b[0], a[2] - b[2]) > .55);
    assert.equal(hips[0]![0] > 0, !right);
    for (const spot of SPOTS) for (const { end } of carRider(id, spot, right)!.legs) assert.ok(car(end)[1] - cabin.floor > .07 && car(end)[1] - cabin.floor < .13);
  }
  const vanDriver = carRider("van-delivery-a", "driver", false)!;
  assert.ok(vanDriver);
  assert.equal(carRider("van-delivery-a", "rear-left", false), null);
  assert.equal(carRider("hatch-city", "driver"), null);
});
