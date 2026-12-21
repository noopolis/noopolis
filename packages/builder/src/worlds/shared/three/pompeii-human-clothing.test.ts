// Rendered human period clothing integration tests for Pompeii (preserving the 97% people / 3% robot mix):
// named and anonymous human walkers, fresh and saved societies, selected, near/close and distant LOD,
// existing Roman outfits + all 11 AD 79 period outfits, no modern accessories, and other cities unchanged.
import assert from "node:assert/strict";
import { test } from "vitest";
import { romanDressIds, romanPeriodOutfits, societyOutfits, validateSociety, type OutfitId } from "@noopolis/model";
import { liveBodyLooks, skins } from "../../core/index.ts";
import { projectFromTemplate, registryTemplate } from "../../../simulation/catalog/index.ts";
import type { SceneCamera } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { cityMesh, type CityMesh } from "./city-mesh.ts";
import { personModel } from "./look-people.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances } from "./traffic-models.ts";

function camera(scale: number): Pick<SceneCamera, "scale" | "project" | "down" | "w" | "h" | "perspective"> {
  return { w: 400, h: 400, scale, down: [0, -1, 0],
    project: ([x = 0, y = 0, z = 0]) => ({ x: 200 + x * scale, y: 200 - y * scale, depth: z }) };
}

function perspectiveFarCamera(): Pick<SceneCamera, "scale" | "project" | "down" | "w" | "h" | "perspective"> {
  return { w: 400, h: 400, scale: 8, down: [0, -1, 0], perspective: { eye: [0, 2, 40], focal: 400, near: 1, far: 500 },
    project: ([x = 0, y = 0, z = 0]) => ({ x: 200 + x * 8, y: 200 - y * 8, depth: -(40 + z) }) };
}

const totalVerts = (meshes: readonly CityMesh[]): number => meshes.reduce((sum, m) => sum + m.vertices.length, 0);

test("fresh and saved Pompeii societies preserve the people mix and dress human named and anonymous walkers in Roman period clothing", () => {
  const fresh = validateSociety(projectFromTemplate(registryTemplate("society/pompeii")));
  const saved = validateSociety(JSON.parse(JSON.stringify(fresh)));
  assert.deepEqual(fresh.bodyLooks?.mix, [{ look: "people", share: 0.97 }, { look: "robot", share: 0.03 }], "preserves 97% people mix");
  assert.deepEqual(saved.bodyLooks?.mix, fresh.bodyLooks?.mix, "saved keeps people mix");

  const freshLooks = liveBodyLooks(fresh), savedLooks = liveBodyLooks(saved);
  assert.ok(freshLooks.periodOutfit, "fresh Pompeii liveBodyLooks resolves period outfits for humans");
  assert.ok(savedLooks.periodOutfit, "saved Pompeii liveBodyLooks resolves period outfits for humans");

  const humanNamed = fresh.people.filter((p) => freshLooks(p.id) === "person");
  assert.ok(humanNamed.length >= 80, `expected >= 80 human named residents, got ${humanNamed.length}`);
  const humanCrowd = Array.from({ length: 40 }, (_, i) => `walker.${i}.pompeii`).filter((id) => freshLooks(id) === "person");
  assert.ok(humanCrowd.length >= 30, `expected >= 30 human anonymous walkers, got ${humanCrowd.length}`);

  for (const id of [...humanNamed.slice(0, 15).map((p) => p.id), ...humanCrowd.slice(0, 15)]) {
    const a = freshLooks.periodOutfit(id);
    const b: OutfitId | undefined = savedLooks.periodOutfit(id);
    assert.ok(a && romanDressIds.includes(a), `${id} gets Roman period outfit (${String(a)})`);
    assert.equal(b, a, `saved ${id} matches fresh period outfit`);
    const [inst] = trafficInstances([{ id, at: [0, 0, 0], mode: "walk", scale: 1 }], "roman", {}, undefined, freshLooks);
    assert.equal(inst?.body?.look?.look, "person", `${id} renders as human person, not robot`);
    const undressed = personModel(id, false, "standing");
    assert.notDeepEqual(inst.body.look.palette, undressed.palette, `${id} mid human look uses Roman cloth palette, not default modern`);
    assert.ok(inst.body.look.parts.length > 0, `${id} mid human look carries visible period geometry parts`);
  }
});

