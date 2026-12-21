// Rendered-outfit integration tests for Pompeii AD 79 period clothing: named and anonymous walkers, fresh and saved
// societies, selection priority, near vs far LOD, and actual rendered garment/headwear geometry (not just assigned ids).
import assert from "node:assert/strict";
import { test } from "vitest";
import { romanDressIds, romanPeriodOutfits, societyOutfits, validateSociety } from "@noopolis/model";
import { dressingOf, skins } from "../../../core/index.ts";
import { robotHardware, type SceneCamera } from "../../../shared/layout/index.ts";
import { cityMesh, detailedRobotParts, robotBodyFrame, trafficInstances } from "../../../shared/three/index.ts";
import type { CityMesh, TrafficInstance } from "../../../shared/three/index.ts";
import { pompeiiSociety } from "../../../../simulation/cities/pompeii-society.ts";
import { drawnStreetModel } from "./street-drawing.ts";

function camera(scale: number): Pick<SceneCamera, "scale" | "project" | "down" | "w" | "h" | "perspective"> {
  return { w: 400, h: 400, scale, down: [0, -1, 0],
    project: ([x = 0, y = 0, z = 0]) => ({ x: 200 + x * scale, y: 200 - y * scale, depth: z }) };
}

function walk(id: string, x = 0): TrafficInstance {
  const [instance] = trafficInstances([{ id, at: [x, 0, 0], mode: "walk", scale: 1 }]);
  assert.ok(instance, "traffic instance built for " + id);
  return instance;
}

const partVerts = (parts: readonly CityMesh[]): readonly number[] => parts.map((m) => m.vertices.length);

test("every Pompeii period garment and headwear draws extra rendered geometry in both near and far detail", () => {
  const hw = robotHardware("pompeii-render-probe");
  let renderedPeriodCount = 0;
  for (const close of [true, false]) {
    const bare = detailedRobotParts(hw, "standing", "plain", false, undefined, close);
    const bareBody = bare[0]!.vertices.length, bareHead = bare[1]!.vertices.length;
    const plainTunic = detailedRobotParts(hw, "standing", "tunica-poor", false, undefined, close)[0]!.vertices.length;
    assert.ok(plainTunic > bareBody, `tunica-poor adds rendered cloth geometry (close=${String(close)})`);
    for (const id of romanPeriodOutfits) {
      const dressed = detailedRobotParts(hw, "standing", id, false, undefined, close);
      assert.ok(dressed[0]!.vertices.length > bareBody, `${id} renders more chassis vertices than bare (close=${String(close)})`);
      if (close) renderedPeriodCount++;
    }
    for (const withTrim of ["tunica-citizen", "tunica-opifex", "tunica-puer"] as const) {
      const verts = detailedRobotParts(hw, "standing", withTrim, false, undefined, close)[0]!.vertices.length;
      assert.ok(verts > plainTunic, `${withTrim} renders extra trim vertices over plain tunic (close=${String(close)})`);
    }
    for (const withHead of ["tunica-femina", "miles-sagum", "gladiator-thraex"] as const) {
      const headVerts = detailedRobotParts(hw, "standing", withHead, false, undefined, close)[1]!.vertices.length;
      assert.ok(headVerts > bareHead, `${withHead} renders extra headwear vertices (close=${String(close)})`);
    }
  }
  assert.equal(renderedPeriodCount, romanPeriodOutfits.length, "checked all 11 period outfits");
});

