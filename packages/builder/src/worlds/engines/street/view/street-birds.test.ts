import { describe, expect, it } from "vitest";
import { eyeCamera } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { birdSpots, PER_METRE, pigeons } from "../layout/city-birds.ts";
import { preloadBodyModels } from "../../../shared/three/index.ts";
import { pigeonMesh } from "../three/bird-models.ts";
import { birdTraffic, PIGEON_REACH } from "./street-birds.ts";

// Two squares straight ahead of the eye (a camera faces away from its front), one 15 m off and one 400 m down the street.
const square = (x: number): unknown => ({ kind: "square", rings: [], box: [x - 20 * PER_METRE, x + 20 * PER_METRE, -20 * PER_METRE, 20 * PER_METRE] });
const map = { hasTerrain: false, ways: [], stops: [], canals: [], cover: [square(15 * PER_METRE), square(400 * PER_METRE)] } as unknown as CityMap;

describe("street birds", () => {
  it("places shared authored models at each flock point with its pose, heading and scale", async () => {
    await preloadBodyModels(["birds", "birds-far"]);
    const flock = birdSpots(map).flocks[0]!;
    const expected = pigeons(flock, 10, []);
    // Frame the entire flock above the detail threshold, then view it from down the street.
    for (const [metres, near] of [[4, true], [35, false]] as const) {
      const camera = eyeCamera([flock.x - metres * PER_METRE, .6, 0], -Math.PI / 2, .08, 35, 1200, 750, 4000);
      const drawn = birdTraffic(map, 10, camera, []);
      expect(drawn).toHaveLength(expected.length);
      for (const [index, bird] of expected.entries()) {
        const item = drawn[index]!, pose = bird.pose === "peck" ? "peck" : "stand";
        expect(item.at).toEqual(bird.at);
        expect(item.heading).toBe(bird.heading);
        expect(item.scale).toBe(PER_METRE);
        expect(item.mesh).toBe(pigeonMesh(pose, near));
        expect(pigeonMesh(pose, true).vertexCount / 3).toBeGreaterThan(500);
        expect(pigeonMesh(pose, false).vertexCount).toBeLessThan(pigeonMesh(pose, true).vertexCount);
      }
      expect(new Set(drawn.map(item => item.mesh)).size).toBeLessThanOrEqual(2);
    }
  });

  it("draw only the pigeons near a real eye, not every flock down the street to the horizon", () => {
    const eye = [0, 1, 0], yaw = [0, Math.PI / 2, Math.PI, -Math.PI / 2].find((y) => eyeCamera(eye, y, 0, 60, 1200, 750).front[0]! < -.9)!;
    const birds = birdTraffic(map, 10, eyeCamera(eye, yaw, 0.08, 60, 1200, 750, 4000), []);
    expect(birds.length).toBeGreaterThan(4);
    for (const bird of birds) expect(Math.hypot(bird.at[0]!, bird.at[2]!)).toBeLessThan(PIGEON_REACH + 5 * PER_METRE);
  });
});
