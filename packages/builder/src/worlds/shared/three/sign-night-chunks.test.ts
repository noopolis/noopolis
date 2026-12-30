import { expect, it } from "vitest";
import { facadeDetailedFragmentShader, facadeFragmentShader } from "./facade-shader.ts";
import { signNightChunk } from "./sign-night-chunks.ts";

it("parts the glowing boards and panes of a front into shops, by night and in the Detailed look alone", () => {
  expect(facadeFragmentShader).not.toContain("signNight");
  expect(facadeDetailedFragmentShader).toMatch(/if\(red\)outColor=mix\([^;]+signNight\(albedo,roof,N\),nightGlow\);/);
  // The night's own code follows the shared one, so that a board does not end in the one colour of its face.
  expect(facadeDetailedFragmentShader.indexOf("signNight(albedo")).toBeGreaterThan(facadeDetailedFragmentShader.indexOf("wallAlbedo*1.45,nightGlow"));
});

it("lays the shops along the map, with no scale from the wall's direction, which would tremble far from the middle", () => {
  expect(signNightChunk).toContain("float s=(side?point.z:point.x)+4096.");
  expect(signNightChunk.match(/#ifdef NIGHT_LAMPS/g)).toHaveLength(1);
  expect(signNightChunk.endsWith("#endif\n")).toBe(true);
});
