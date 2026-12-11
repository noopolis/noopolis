import { describe, expect, it } from "vitest";
import { gulls, nearestWalker, PER_METRE, pigeons, type Flock, type Gulls } from "./city-birds.ts";
import { WALK_Y } from "./city-map-levels.ts";

const flock: Flock = { x: 10, z: 20, birds: 9, seed: 4242 };
const circle: Gulls = { x: 0, z: 0, radius: 20 * PER_METRE, height: 15 * PER_METRE, seed: 77 };

describe("city birds", () => {
  it("are the same birds at the same moment", () => {
    expect(pigeons(flock, 123.4, [])).toEqual(pigeons(flock, 123.4, []));
    expect(gulls(circle, 55, WALK_Y)).toEqual(gulls(circle, 55, WALK_Y));
  });

  it("peck and stroll on the ground, never far from their flock, with nobody near", () => {
    const poses = new Set<string>();
    for (let s = 0; s < 120; s += .5) for (const bird of pigeons(flock, s, [])) {
      poses.add(bird.pose);
      expect(bird.at[1]).toBe(WALK_Y);
      expect(Math.hypot(bird.at[0]! - flock.x, bird.at[2]! - flock.z)).toBeLessThan(5 * PER_METRE);
    }
    expect([...poses].sort()).toEqual(["peck", "stand"]);
  });

  it("move a short way between moments, so they walk rather than jump", () => {
    for (let s = 0; s < 60; s += .1) {
      const now = pigeons(flock, s, []), next = pigeons(flock, s + .1, []);
      now.forEach((bird, i) => {
        const moved = Math.hypot(next[i]!.at[0]! - bird.at[0]!, next[i]!.at[2]! - bird.at[2]!);
        // A stroll is 0.35 m/s, and a new heading starts a fresh stroll from where the last one ended at most 1.2 m back.
        expect(moved / PER_METRE).toBeLessThan(1.6);
      });
    }
  });

  it("walk off from someone passing, and fly up from someone walking right through them", () => {
    const off = 4 * PER_METRE;
    const shy = pigeons(flock, 30, [{ at: [flock.x + off, WALK_Y, flock.z] }]);
    const calm = pigeons(flock, 30, []);
    const nearer = (birds: typeof calm): number => Math.min(...birds.map((b) => Math.hypot(b.at[0]! - flock.x - off, b.at[2]! - flock.z)));
    expect(nearer(shy)).toBeGreaterThan(nearer(calm));
    const scattered = pigeons(flock, 30, [{ at: [flock.x, WALK_Y, flock.z] }]);
    expect(scattered.some((b) => b.at[1]! > WALK_Y + PER_METRE && (b.pose === "up" || b.pose === "down"))).toBe(true);
    for (const bird of scattered) expect(Math.hypot(bird.at[0]! - flock.x, bird.at[2]! - flock.z)).toBeGreaterThan(.5 * PER_METRE);
  });

  it("ignore walkers too far off to bother them", () => {
    expect(nearestWalker([{ at: [100, 0, 100] }], 0, 0, 5)).toBeUndefined();
    expect(pigeons(flock, 30, [{ at: [flock.x + 40, WALK_Y, flock.z] }])).toEqual(pigeons(flock, 30, []));
  });

  it("circle over the water at a gull's height and speed, gliding and beating their wings", () => {
    const poses = new Set<string>();
    for (let s = 0; s < 60; s += .25) {
      const [now] = gulls(circle, s), [next] = gulls(circle, s + .25);
      poses.add(now!.pose);
      const fromCentre = Math.hypot(now!.at[0]!, now!.at[2]!) / PER_METRE, up = (now!.at[1]! - WALK_Y) / PER_METRE;
      expect(fromCentre).toBeGreaterThan(13.9);
      expect(fromCentre).toBeLessThan(20.1);
      expect(up).toBeGreaterThan(13);
      expect(up).toBeLessThan(17);
      const speed = Math.hypot(next!.at[0]! - now!.at[0]!, next!.at[2]! - now!.at[2]!) / .25 / PER_METRE;
      expect(speed).toBeGreaterThan(6);
      expect(speed).toBeLessThan(11);
    }
    expect([...poses].sort()).toEqual(["flap", "glide"]);
  });
});
