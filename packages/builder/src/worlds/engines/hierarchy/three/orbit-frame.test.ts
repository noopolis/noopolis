import assert from "node:assert/strict";
import { test } from "vitest";
import { homeOrbit, isometric, orbitScope } from "@noopolis/model";
import { amsterdamAssembly } from "../../../../simulation/catalog/index.ts";
import { orbitLayout } from "../layout/orbit-layout.ts";
import { orbitFrame } from "./orbit-frame.ts";

test("a frame boxes every drawn node around its floor point and lays the grid under the links", () => {
  const s = amsterdamAssembly(), w = 1000, h = 600;
  for (const camera of [homeOrbit, isometric]) {
    const scene = orbitScope(s), pose = { ...camera, zoom: 1, orbitPan: { x: 0, y: 0 }, selected: "centrum" };
    const layout = orbitLayout(scene, w, h, 0, camera), frame = orbitFrame(pose, scene, layout, w, h);
    assert.equal(frame.drawn.length, layout.points.length);
    assert.equal(frame.shadows.length, frame.drawn.length);
    assert.deepEqual(frame.shadows.filter((shadow) => shadow.ring).length, 1);
    assert.ok(frame.lines.slice(0, 48).every((line) => line.width === 0.8));
    assert.equal(frame.lines.length - 48, 2 * scene.links.length);
    for (const n of frame.drawn) {
      const { body } = n;
      assert.ok(body.x <= n.x && n.x <= body.x + body.w && body.y <= n.y && n.y <= body.y + body.h + 1, n.id);
    }
    assert.deepEqual(frame.visible.map((n) => n.id), frame.drawn.map((n) => n.id));
    // Panning a whole canvas away leaves nothing on screen.
    assert.equal(orbitFrame({ ...pose, orbitPan: { x: 4 * w, y: 0 } }, scene, layout, w, h).visible.length, 0);
  }
});