test("fresh and saved Pompeii societies dress named and anonymous walkers identically through the Pompeii skin", () => {
  const skin = skins.get("pompeii");
  assert.ok(skin?.characters?.period === "roman-ad79", "pompeii skin opts into roman-ad79 period dressing");
  const fresh = validateSociety(pompeiiSociety());
  const saved = validateSociety(JSON.parse(JSON.stringify(fresh)));
  const freshOutfits = societyOutfits(fresh, skin.characters);
  const savedOutfits = societyOutfits(saved, skin.characters);
  const drawn = drawnStreetModel("pompeii", dressingOf(skin));
  assert.ok(drawn, "drawnStreetModel resolves pompeii");
  assert.ok(fresh.people.length >= 90, "expected >= 90 named Pompeii residents");

  for (const person of fresh.people) {
    const a = freshOutfits.get(person.id), b = savedOutfits.get(person.id);
    assert.ok(a && romanDressIds.includes(a), `${person.id} wears Roman period dress (${String(a)})`);
    assert.equal(b, a, `saved ${person.id} keeps identical period outfit`);
  }
  const crowdSeen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const id = `walker.${i}.pompeii`;
    const a = freshOutfits.get(id), b = savedOutfits.get(id);
    assert.ok(a && romanDressIds.includes(a), `anonymous ${id} wears Roman period dress (${String(a)})`);
    assert.equal(b, a, `saved anonymous ${id} keeps identical period outfit`);
    crowdSeen.add(a);
  }
  assert.ok(crowdSeen.size >= 5, "anonymous crowd renders multiple period outfits");
});

test("robotBodyFrame renders period garments on named and anonymous walkers, respects selection, and handles near vs far", () => {
  const skin = skins.get("pompeii");
  assert.ok(skin?.characters);
  const society = validateSociety(pompeiiSociety());
  const outfits = societyOutfits(society, skin.characters);
  const mesh = cityMesh();
  mesh.outfits = outfits;

  const namedId = society.people.find((p) => outfits.get(p.id) === "gladiator-thraex")?.id ?? society.people[0]!.id;
  const anonId = "walker.7.pompeii";
  const namedWalker = walk(namedId, 0);
  const anonWalker = walk(anonId, 0.4);

  // Near view: both named and anonymous walkers render their period garment meshes (more vertices than bare robot).
  const nearFrame = robotBodyFrame(camera(80), mesh, null, [namedWalker, anonWalker], 16, null);
  const nearItems = nearFrame.traffic ?? [];
  for (const id of [namedId, anonId]) {
    const rendered = nearItems.filter((item) => item.id === id).map((item) => item.mesh);
    assert.ok(rendered.length >= 5, `${id} expanded to detailed parts near`);
    const bare = detailedRobotParts(robotHardware(id), "standing", "plain", false, undefined, true);
    assert.ok(rendered[0]!.vertices.length > bare[0]!.vertices.length, `${id} near chassis draws period garment`);
    const expected = detailedRobotParts(robotHardware(id), "standing", outfits.get(id), false, undefined, true);
    assert.deepEqual(partVerts(rendered.slice(0, 5)), partVerts(expected.slice(0, 5)), `${id} rendered parts match assigned period outfit`);
  }

  // Selection under tight limit (limit=1): selecting anonymous walker prioritizes its rendered period outfit over named walker.
  const selectedFrame = robotBodyFrame(camera(80), mesh, null, [namedWalker, anonWalker], 1, anonId);
  const selectedRendered = (selectedFrame.traffic ?? []).filter((item) => item.id === anonId).map((item) => item.mesh);
  const anonExpected = detailedRobotParts(robotHardware(anonId), "standing", outfits.get(anonId), false, undefined, true);
  assert.ok(selectedRendered.length >= 5, "selected anonymous walker gets detailed parts under limit=1");
  assert.deepEqual(partVerts(selectedRendered.slice(0, 5)), partVerts(anonExpected.slice(0, 5)), "selected anonymous walker renders period outfit");

  // Far view (below detailHeight): walkers fall back to 1 stand-in mesh each cleanly.
  const farFrame = robotBodyFrame(camera(10), mesh, null, [namedWalker, anonWalker], 16, null);
  const farItems = farFrame.traffic ?? [];
  assert.equal(farItems.filter((item) => item.id === namedId).length, 1, "far named walker uses single stand-in");
  assert.equal(farItems.filter((item) => item.id === anonId).length, 1, "far anonymous walker uses single stand-in");
});
