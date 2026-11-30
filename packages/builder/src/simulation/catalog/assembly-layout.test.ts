import assert from "node:assert/strict";
import { test } from "vitest";
import { arrangeOverview, buildCanvasScene, bounds } from "@noopolis/model";
import { projectFromTemplate } from "./projects.ts";
import { presets } from "./presets.ts";
import { at, frameIn } from "./catalog-test-support.ts";

test("the saved assembly opens with five readable panels inside the organization", () => {
  const assembly = projectFromTemplate(presets.find((p) => p.id === "preset-ward-assembly"));
  const saved = structuredClone(assembly);
  const sizes: [number, number][] = [
    [920, 560],
    [390, 510],
  ];
  for (const [width, height] of sizes) {
    const scene = buildCanvasScene(assembly);
    arrangeOverview(scene, width, height);
    const parent = frameIn(scene, "ward-assembly");
    assert.equal(parent.children.length, 5);
    assert.equal(scene.actors.length, 0);
    for (const child of parent.children) {
      assert.equal(child.summary?.people, 40);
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
  assert.equal(frameIn(scene, "ward-assembly").children.length, 5);
  assert.equal(scene.frames.filter((f) => f.summary).length, 5);
  at(s.people, 0).teamIds = [];
  const withResident = buildCanvasScene(s);
  assert.equal(at(withResident.actors, 0).id, at(s.people, 0).id);
  assert.equal(frameIn(withResident, "ward-assembly").summary?.people, 199);
});
