import assert from "node:assert/strict";
import { BoxGeometry, Group, Mesh, PlaneGeometry } from "three";
import { it } from "vitest";
import { landmarkShadow } from "./landmark-shadow.ts";

it("joins all parts of a landmark group into one shadow shape in the group's own frame", () => {
  const root = new Group(), group = new Group(), wing = new Group();
  root.add(group);
  group.add(wing);
  group.position.set(100, 0, 0);
  const box = new Mesh(new BoxGeometry(2, 2, 2)), pane = new Mesh(new PlaneGeometry(1, 1).toNonIndexed());
  box.position.set(5, 1, 0);
  wing.add(box, pane);
  wing.position.set(0, 0, 3);

  const { source, proxy } = landmarkShadow(group, [box, pane])!;
  assert.equal(source, group);
  assert.equal(proxy.geometry.index!.count, 36 + 6, "every triangle of both parts");
  proxy.geometry.computeBoundingBox();
  const { min, max } = proxy.geometry.boundingBox!;
  assert.deepEqual([min.toArray(), max.toArray()], [[-0.5, -0.5, 2], [6, 2, 4]]);
  assert.equal(landmarkShadow(group, []), null);
});
