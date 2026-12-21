import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { sunFragmentChunk, sunVertexChunk } from "./sun-chunks.ts";
import { sceneFragmentShader, sceneInkShader } from "./shader-chunks.ts";

describe("sun GLSL3 shader chunks", () => {
  test("vertex and fragment chunks expose matching sun uniforms, varyings and shading hooks", () => {
    const vert = sunVertexChunk();
    const frag = sunFragmentChunk();

    assert.match(vert, /uniform\s+highp\s+mat4\s+sunLightMatrix\s*;/);
    assert.match(vert, /out\s+highp\s+vec4\s+sunShadowCoord\s*;/);
    assert.match(vert, /void\s+sunVertex\s*\(\s*vec3\s+worldPos\s*\)/);

    for (const uniform of ["sunShadowMap", "sunShadowParams", "sunDir", "sunColor", "sunAmbient", "sunGrade", "sunSkyTint"]) {
      assert.ok(frag.includes(uniform), `missing fragment uniform ${uniform}`);
    }
    assert.match(frag, /in\s+highp\s+vec4\s+sunShadowCoord\s*;/);
    for (const fn of ["sunShadowAt", "sunToneGrade", "sunShadeWith", "sunShade", "waterSunReflection"]) {
      assert.ok(frag.includes(fn + "("), `missing helper ${fn}`);
    }
    // Supports legacy daylightGain fallback, single-tap (medium) and 4-tap PCF (high) shadow sampling.
    assert.ok(frag.includes("sunShadowParams.x<-0.5") && frag.includes("base*daylightGain"));
    assert.ok(frag.includes("sunShadowParams.z<0.5"));
    assert.equal(frag.match(/texture\(sunShadowMap/g)?.length, 5);
  });

  test("scene shader preserves self-colored night emissive beacons (ownGlow) in GLSL3 alongside sun shading", () => {
    assert.ok(sceneInkShader.includes("color.b<-2.5"), "detects ownGlow sentinel below -2.5");
    assert.ok(sceneInkShader.includes("-3.-color.b"), "decodes ownGlow blue channel");
    assert.ok(sceneInkShader.includes("flat out float lampFlag"), "passes flat lampFlag to fragment");
    assert.ok(sceneFragmentShader.includes("flat in float lampFlag"), "reads flat lampFlag in fragment");
    assert.ok(sceneFragmentShader.includes("inkBase*1.15"), "emits self-colored beacon glow at night");
    // Roofs lay their cover over the base colour first (roof-cover-chunks.ts); the sun shades the result.
    assert.ok(sceneFragmentShader.includes("roofSurface(inkBase,"), "lays roof covers over the base colour");
    assert.ok(sceneFragmentShader.includes("sunShade(ink,N,false,shadowVis)"), "applies directional sun shading");
  });
});
