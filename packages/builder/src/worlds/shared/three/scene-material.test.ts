import assert from "node:assert/strict";
import { AlwaysStencilFunc, EqualStencilFunc, NotEqualStencilFunc, ReplaceStencilOp, Texture, type RawShaderMaterial } from "three";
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
  assert.equal(cut!.defines["BLOCK_ROOFS"], 1);
  assert.equal(cap!.defines["BLOCK_ROOFS"], undefined);
  sections.dispose();
});

test("only fixed outdoor models can skip the instance and indoor inputs", () => {
  for (const traffic of [false, true]) for (const indoor of [false, true, "enclosed"] as const) {
    const solid = materials.model(traffic, "solid", 1, indoor);
    assert.equal(!!solid.defines["STATIC_EXTERIOR"], !traffic && !indoor);
    assert.equal(materials.model(traffic, "blend", .5, indoor).defines["STATIC_EXTERIOR"], undefined);
  }
});

test("storey cutaways reuse the base model and facade shader programs without STOREY_CUT defines", () => {
  const scene = new SceneMaterials(), sections = new StoreySections();
  scene.setSceneMode(true);
  const solid = scene.model(false, "solid"), facade = scene.facade();
  assert.equal(solid.uniforms["cutHeight"]?.value, 1e9);
  assert.equal(facade.uniforms["cutHeight"]?.value, 1e9);
  assert.deepEqual(solid.defines, { ANCIENT_ONLY: 1, STATIC_EXTERIOR: 1 });
  assert.deepEqual(scene.model(false, "solid", 1, true).defines, { ANCIENT_ONLY: 1 });
  assert.deepEqual(scene.weather(1).defines, { ANCIENT_ONLY: 1 });
  assert.deepEqual(scene.ghost().defines, { ANCIENT_ONLY: 1 });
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

test("only the Detailed look's night, once its lamps are laid out, gives outdoor models the night tone", () => {
  const scene = new SceneMaterials(), lamps = { texture: new Texture(), frame: [0, 0, 1, 1] as const };
  const light = { texture: new Texture(), frame: [0, 0, 1, 1] as const, floor: 0, sources: [1, 1] as const };
  const day = scene.model(false, "solid");
  scene.lightWith({ ...light, lamps });
  assert.equal(scene.model(false, "solid").defines["NIGHT_LAMPS"], 1);
  assert.equal(scene.model(false, "solid", 1, "enclosed").defines["NIGHT_LAMPS"], undefined);
  assert.equal(scene.model(true, "solid").defines["NIGHT_LAMPS"], undefined);
  // What stands in the street follows by a uniform, so its program stays the one of the day.
  assert.equal(day.uniforms["streetNight"]?.value, 1);
  scene.lightWith(light);
  assert.equal(day.uniforms["streetNight"]?.value, 0);
  assert.equal(scene.model(false, "solid"), day);
  assert.equal(day.defines["NIGHT_LAMPS"], undefined);
  scene.dispose();
});
