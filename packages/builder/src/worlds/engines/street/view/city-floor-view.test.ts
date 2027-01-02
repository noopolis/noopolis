import assert from "node:assert/strict";
import { test } from "vitest";
import { eyeCamera, sceneCamera } from "../../../shared/layout/index.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";
import { cutawayTarget, edgeFloorPicker, insideCutaway } from "./city-floor-view.ts";

function building(id: string, x: number, z: number, width = 8, depth = 6): StreetBuilding {
  return {
    id,
    x,
    z,
    shell: { width, depth, base: 0, height: 6, first: 0, end: 0 },
  } as unknown as StreetBuilding;
}

test("cutawayTarget stays empty unless a building is explicitly opened or closing mid-flight", () => {
  const a = building("a", 0, 0);
  const b = building("b", 12, 0);
  assert.equal(cutawayTarget({ pointed: undefined, target: undefined, previous: undefined }, false), null);
  assert.equal(cutawayTarget({ pointed: undefined, target: undefined, previous: a }, false), null);
  assert.equal(cutawayTarget({ pointed: undefined, target: undefined, previous: a }, true), a);
  assert.equal(cutawayTarget({ pointed: b, target: undefined, previous: a }, false), b);
  assert.equal(cutawayTarget({ pointed: undefined, target: b, previous: a }, false), b);
  assert.equal(cutawayTarget({ pointed: a, target: b, previous: undefined }, false), a);
});

test("insideCutaway distinguishes clicks inside an open building floor from clicks outside", () => {
  const house = building("house", 0, 0, 10, 8);
  const camera = sceneCamera([-30, 30, -30, 30], 10, { yaw: 0.4, tilt: 0.7, zoom: 2, orbitPan: { x: 0, y: 0 } }, 800, 600);
  const insidePoint = camera.project([1, 0, -1]);
  const outsidePoint = camera.project([16, 0, 12]);
  assert.equal(insideCutaway(house, 0, camera, insidePoint.x, insidePoint.y), true);
  assert.equal(insideCutaway(house, 0, camera, outsidePoint.x, outsidePoint.y), false);
  assert.equal(insideCutaway(undefined, 0, camera, insidePoint.x, insidePoint.y), false);
});

test("the floor picker stays at the edge while following a resident through the balcony door and back", () => {
  const house = { ...building("home", 0, 0), kind: "house", plan: { floors: [[], []] } };
  for (const [w, h] of [[360, 676], [384, 720], [1440, 844]] as const) {
    for (const z of [1, 2.9, 3, 3.1, 5, 3.1, 3, 2.9, 1]) {
      const camera = eyeCamera([0, 1.6, z], 0, .2, 48, w, h);
      assert.equal(edgeFloorPicker(camera, house, 0, house.id), true, "door crossing at " + z);
      assert.equal(edgeFloorPicker(camera, house, 0, "elsewhere"), z < 3);
      assert.equal(edgeFloorPicker(camera, house, 0), z < 3);
      assert.equal(edgeFloorPicker(camera, { ...house, kind: "office" }, 0, house.id), z < 3);
    }
  }
});
