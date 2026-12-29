import { describe, expect, it } from "vitest";
import { groundDetailedFragmentShader, groundFragmentShader } from "./ground-shader.ts";
import { pompeiiGroundChunk, pompeiiModelChunk } from "./pompeii-chunks.ts";
import { sceneFragmentShader } from "./shader-chunks.ts";

describe("the surfaces of Pompeii up close", () => {
  it("draws them in the detailed look alone", () => {
    expect(groundDetailedFragmentShader).toContain(pompeiiGroundChunk);
    expect(groundFragmentShader).not.toContain("pompeiiGround(");
    // Models share one shader text, so every call stands behind the sign of the look.
    const calls = sceneFragmentShader.split("\n").filter((line) => line.includes("pompeiiFace(") && !line.startsWith("vec3 pompeiiFace("));
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatch(/closeLook>\.5 && pompeiiDetailed\(\)/);
  });

  it("lays the wheel grooves one cart gauge apart", () => {
    // The street hands over the distance from its middle in gauges, so the grooves lie half a gauge to each side.
    expect(pompeiiGroundChunk).toContain("abs(abs(wheelOffset)-.5");
  });

  it("measures walls and roofs without the shivering slope of a pixel", () => {
    expect(pompeiiModelChunk).not.toMatch(/normalize\(/);
  });
});
