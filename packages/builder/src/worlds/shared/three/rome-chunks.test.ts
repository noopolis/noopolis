import { describe, expect, it } from "vitest";
import { romeGroundChunk } from "./rome-ground-chunks.ts";
import { romeMasonryChunk, romeModelChunk, romeWallChunk } from "./rome-wall-chunks.ts";

describe("the walls and streets of Rome up close", () => {
  // A normal taken from derivatives shivers. Times a place far from the middle of the map it threw every pixel of the
  // masonry somewhere else, which showed as black grains on garden walls and substructures.
  it("measures a wall along an axis and not along its shivering normal", () => {
    expect(romeMasonryChunk).toMatch(/float romeAcross\(vec3 p, vec3 N\) \{ return [^*]*\* 1\.07 \? p\.x : p\.z; \}/);
    for (const chunk of [romeWallChunk, romeModelChunk]) {
      expect(chunk).toContain("romeAcross(");
      expect(chunk).not.toMatch(/dot\(p\.xz, normalize|dot\(point, frame/);
    }
  });

  it("fills the joints of the basalt darker than the stone", () => {
    const fill = /vec3 fill=vec3\(([\d.]+)/.exec(romeGroundChunk)?.[1];
    expect(Number(fill)).toBeLessThan(.2);
  });
});
