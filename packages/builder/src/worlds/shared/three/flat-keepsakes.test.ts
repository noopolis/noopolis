import assert from "node:assert/strict";
import { test } from "vitest";
import { RawShaderMaterial, Vector3 } from "three";
import type { OpenFlat, PlacedFixture } from "../layout/index.ts";
import { keepsakes } from "./flat-keepsakes.ts";

const place = (name: string, x: number, scale: number[]): PlacedFixture => ({ name, at: [x, 1, 0], heading: Math.PI / 2, scale });

test("only free worktops take kitchen things, all three clusters sit on their furniture", () => {
  const fixtures = [place("cooker-60", 1, [1, .71, 1]), place("base-60", .4, [1, .71, 1]), place("base-60", -.2, [1, .71, 1]),
    place("dining-table", 3, [.6, .83, 1]), place("coffee-table", 5, [.6, .67, 1.96])];
  const flat: OpenFlat = { beds: [], fixtures, near: true, lockdown: true };
  const material = new RawShaderMaterial(), objects = keepsakes(flat, material);
  assert.equal(objects.length, 3);
  const sizes = [[.6, .9, .62], [1.4, .76, .85], [.9, .45, .5]];
  let bytes = 0;
  objects.forEach((object, i) => {
    const f = fixtures[i + 2]!, [w, h, d] = sizes[i]!, geometry = object.geometry;
    const points = geometry.getAttribute("position"), v = new Vector3();
    const surface = f.at[1]! + h! * f.scale[1]!;
    let low = Infinity;
    for (let k = 0; k < points.count; k++) {
      v.fromBufferAttribute(points, k).applyMatrix4(object.matrixWorld);
      assert.ok(Math.abs(v.x - f.at[0]!) <= w! * f.scale[0]! / 2);
      assert.ok(Math.abs(v.z - f.at[2]!) <= d! * f.scale[2]! / 2);
      low = Math.min(low, v.y);
    }
    assert.ok(Math.abs(low - surface) < .002);
    bytes += Object.values(geometry.attributes).reduce((n, a) => n + a.array.byteLength, geometry.index!.array.byteLength);
    geometry.dispose();
  });
  assert.ok(bytes < 512 * 1024);
  material.dispose();
});

test("the breakfast table has a plate within reach of each chair", () => {
  const table = place("dining-table", 0, [.85, 1.17, 1.41]);
  const material = new RawShaderMaterial();
  const [setting] = keepsakes({ beds: [], fixtures: [table], near: true, lockdown: true }, material);
  const p = setting!.geometry.getAttribute("position"), v = new Vector3();
  for (const side of [-1, 1]) {
    let rim = 0;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(setting!.matrixWorld);
      const r = Math.hypot(v.x - side * .434 * table.scale[0]!, v.z);
      if (r > .108 && r < .122 && v.y > 1 + .76 * 1.17 + .015) rim++;
    }
    assert.ok(rim >= 48);
  }
  setting!.geometry.dispose(); material.dispose();
});

test("the fork takes one vegetable from each end and seeking restores the original vertices", () => {
  const fixtures = [place("dining-table", 0, [.6, .83, 1])];
  const material = new RawShaderMaterial();
  const [mesh] = keepsakes({ beds: [], fixtures, near: true, lockdown: true }, material);
  const g = mesh!.geometry, p = g.getAttribute("position"), rest = p.array.slice();
  const total = g.index!.count;
  for (const side of [-1, 1]) {
    const draw = (removed: number, centre?: Vector3) => {
      mesh!.makeRoom!([], 0, new Map([[side, { removed, ...(centre && { centre }) }]]));
      return g.drawRange.count;
    };
    const empty = draw(12), step = (total - empty) / 12;
    assert.ok(step > 0);
    assert.equal(draw(5), total - step * 5);
    const mouth = new Vector3(side * .31, 2.15, .12);
    assert.equal(draw(5, mouth), total - step * 4);
    const moved = new Vector3(), v = new Vector3();
    let count = 0;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) === rest[i * 3 + 1]) continue;
      moved.add(v.fromBufferAttribute(p, i).applyMatrix4(mesh!.matrixWorld));
      count++;
    }
    assert.ok(count > 0 && moved.divideScalar(count).distanceTo(mouth) < .002);
    assert.equal(draw(5), total - step * 5);
    assert.equal(draw(0), total);
    assert.deepEqual(p.array, rest);
  }
  g.dispose();
  material.dispose();
});
