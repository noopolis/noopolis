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

test("evening shade grounds feet and keeps joints apart, and every other hour runs the code it ran before", () => {
  // Contact is found at real distances only when an eye looks at the evening.
  assert.match(AO_FRAGMENT_SHADER, /float evening = uEye\.w == 0\.0 \? 0\.0 : uEvening;[\s\S]*if \(evening > 0\.0\) \{ fromEye = true;/);
  // Each line of the tone curve that reads uEvening asks first if it is evening, or stands in a block that did.
  let open = false, uses = 0;
  for (const line of TONE_FRAGMENT_SHADER.split("\n")) {
    const asks = line.includes("uEvening > 0.0");
    if (line.includes("uEvening") && !line.startsWith("uniform")) { uses++; assert.ok(asks || open, `not behind the evening: ${line}`); }
    if (asks && line.trimEnd().endsWith("{")) open = true;
    else if (open && line.startsWith("  }")) open = false;
  }
  assert.ok(uses >= 5);
});
