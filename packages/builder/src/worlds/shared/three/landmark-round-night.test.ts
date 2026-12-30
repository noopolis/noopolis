import { expect, it } from "vitest";
import { BRONZE_NIGHT, roundLitChunk, roundNightChunk } from "./landmark-round-night.ts";
import { STONE_FINISHES, stoneFragmentShader } from "./landmark-stone-shader.ts";

it("lets no fold of a round body choose its own place in the field of the lamps, which would cut it into patches", () => {
  const lamps = /vec2 roundLamps\([\s\S]*?\n}/.exec(roundNightChunk)![0];
  expect(lamps).toContain("lampsNear(p.xz+aside)");
  expect(lamps).not.toMatch(/N\.xz|p\+N|step\(/);
  // The light turns with the surface without an end: half of it is left where the surface looks along the light.
  expect(lamps).toContain("*.5+.5");
});

it("puts that light in place of the wall's, and no uplight of a bay on a round body", () => {
  const main = stoneFragmentShader.slice(stoneFragmentShader.indexOf("void main(){"));
  const wall = main.indexOf("vec3 c=nightFront("), round = main.indexOf("if(rounded)c=roundNight("), bay = main.indexOf("float bay="), flood = main.indexOf("power=floodAt(h)*roundFlood("), added = main.indexOf("vec3 flood=FLOODLIGHT");
  expect([wall, round, bay, flood, added]).toEqual([wall, round, bay, flood, added].sort((a, b) => a - b));
  expect(wall).toBeGreaterThan(0);
  for (const finish of ["VERDIGRIS", "STATUE", "MARBLE", "BRONZE", "GOLD"]) expect(/bool roundBody[^}]+}/.exec(roundNightChunk)![0]).toContain(`kind==${finish}`);
});

it("keeps bronze dark and green by night, and leaves the day program as it was", () => {
  const paint = STONE_FINISHES.find(([name]) => name === "verdigris")!.slice(1) as number[], [r, g, b] = paint.map((c, i) => c * BRONZE_NIGHT[i]!);
  expect(g!).toBeGreaterThan(r! * 1.2);
  expect(g!).toBeGreaterThan(b! * 1.1);
  expect(g!).toBeLessThan(.22);
  for (const chunk of [roundNightChunk, roundLitChunk]) expect(chunk.trim()).toMatch(/^#ifdef NIGHT_LAMPS[\s\S]*#endif$/);
});
