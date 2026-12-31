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
  // Amsterdam's roofs keep one tone from the street to the far blocks, which have lost their covers.
  assert.match(sceneFragmentShader, /if\(cover<5\.5\)base=cityRoof\(base\);/);
  assert.match(facadeFragmentShader, /vec3 tiles=cityRoof\(albedo\)/);
  assert.match(facadeFragmentShader, /uniform float materialPass;/);
  assert.match(facadeFragmentShader, /facadeGlassResponse\(/);
  assert.match(facadeFragmentShader, /facadeContactFactor\(/);
  assert.match(groundFragmentShader, /uniform float materialPass;/);
  assert.match(groundFragmentShader, /if\(materialPass>\.5\)/);
});

test("the first bay keeps the same width and gable slope when a drag swaps pixel pairs", () => {
  // A helper pixel outside the wall can have negative coordinates. Clamping before taking
  // a derivative halves the first bay's measured width on alternating pixel columns.
  assert.ok(facadeFragmentShader.includes("fwidth(face.x)*bay"));
  assert.ok(facadeFragmentShader.includes("vec2(dFdx(face.x),dFdy(face.x))"));
  assert.ok(facadeFragmentShader.includes("wallFrame(N,point,face.x)"));
});