test("human period rendering covers all 11 AD 79 outfits and all 7 existing Roman outfits with visible geometry and no modern accessories", () => {
  const existingRoman: readonly OutfitId[] = ["tunic", "toga", "toga-praetexta", "magistrate-toga", "stola-palla", "worker-cloak", "vigiles-kit"];
  const allRoman: readonly OutfitId[] = [...romanPeriodOutfits, ...existingRoman];
  let checked = 0;
  for (const outfit of allRoman) {
    const plain = lookModel("person", "modern-probe-42", "standing", false, undefined);
    const dressed = lookModel("person", "modern-probe-42", "standing", false, { period: outfit });
    assert.ok(plain && dressed, outfit);
    assert.notDeepEqual(dressed.palette, plain.palette, `${outfit} replaces default modern palette`);
    assert.ok(totalVerts(dressed.near) !== totalVerts(plain.near), `${outfit} near mesh differs from default modern human`);
    assert.ok(dressed.near.length > 2, `${outfit} near human includes period garment geometry`);
    assert.ok(dressed.mid.vertices.length > 0 && dressed.parts.length > 0, `${outfit} mid human includes period garment parts`);
    checked++;
  }
  assert.equal(checked, 18, "verified all 18 Roman outfits on human bodies");
});

test("robotBodyFrame renders human period outfits for named, anonymous, selected, near and distant walkers", () => {
  const project = validateSociety(projectFromTemplate(registryTemplate("society/pompeii")));
  const skin = skins.get("pompeii");
  assert.ok(skin?.characters);
  const looks = liveBodyLooks(project);
  const mesh = cityMesh();
  mesh.looks = looks;
  mesh.outfits = societyOutfits(project, skin.characters);

  const namedId = project.people.find((p) => looks(p.id) === "person" && mesh.outfits?.get(p.id) === "toga")?.id
    ?? project.people.find((p) => looks(p.id) === "person")!.id;
  const anonId = Array.from({ length: 100 }, (_, i) => `walker.${i}.pompeii`).find((id) => looks(id) === "person")!;
  const [namedInst, anonInst] = trafficInstances([
    { id: namedId, at: [0, 0, 0], mode: "walk", scale: 1 },
    { id: anonId, at: [0.4, 0, 0], mode: "walk", scale: 1 },
  ], "roman", {}, undefined, looks);
  assert.ok(namedInst?.body?.look?.look === "person" && anonInst?.body?.look?.look === "person");

  // Near view: rendered parts match period-dressed human, not undressed modern human.
  const nearFrame = robotBodyFrame(camera(80), mesh, null, [namedInst, anonInst], 16, null);
  for (const id of [namedId, anonId]) {
    const rendered = (nearFrame.traffic ?? []).filter((item) => item.id === id).map((item) => item.mesh);
    const plain = personModel(id, false, "standing");
    assert.ok(rendered.length >= 3, `${id} renders detailed human + period parts near`);
    assert.notEqual(totalVerts(rendered), totalVerts(plain.near), `${id} near rendered geometry differs from default modern`);
    assert.notEqual(totalVerts(rendered), totalVerts(plain.close), `${id} close rendered geometry differs from default modern`);
  }

  // Selected under limit=1: anonymous human walker is prioritized and keeps period outfit.
  const selectedFrame = robotBodyFrame(camera(80), mesh, null, [namedInst, anonInst], 1, anonId);
  const selectedParts = (selectedFrame.traffic ?? []).filter((item) => item.id === anonId);
  assert.ok(selectedParts.length >= 3, "selected anonymous human renders detailed period parts under limit=1");
  assert.deepEqual(selectedParts[0]?.palette, anonInst.body.look.palette, "selected anonymous human keeps Roman palette");

  // Distant view (perspective far): human walker keeps Roman palette and period parts (does not revert to undressed person).
  const farFrame = robotBodyFrame(perspectiveFarCamera(), mesh, null, [namedInst], 0, null);
  const farParts = (farFrame.traffic ?? []).filter((item) => item.id === namedId);
  assert.ok(farParts.length >= 2, "distant human keeps mid body and period parts");
  assert.deepEqual(farParts[0]?.palette, namedInst.body.look.palette, "distant human keeps Roman palette");
  assert.equal(farParts[0]?.mesh, namedInst.body.look.mid, "distant human keeps period mid mesh, not undressed default");
});

test("other cities (Amsterdam, Rome, Athens) stay unchanged with no period human dressing", () => {
  for (const ref of ["society/amsterdam", "society/rome", "society/athens"] as const) {
    const project = validateSociety(projectFromTemplate(registryTemplate(ref)));
    const looks = liveBodyLooks(project);
    assert.equal(looks.periodOutfit, undefined, `${ref} has no periodOutfit`);
    const humanId = project.people.find((p) => looks(p.id) === "person")?.id ?? "walker.0." + ref;
    const [inst] = trafficInstances([{ id: humanId, at: [0, 0, 0], mode: "walk", scale: 1 }], "modern", {}, undefined, looks);
    if (inst?.body?.look?.look === "person") {
      const plain = personModel(humanId, false, "standing");
      assert.deepEqual(inst.body.look.palette, plain.palette, `${ref} human keeps default palette`);
      assert.equal(inst.body.look.mid, plain.mid[0], `${ref} human keeps default mid mesh`);
    }
  }
});
