import assert from "node:assert/strict";
import { AlwaysStencilFunc, EqualStencilFunc, NotEqualStencilFunc, ReplaceStencilOp, type RawShaderMaterial } from "three";
import { test } from "vitest";
import { SceneMaterials } from "./scene-material.ts";
import { StoreySections } from "./storey-section.ts";

// One pixel's stencil value through a material's test: whether the material draws there, and the value after.
function draw(material: RawShaderMaterial, stencil: number): [boolean, number] {
  const ref = material.stencilRef & material.stencilFuncMask, have = stencil & material.stencilFuncMask;
  const passes = !material.stencilWrite || material.stencilFunc === AlwaysStencilFunc ||
    (material.stencilFunc === NotEqualStencilFunc ? ref !== have : material.stencilFunc === EqualStencilFunc ? ref === have : false);
  if (!passes || !material.stencilWrite || material.stencilZPass !== ReplaceStencilOp) return [passes, stencil];
  return [passes, (stencil & ~material.stencilWriteMask) | (material.stencilRef & material.stencilWriteMask)];
}

// A pixel drawn through a sequence of materials: which of them drew.
function through(stencil: number, ...materials: RawShaderMaterial[]): boolean[] {
  return materials.map((material) => {
    const [drew, after] = draw(material, stencil);
    stencil = after;
    return drew;
  });
}

const materials = new SceneMaterials(), ground = materials.ground(), hole = materials.groundHole(), sunken = materials.groundSunken();

test("sunken water opens at street level: the land under it stays out and the water draws through the opening", () => {
  assert.deepEqual(through(0, hole, ground, sunken), [true, false, true]);
});

test("a bridge deck over the water keeps its pixels: neither the opening nor the water below takes them", () => {
  assert.deepEqual(through(0, ground, hole, ground, sunken), [true, false, false, false]);
});

test("a cutaway's hole stays open: no ground, opening or water draws in it", () => {
  assert.deepEqual(through(0, materials.stencilMask(1), hole, ground, sunken), [true, false, false, false]);
});

test("the opening draws no colour and no depth; the water tests and writes depth", () => {
  assert.equal(hole.colorWrite, false);
  assert.equal(hole.depthWrite, false);
  assert.equal(sunken.depthWrite, true);
});

test("storey cutaways reuse the base model and facade shader programs without STOREY_CUT defines", () => {
  const scene = new SceneMaterials(), sections = new StoreySections();
  scene.setSceneMode(true);
  const solid = scene.model(false, "solid"), facade = scene.facade();
  assert.equal(solid.uniforms["cutHeight"]?.value, 1e9);
  assert.equal(facade.uniforms["cutHeight"]?.value, 1e9);
  assert.deepEqual(solid.defines, { ANCIENT_ONLY: 1 });
  assert.deepEqual(facade.defines, { ANCIENT_ONLY: 1 });
  assert.deepEqual(scene.model(true, "solid").defines, { ANCIENT_ONLY: 1, UNSKINNED: 1 });
  const [cutSolid] = sections.materials(solid, 4.2);
  const [cutFacade] = sections.materials(facade, 3.1);
  assert.equal(cutSolid!.fragmentShader, solid.fragmentShader);
  assert.deepEqual(cutSolid!.defines, solid.defines);
  assert.equal(cutSolid!.uniforms["cutHeight"]?.value, 4.2);
  assert.equal(cutFacade!.fragmentShader, facade.fragmentShader);
  assert.deepEqual(cutFacade!.defines, facade.defines);
  assert.equal(cutFacade!.uniforms["cutHeight"]?.value, 3.1);
  sections.dispose();
  scene.dispose();
});
