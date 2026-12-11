import { describe, expect, it } from "vitest";
import { eyeCamera } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { PER_METRE } from "../layout/city-birds.ts";
import { birdTraffic, PIGEON_REACH } from "./street-birds.ts";

// Two squares straight ahead of the eye (a camera faces away from its front), one 15 m off and one 400 m down the street.
const square = (x: number): unknown => ({ kind: "square", rings: [], box: [x - 20 * PER_METRE, x + 20 * PER_METRE, -20 * PER_METRE, 20 * PER_METRE] });
const map = { hasTerrain: false, ways: [], stops: [], canals: [], cover: [square(15 * PER_METRE), square(400 * PER_METRE)] } as unknown as CityMap;

describe("street birds", () => {
  it("draw only the pigeons near a real eye, not every flock down the street to the horizon", () => {
    const eye = [0, 1, 0], yaw = [0, Math.PI / 2, Math.PI, -Math.PI / 2].find((y) => eyeCamera(eye, y, 0, 60, 1200, 750).front[0]! < -.9)!;
    const birds = birdTraffic(map, 10, eyeCamera(eye, yaw, 0.08, 60, 1200, 750, 4000), []);
    expect(birds.length).toBeGreaterThan(4);
    for (const bird of birds) expect(Math.hypot(bird.at[0]!, bird.at[2]!)).toBeLessThan(PIGEON_REACH + 5 * PER_METRE);
  });
});
