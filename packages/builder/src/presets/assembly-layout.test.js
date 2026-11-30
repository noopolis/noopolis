import assert from "node:assert/strict";
import { test } from "vitest";
import { arrangeOverview, buildCanvasScene, bounds } from "../core/index.js";
import { projectFromTemplate } from "./projects.js";
import { presets } from "./presets.js";

test("the saved assembly opens with five readable panels inside the organization", () => {
  const assembly = projectFromTemplate(presets.find((p) => p.id === "preset-ward-assembly"));
  const saved = structuredClone(assembly);
  for (const [width, height] of [
    [920, 560],
    [390, 510],
  ]) {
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

test("a single top-level organization in a society opens to its first level", () => {
  const s = projectFromTemplate(presets.find((p) => p.id === "preset-ward-assembly"));
  delete s.rootGroupId;
  const scene = buildCanvasScene(s);
  assert.equal(scene.byId.get("ward-assembly").children.length, 5);
  assert.equal(scene.frames.filter((f) => f.summary).length, 5);
  s.people[0].teamIds = [];
  const withResident = buildCanvasScene(s);
  assert.equal(withResident.actors[0].id, s.people[0].id);
  assert.equal(withResident.byId.get("ward-assembly").summary.people, 199);
});
