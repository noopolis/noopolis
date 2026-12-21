import assert from "node:assert/strict";
import { test } from "vitest";
import { bedMotion, skinPoint, type BedCover } from "../layout/index.ts";
import { cityMesh } from "./city-mesh.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances } from "./traffic-models.ts";

const cover = (side: number): BedCover => ({ id: "pair", width: 2.08, length: 1.81, height: .25, offset: side * .37, edge: side });

test("duvet top hem leaves head and shoulders clear and drapes with realistic human loft", () => {
  const camera = { w: 800, h: 800, scale: 215, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };
  const poses = [-1, 1].map(side => ({
    id: String(side), mode: "walk", posture: "sleeping", at: [0, 0, .37 * side],
    bed: bedMotion(cover(side), String(side), 420, 0),
  }));
  const traffic = trafficInstances(poses, "modern", {}, undefined, () => "person");
  const parts = robotBodyFrame(camera, cityMesh(), null, traffic, Infinity, null, { tick: 2 }).traffic!;
  const sheet = parts.find(p => p.id === "duvet/pair");
  assert.ok(sheet && "pose" in sheet && sheet.pose);

  let closestToPillow = Infinity;
  let maxChestLoft = -Infinity;
  for (const face of sheet.mesh.faces) {
    for (const point of face.points) {
      const weights = sheet.mesh.skin!.weights!.get(point)!;
      const [x, y] = skinPoint(point, ...weights, sheet.pose);
      const fromPillow = -x;
      if (fromPillow < closestToPillow) closestToPillow = fromPillow;
      if (fromPillow < .65 && y > maxChestLoft) maxChestLoft = y;
    }
  }
  assert.ok(closestToPillow >= .40, `duvet hem too close to pillow (${closestToPillow.toFixed(3)}), buries shoulders`);
  assert.ok(maxChestLoft <= .34, `duvet chest loft too blocky (${maxChestLoft.toFixed(3)})`);
});
