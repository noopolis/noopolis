// The small Dutch bricks belong to the detailed look of Amsterdam alone: every other program keeps its own numbers, so
// not one pixel of another look or city moves.
import { describe, expect, it } from "vitest";
import { groundDetailedFragmentShader, groundFragmentShader } from "./ground-shader.ts";
import { SceneMaterials } from "./scene-material.ts";
import { facadeDetailChunk } from "./facade-detail-chunks.ts";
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
    materials.setAmsterdamSurface(true);
    expect(small()).toBe(1);
    expect(materials.ground().defines?.["SMALL_BRICK"]).toBeUndefined();
    materials.setAmsterdamSurface(false);
    expect(small()).toBeUndefined();
  });

  it("show one grid of joints on the slabs, never a second pattern over it", () => {
    const amsterdam = /#ifdef SMALL_BRICK\n {2}\} else if \(code > 9\.5 && code < 10\.5\) \{[^}]*?layer = ([\d.]+)/.exec(groundDetailedFragmentShader);
    expect(amsterdam?.[1]).toBe("3.0"); // The grain of plaster has no joints.
  });

  it("build the houses of Amsterdam on every side, where another city keeps its cut stone", () => {
    const rule = /if \(DUTCH_WALL && [^\n]*\{\n([\s\S]*?)\n {2}\}/.exec(facadeDetailChunk)![1]!;
    expect(rule).toMatch(/if \(!pale\) \{ layer = 2\.0; tile = 0\.75;/);
    expect(rule).not.toMatch(/layer = 1\.0/);
    expect(facadeDetailChunk).toContain("#define DUTCH_WALL planarWater");
  });

  it("keep the window glass of houseboats off the lamps of every other moving thing", () => {
    expect(sceneFragmentShader).toContain("if(lampFlag>1.5 && lampFlag<2.5 && isTraffic>1.5){");
  });

  it("dull Dutch red cycle lanes in the detailed look only, leaving other looks and cities unchanged", () => {
    const smallBrickBlock = /vec3 streetColour\(vec3 c,float code\)\{\n#ifdef SMALL_BRICK([\s\S]*?)#endif/.exec(groundDetailedFragmentShader)?.[1] ?? "";
    expect(smallBrickBlock).toContain("if(code>8.5&&code<9.5)return mix(grey,c,.34)*.68;");
    expect(groundDetailedFragmentShader).toContain("#define WORN_CYCLE if(code>8.5&&code<9.5)");
    expect(groundDetailedFragmentShader).not.toContain("dutch&&code>8.5");
    expect(groundFragmentShader).not.toContain("streetColour");
    expect(groundFragmentShader).not.toContain("WORN_CYCLE");
  });
});
