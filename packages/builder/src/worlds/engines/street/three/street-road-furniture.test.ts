import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMesh } from "../../../shared/three/city-mesh.ts";
import { sceneCamera as cityCamera } from "../../../shared/layout/scene-camera.ts";
import type { Point3 } from "../layout/street-path-types.ts";
import { roadAt, roadFurniture, roadShape, sectionPreview } from "./street-road-furniture.ts";
import type { RoadShape } from "./street-road-furniture.ts";
import type { CityMesh } from "../../../shared/three/city-mesh.ts";
import type { SceneCamera } from "../../../shared/layout/scene-camera.ts";
import type { Overlay } from "../../../shared/three/scene-input.ts";

// The first span of a road, which every road in these tests has.
function first(shape: RoadShape): RoadShape["spans"][number] {
  const span = shape.spans[0];
  assert.ok(span);
  return span;
}

const road = (id: string, height: number, points: Point3[] = [[-8, height, 0], [8, height, 0]]) =>
  roadShape({ id, label: id, halfWidth: 1.5, points });
const camera = (plan = true) => cityCamera([-10, 10, -5, 5], 4, {
  zoom: 1, tilt: .82, yaw: -.31, orbitPan: { x: 0, y: 0 },
}, 640, 360, plan);
const pick = (roads: RoadShape[], mesh: CityMesh, cam: SceneCamera, p: Point3, cut?: Overlay) => {
  const { x, y } = cam.project(p);
  return roadAt(roads, null, mesh, cam, x, y, cut)?.id;
};

test("road picking follows grades, chooses the visible deck and respects a cutaway", () => {
  const a = road("Pine Street", 0), b = road("Mill Bridge", 2, [[0, 2, -5], [0, 3, 0], [0, 2, 5]]);
  const ground = cityMesh(), cam = camera();
  ground.ground(0, 0, 20, 10, -.02, "#898a88");
  assert.equal(pick([a, b], ground, cam, [0, 3, 0]), b.id);
  assert.equal(pick([a, b], ground, cam, [4, 0, 0]), a.id);
  assert.equal(pick([a, b], ground, cam, [4, 0, 1.6]), undefined);
  const roof = cityMesh();
  roof.ground(0, 0, 3, 3, 4, "#666666");
  const layer = { mesh: roof, alpha: 1 };
  const cut = { first: 0, end: 0, layers: [layer] };
  assert.equal(pick([a, b], ground, cam, [0, 3, 0], cut), undefined);
  layer.alpha = .3;
  assert.equal(pick([a, b], ground, cam, [0, 3, 0], cut), b.id);
  const orbit = camera(false), sloped = first(b).at(.7, 0, .04);
  assert.equal(pick([a, b], ground, orbit, sloped), b.id);
});

test("two physical barricades stand on their own road, face across its width and leave adjacent junctions clear", () => {
  const r = road("Mill Road", 0, [[2, .4, 3], [8, 1, 11], [14, 1.6, 19]]);
  assert.equal(roadFurniture([r], new Set()), null);
  const blockers = roadFurniture([r], new Set([r.id]));
  assert.ok(blockers);
  const origin = first(r).at(0);
  let before = 0, after = 0, reflectors = 0;
  for (const face of blockers.faces) {
    assert.equal(face.owner, r.id);
    for (const p of face.points) {
      const [px = 0, py = 0, pz = 0] = p, x = px - origin[0], z = pz - origin[2];
      const along = x * .6 + z * .8, across = z * .6 - x * .8;
      assert.ok(along > .8 && along < r.length - .8);
      assert.ok(Math.abs(across) < r.halfWidth);
      assert.ok(py >= origin[1] + .06 * along - .001);
      if (along < r.length / 4) { before++; assert.ok(across > 0, "The start must leave the outbound lane open"); }
      else if (along > r.length * .75) { after++; assert.ok(across < 0, "The end must leave the outbound lane open"); }
      else assert.fail("A barrier occupied the middle of this long block");
      if (face.paint.emissive) reflectors++;
    }
  }
  assert.ok(before && after && reflectors);
});

test("a shared single-lane road keeps a car-width passage between the shoulder signs", () => {
  const road = roadShape({ id: "pass", label: "Hill pass", points: [[0, 2, 0], [12, 2, 0]], halfWidth: .775, lanes: 1 });
  const blockers = roadFurniture([road], new Set([road.id]));
  assert.ok(blockers);
  for (const { points } of blockers.faces) for (const [x = 0, , z = 0] of points) {
    assert.ok(Math.abs(z) <= road.halfWidth);
    assert.ok(x < 6 ? z > .6 : z < -.6);
  }
});

test("a pedestrian preview covers the full path, changes pattern when closed and marks only its own paving", () => {
  const path = roadShape({ id: "walk/pier", label: "Pier path", kind: "walkway", points: [[0,.34,0],[6,.34,0],[6,.7,5]], halfWidth: .34 });
  const open = sectionPreview(path, false), closed = sectionPreview(path, true);
  assert.ok(open && closed);
  assert.equal(sectionPreview(path, true), closed);
  assert.ok(open.alpha > 0 && open.alpha < 1);
  assert.equal(open.mesh.faces.length, path.spans.length * 3);
  assert.ok(closed.mesh.faces.length > open.mesh.faces.length);
  assert.notDeepEqual(closed.mesh.faces[1]?.paint.rgb, open.mesh.faces[1]?.paint.rgb);
  assert.deepEqual(open.mesh.faces[0]?.points.slice(0, 2), [first(path).at(0,-.34,.05), first(path).at(1,-.34,.05)]);
  const barriers = roadFurniture([path], new Set([path.id]));
  assert.ok(barriers);
  assert.ok(barriers.faces.every(f => f.owner === path.id));
  assert.ok(barriers.faces.every(f => f.points.every(([x = 0,,z = 0]) => (z <= .34 && x < 2) || (x >= 5.66 && z > 3))));
});
