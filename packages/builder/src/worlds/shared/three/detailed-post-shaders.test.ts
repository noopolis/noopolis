import assert from "node:assert/strict";
import { test } from "vitest";
import { facadeDetailedFragmentShader, facadeFragmentShader } from "./facade-shader.ts";
import { groundDetailedFragmentShader, groundFragmentShader } from "./ground-shader.ts";
import { AO_BLUR_FRAGMENT_SHADER, AO_FRAGMENT_SHADER, BRIGHT_FRAGMENT_SHADER, TONE_FRAGMENT_SHADER } from "./detailed-post-shaders.ts";

test("the 32-bit facade hash keeps its high bits for Caminito paint, persianas and lit windows", () => {
  for (const shader of [facadeFragmentShader, facadeDetailedFragmentShader]) {
    assert.match(shader, /precision highp int;[\s\S]*float rand\(/);
  }
});

test("current facade and ground shaders remain free of detailed texture samplers", () => {
  assert.equal(facadeFragmentShader.includes("detailAlb"), false);
  assert.equal(facadeFragmentShader.includes("sampleWallSurface"), false);
  assert.equal(groundFragmentShader.includes("detailAlb"), false);
  assert.equal(groundFragmentShader.includes("sampleGroundSurface"), false);
});

test("every look's facades draw the rooms behind their windows, with no texture reads", () => {
  for (const shader of [facadeFragmentShader, facadeDetailedFragmentShader]) assert.ok(shader.includes("interiorWindow("));
  const body = facadeFragmentShader.slice(facadeFragmentShader.indexOf("vec3 interiorWindow("), facadeFragmentShader.indexOf("// How much of a pixel"));
  assert.equal(/texture\(/.test(body), false);
});

test("detailed shaders include observer-gated surface relief, interior rooms, SSAO, bloom and ACES curve", () => {
  assert.ok(facadeDetailedFragmentShader.includes("sampler2DArray detailAlb"));
  assert.ok(facadeDetailedFragmentShader.includes("interiorWindow("));
  assert.ok(facadeDetailedFragmentShader.includes("sampleWallSurface("));
  assert.ok(groundDetailedFragmentShader.includes("sampler2DArray detailNrm"));
  assert.ok(groundDetailedFragmentShader.includes("sampleGroundSurface("));
  assert.ok(AO_FRAGMENT_SHADER.includes("tDepth"));
  assert.ok(AO_BLUR_FRAGMENT_SHADER.includes("uDepthTol"));
  assert.ok(BRIGHT_FRAGMENT_SHADER.includes("smoothstep"));
  assert.ok(TONE_FRAGMENT_SHADER.includes("ACES_IN") && TONE_FRAGMENT_SHADER.includes("acesFit"));
});

test("night paving cools the lamps' light but keeps a red-light window's glow red", () => {
  for (const shader of [groundFragmentShader, groundDetailedFragmentShader]) {
    const aside = shader.indexOf("lit-=accent;"), cool = shader.indexOf("lit*=mix(vec3(1.),vec3(.56,.68,.82)"), back = shader.indexOf("lit+=accent");
    assert.ok(aside >= 0 && cool > aside && back > cool, "the accent glow is set aside before the cooling and added back after it");
  }
});
