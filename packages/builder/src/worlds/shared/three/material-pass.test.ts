import assert from "node:assert/strict";
import { afterEach, test } from "vitest";
import { pinCinematicLighting } from "../../core/index.ts";
import { facadeFragmentShader } from "./facade-shader.ts";
import { groundFragmentShader } from "./ground-shader.ts";
import { SceneMaterials } from "./scene-material.ts";
import { sceneFragmentShader } from "./shader-chunks.ts";

afterEach(() => {
  pinCinematicLighting(null);
});

test("SceneMaterials wires materialPass uniform to scene, facade, and ground shaders", () => {
  const materials = new SceneMaterials();
  const lighting = { gain: [1, 1, 1] as const, glow: 0 };

  materials.begin(lighting);
  assert.equal(materials.model(false, "solid").uniforms["materialPass"]?.value, 0);
  assert.equal(materials.facade().uniforms["materialPass"]?.value, 0);
  assert.equal(materials.ground().uniforms["materialPass"]?.value, 0);
  assert.equal(materials.groundSunken().uniforms["materialPass"]?.value, 0);

  pinCinematicLighting(true);
  materials.begin(lighting);
  assert.equal(materials.model(false, "solid").uniforms["materialPass"]?.value, 1);
  assert.equal(materials.facade().uniforms["materialPass"]?.value, 1);
  assert.equal(materials.ground().uniforms["materialPass"]?.value, 1);
  assert.equal(materials.groundSunken().uniforms["materialPass"]?.value, 1);

  materials.dispose();
});

test("material pass shader chunks are gated by materialPass and use filtered derivatives", () => {
  assert.match(sceneFragmentShader, /uniform float materialPass;/);
  assert.match(sceneFragmentShader, /roofMaterialResponse\(/);
  assert.match(facadeFragmentShader, /uniform float materialPass;/);
  assert.match(facadeFragmentShader, /facadeGlassResponse\(/);
  assert.match(facadeFragmentShader, /facadeContactFactor\(/);
  assert.match(groundFragmentShader, /uniform float materialPass;/);
  assert.match(groundFragmentShader, /if\(materialPass>\.5\)/);
});
