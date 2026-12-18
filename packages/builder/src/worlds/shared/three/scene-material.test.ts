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

test("only merged blocks compile the plain roof path", () => {
  for (const detailed of [false, true]) for (const ghost of [false, true]) {
    const wall = materials.facade(ghost, detailed), block = materials.facade(ghost, detailed, true);
    assert.equal(wall.defines["BLOCK_ROOFS"], undefined);
    assert.equal(block.defines["BLOCK_ROOFS"], 1);
    assert.equal(materials.faded(block, .5).defines["BLOCK_ROOFS"], 1);
  }
});

test("cutaways retain the block roof shader, leaving the floor cap independent", () => {
  const sections = new StoreySections();
  const [cut, cap] = sections.materials(materials.facade(false, false, true), 3);
  assert.equal(cut!.defines.BLOCK_ROOFS, 1);
  assert.equal(cut!.defines.STOREY_CUT, 1);
  assert.equal(cap!.defines.BLOCK_ROOFS, undefined);
  sections.dispose();
});

test("only fixed outdoor models can skip the instance and indoor inputs", () => {
  for (const traffic of [false, true]) for (const indoor of [false, true]) {
    const solid = materials.model(traffic, "solid", 1, indoor);
    assert.equal(!!solid.defines.STATIC_EXTERIOR, !traffic && !indoor);
    assert.equal(materials.model(traffic, "blend", .5, indoor).defines.STATIC_EXTERIOR, undefined);
  }
});
