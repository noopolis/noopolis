import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, expect, it, onTestFinished, test } from "vitest";
import { loadCityRoofFaces } from "#city-maps";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { pinLook } from "../../../core/index.ts";
import { inFootprint } from "../../../shared/layout/index.ts";
import { pointInBox } from "../layout/city-map-clip.ts";
import { cityMapFor, croppedMapInfo } from "../layout/city-map-crop.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityMapLayout } from "../layout/city-map-layout.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { withRealRoofs } from "../layout/city-map-real-roofs.ts";
import { decodeSurveyIndex, type CitySurveyIndexFile } from "../layout/city-map-survey.ts";
import { provideSurvey, resetSurvey } from "../layout/city-survey-tiles.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { treesClearOfHouses } from "./city-survey-trees.ts";
import { loadSurveyDrawing } from "./city-survey.ts";

it("plants no yard tree of Berlin in a house that only the surveyed roofs bring", async () => {
  const roofed = withRealRoofs(cityMap("berlin"), await loadCityRoofFaces("berlin"));
  const { yardTrees } = decodeSurveyIndex(JSON.parse(readFileSync(new URL("../../../../../../registry/cities/berlin/street.json", import.meta.url), "utf8")));
  const built = ({ at }: (typeof yardTrees)[number]): boolean =>
    roofed.buildingsNear(...at).some((b) => !!b.roofModel && !b.base && inFootprint(at, b.rings));
  const wrong = yardTrees.filter(built), free = treesClearOfHouses(roofed, yardTrees);
  expect(wrong.length).toBeGreaterThan(50);
  expect(free.filter(built)).toEqual([]);
  expect(free).toHaveLength(yardTrees.length - wrong.length);
});

describe("surveyed trees on cropped city maps", () => {
  test.each(["as it opens", "with its real roofs"])("Alexanderplatz %s remaps surveyed tree indices and keeps yard trees inside the crop", async (state) => {
    const project = validateSociety(registryDocument("society/berlin-alexanderplatz"));
    const full = cityMap("berlin");
    const opened = cityMapFor("berlin", project.mapArea);
    const cropped = state === "as it opens" ? opened : withRealRoofs(opened, await loadCityRoofFaces("berlin"));
    const meta = croppedMapInfo(cropped)!;
    assert.ok(meta?.cropped);
    assert.equal(meta.treeSourceIndex.length, cropped.trees.length);
    for (let i = 0; i < cropped.trees.length; i++) {
      assert.deepEqual(cropped.trees[i], full.trees[meta.treeSourceIndex[i]!]);
    }

    const file = JSON.parse(readFileSync(new URL("../../../../../../registry/cities/berlin/street.json", import.meta.url), "utf8")) as CitySurveyIndexFile;
    const index = decodeSurveyIndex(file);
    pinLook("detailed");
    await loadSurveyDrawing();
    onTestFinished(() => {
      resetSurvey();
      pinLook(null);
    });

    const layout = cityMapLayout(project);
    const backdrop = cityBackdrop(cropped, layout.skip);
    const field = backdrop.trees?.();
    assert.ok(field, "Alexanderplatz has a tree field");

    // Before the survey index arrives, all cropped trees stand at their map positions.
    const before = field.instances(180);
    assert.equal(field.count, cropped.trees.length);
    const placesBefore = field.places?.();

    // Once the full-city survey index arrives, cropped indices remap cleanly without throwing.
    provideSurvey("berlin", file, {});
    assert.notEqual(field.places?.(), placesBefore);
    const instances = field.instances(180);
    assert.notEqual(instances, before);
    const stride = field.stride;
    assert.ok(field.count >= cropped.trees.length);

    const localBySource = new Map<number, number>(meta.treeSourceIndex.map((src, local) => [src, local]));
    let movedCount = 0;
    let removedCount = 0;
    for (const [sourceIdx, target] of index.trees) {
      const local = localBySource.get(sourceIdx);
      if (local === undefined) continue;
      const x = instances[local * stride]!;
      const y = instances[local * stride + 1]!;
      const z = instances[local * stride + 2]!;
      if (target) {
        assert.ok(Math.abs(x - target[0]) < 1e-4 && Math.abs(z - target[1]) < 1e-4, `tree ${local} (source ${sourceIdx}) moved to surveyed spot`);
        assert.ok(y > -10, `moved tree ${local} stays above ground`);
        movedCount++;
      } else {
        assert.ok(y < -100, `removed tree ${local} (source ${sourceIdx}) moves out of sight`);
        removedCount++;
      }
    }
    assert.ok(movedCount > 0 && removedCount > 0, `expected moved (${movedCount}) and removed (${removedCount}) Alexanderplatz trees`);

    // Unrelated Alexanderplatz trees whose local index collides with a full-Berlin survey key must stay untouched.
    let collidingUntouched = 0;
    for (let local = 0; local < cropped.trees.length; local++) {
      const sourceIdx = meta.treeSourceIndex[local]!;
      if (index.trees.has(sourceIdx) || !index.trees.has(local)) continue;
      const [origX, origZ] = cropped.trees[local]!;
      assert.ok(Math.abs(instances[local * stride]! - origX) < 1e-4 && Math.abs(instances[local * stride + 2]! - origZ) < 1e-4,
        `colliding local index ${local} stays at its own Alexanderplatz spot`);
      assert.ok(instances[local * stride + 1]! > -10, `colliding local index ${local} is not wrongly removed`);
      collidingUntouched++;
    }
    assert.ok(collidingUntouched > 0, "verifies local indices that collide with full-map survey keys");

    // Surveyed yard trees added on top of the cropped map must stay strictly inside the cropped outline.
    const extraCount = field.count - cropped.trees.length;
    assert.ok(extraCount > 0 && extraCount < 1000, `only Alexanderplatz yard trees added (${extraCount})`);
    for (let i = cropped.trees.length; i < field.count; i++) {
      const p: [number, number] = [instances[i * stride]!, instances[i * stride + 2]!];
      assert.ok(pointInBox(p, cropped.bounds) && pointInRing(p, meta.outline), `yard tree ${i} stays inside crop`);
    }

    // Repeated instances(day) calls on the same day return the cached buffer.
    assert.equal(field.instances(180), instances);
  });
});
