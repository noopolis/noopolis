import assert from "node:assert/strict";
import { Vector3 } from "three";
import { test } from "vitest";
import { STREET_CAR_IDS, STREET_CAR_SPECS } from "./street-car-catalog.ts";
import { loadCarModel } from "./street-car-models.ts";
import { streetCarPart } from "./street-car-paint.ts";

// For a fixed incoming ray the maximum change in its reflection is twice the
// angle between the normals. Compare nearby corners within the same broad
// panel, away from the turn onto the roof, wheel lips and plate recess walls.
for (const lod of ["close", "near", "mid", "far"] as const) {
  test(lod + " carries a straight reflection across doors, wings and rear lids", async () => {
    const paint = streetCarPart("car_paint");
    const a = new Vector3(), b = new Vector3(), u = new Vector3(), v = new Vector3();
    const changes: number[][] = [[], [], []];
    for (const id of STREET_CAR_IDS) {
      const { body, glass } = await loadCarModel(id, lod, true);
      const points = body.getAttribute("position"), normals = body.getAttribute("normal");
      const rows = body.getAttribute("carPart"), tri = body.getIndex()!;
      const { lengthM, widthM, heightM } = STREET_CAR_SPECS[id];
      function panel(p: Vector3, n: Vector3): number {
        if (p.y < .28 * heightM || p.y > .55 * heightM) return -1;
        if (p.z < -.43 * lengthM && Math.abs(p.x) < .36 * widthM && n.z < -.9) return 2;
        if (Math.abs(p.x) < .46 * widthM || Math.abs(n.x) < .9 || Math.abs(p.z) > .4 * lengthM) return -1;
        return Math.abs(p.z) < .235 * lengthM ? 0 : 1;
      }
      for (let k = 0; k < tri.count; k++) {
        const i = tri.getX(k), j = tri.getX(k % 3 === 2 ? k - 2 : k + 1);
        if (rows.getX(i) !== paint) continue;
        a.fromBufferAttribute(points, i);
        b.fromBufferAttribute(points, j);
        const length = a.distanceTo(b);
        if (length < .002 || length > .14) continue;
        u.fromBufferAttribute(normals, i);
        v.fromBufferAttribute(normals, j);
        const at = panel(a, u);
        if (at < 0 || at !== panel(b, v)) continue;
        // Allow for a radius of 60 cm, plus two rounded signed-byte normals.
        changes[at]!.push(2 * (u.angleTo(v) - length / .6) * 180 / Math.PI);
      }
      body.dispose();
      glass?.dispose();
    }
    for (const [i, values] of changes.entries()) {
      values.sort((a, b) => a - b);
      assert.ok(values.length, "no surface samples");
      const excess = values[Math.floor(.95 * values.length)]!;
      assert.ok(excess < 2, ["door", "wing", "lid"][i] + " reflection jumps another " + excess.toFixed(1) + " degrees");
    }
  });
}
