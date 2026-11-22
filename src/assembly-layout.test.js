import assert from "node:assert/strict";
import test from "node:test";
import { arrangeOverview, buildCanvasScene, bounds } from "./layout.js";
import { projectFromTemplate } from "./projects.js";
import { presets } from "./presets.js";

test("the saved assembly opens with five readable panels inside the organization", () => {
  const assembly = projectFromTemplate(presets.find((p) => p.id === "preset-ward-assembly"));
  const saved = structuredClone(assembly);
  for (const [width, height] of [[920, 560], [390, 510]]) {
    const scene = buildCanvasScene(assembly);
    arrangeOverview(scene, width, height);
    const parent = scene.byId.get("ward-assembly");
    assert.equal(parent.children.length, 5);
    assert.equal(scene.actors.length, 0);
    for (const child of parent.children) {
      assert.equal(child.summary.people, 40);
      assert.equal(child.parent, parent);
      assert.ok(child.y + child.h <= parent.h);
    }
    const b = bounds(scene);
    assert.ok(b.h < 660);
    assert.ok(Math.min((width - 22) / b.w, (height - 118) / b.h) > 0.62);
  }
  assert.deepEqual(assembly, saved);
  assert.equal(buildCanvasScene(assembly, "lockside").actors.length, 40);
});
