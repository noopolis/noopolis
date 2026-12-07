import assert from "node:assert/strict";
import { test } from "vitest";
import { arrangeOverview, buildCanvasScene, bounds } from "@noopolis/model";
import { projectFromTemplate } from "./projects.ts";
import { presets } from "./presets.ts";
import { at, frameIn } from "./catalog-test-support.ts";

test("the saved assembly opens with five readable panels inside the organization", () => {
  const assembly = projectFromTemplate(presets.find((p) => p.id === "preset-amsterdam-assembly"));
  const saved = structuredClone(assembly);
  const sizes: [number, number][] = [
    [920, 560],
    [390, 510],
  ];
  for (const [width, height] of sizes) {
    const scene = buildCanvasScene(assembly);
    arrangeOverview(scene, width, height);
    const parent = frameIn(scene, "amsterdam-assembly");
    assert.equal(parent.children.length, 5);
    assert.equal(scene.actors.length, 0);
    for (const child of parent.children) {
      assert.ok((child.summary?.people ?? 0) >= 12);
      assert.equal(child.parent, parent);
      assert.ok(child.y + child.h <= parent.h);
    }
    const b = bounds(scene);
    assert.ok(b.h < 660);
    assert.ok(Math.min((width - 22) / b.w, (height - 118) / b.h) > 0.62);
  }
  assert.deepEqual(assembly, saved);
  assert.equal(buildCanvasScene(assembly, "de-wallen").actors.length, assembly.people.filter((p) => p.teamIds.includes("de-wallen")).length);
});

test("a single top-level organization in a society opens to its first level", () => {
  const s = projectFromTemplate(presets.find((p) => p.id === "preset-amsterdam-assembly"));
  delete s.rootGroupId;
  const scene = buildCanvasScene(s);
  assert.equal(frameIn(scene, "amsterdam-assembly").children.length, 5);
  assert.equal(scene.frames.filter((f) => f.summary).length, 5);
  at(s.people, 0).teamIds = [];
  const withResident = buildCanvasScene(s);
  assert.equal(at(withResident.actors, 0).id, at(s.people, 0).id);
  assert.equal(frameIn(withResident, "amsterdam-assembly").summary?.people, s.people.length - 1);
});
