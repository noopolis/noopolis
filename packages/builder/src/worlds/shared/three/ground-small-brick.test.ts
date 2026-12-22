// The small Dutch bricks belong to the detailed look of Amsterdam alone: every other program keeps its own numbers, so
// not one pixel of another look or city moves.
import { describe, expect, it } from "vitest";
import { groundDetailedFragmentShader, groundFragmentShader } from "./ground-shader.ts";
import { SceneMaterials } from "./scene-material.ts";
import { sceneFragmentShader } from "./shader-chunks.ts";

/** What the preprocessor leaves of a detailed ground program that does not define SMALL_BRICK. */
const usual = (source: string): string => source.replace(/^\/\/ 20 x 10[\s\S]*?#endif\n/m, "").replace(/BRICK\([\d.]+, ?([\d.]+)\)/g, "$1");
const pattern = (source: string): string => /else if\(code<6\.5\)\{[\s\S]*?else if\(code<11\.5\)/.exec(source)![0];

describe("the small bricks of Amsterdam", () => {
  it("leave the ground of the other looks as it was written", () => {
    expect(groundFragmentShader).not.toMatch(/BRICK/);
    expect(pattern(groundFragmentShader)).toContain("vec3 b=bond(u,.11,1.2);");
    expect(pattern(groundFragmentShader)).not.toMatch(/dutchBrick|float (ss|bw|ts)=/);
  });

  it("leave the detailed ground of every other city as it was written", () => {
    expect(groundDetailedFragmentShader).toContain("bond(u,BRICK(.055,.11),1.2)");
    expect(pattern(usual(groundDetailedFragmentShader))).toBe(pattern(groundFragmentShader));
    expect(usual(groundDetailedFragmentShader)).toContain("layer = 0.0; tile = 1.25; bump = 0.62; albWeight = 0.52;");
  });

  it("are laid from the first frame in Amsterdam, and lifted again in the next city", () => {
    const materials = new SceneMaterials(), small = (): unknown => materials.ground(true).defines?.["SMALL_BRICK"];
    expect(small()).toBeUndefined();
    materials.setAmsterdamSurface(true, undefined);
    expect(small()).toBe(1);
    expect(materials.ground().defines?.["SMALL_BRICK"]).toBeUndefined();
    materials.setAmsterdamSurface(false, undefined);
    expect(small()).toBeUndefined();
  });

  it("keep the window glass of houseboats off the lamps of every other moving thing", () => {
    expect(sceneFragmentShader).toContain("if(lampFlag>1.5 && lampFlag<2.5 && isTraffic>1.5){");
  });
});
