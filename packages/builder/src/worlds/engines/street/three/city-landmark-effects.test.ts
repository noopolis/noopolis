import { describe, expect, it } from "vitest";
import { cityMesh, selfLit } from "../../../shared/three/city-mesh.ts";
import { activeLandmarkNightEffects, type DrawnLandmarkEffect } from "./city-landmark-effects.ts";

function makeSpark(x: number): ReturnType<typeof cityMesh> {
  const m = cityMesh();
  m.box(x, 10, 0, 0.4, 0.4, 0.4, selfLit("#fff8e0", true));
  m.radius = 2;
  return m;
}

describe("activeLandmarkNightEffects", () => {
  const effect: DrawnLandmarkEffect = {
    at: [10, 0, 20],
    sparklePhases: [makeSpark(0), makeSpark(1), makeSpark(2)],
    sparkleMinutes: 5,
    beacon: { mesh: makeSpark(3), rpm: 1 },
  };

  it("returns nothing in daylight", () => {
    expect(activeLandmarkNightEffects([effect], 0.1, 21 * 60 + 2, 10)).toEqual([]);
  });

  it("emits beacon after dusk and hourly sparkle only during the first 5 minutes of each hour", () => {
    const quiet = activeLandmarkNightEffects([effect], 0.9, 21 * 60 + 18, 10);
    expect(quiet).toHaveLength(1);
    expect(quiet[0]?.model).toBe(effect.beacon?.mesh);

    const sparkling = activeLandmarkNightEffects([effect], 0.9, 22 * 60 + 3, 10);
    expect(sparkling).toHaveLength(2);
    expect(sparkling[0]?.model).toBe(effect.sparklePhases[1]);
    expect(sparkling[1]?.model).toBe(effect.beacon?.mesh);

    const nextPhase = activeLandmarkNightEffects([effect], 0.9, 22 * 60 + 3, 11);
    expect(nextPhase[0]?.model).not.toBe(sparkling[0]?.model);
  });
});
