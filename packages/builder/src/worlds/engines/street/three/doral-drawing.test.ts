import { expect, test } from "vitest";
import { loadDoralScene } from "../../../shared/three/index.ts";
import { doralParts } from "./doral-drawing.ts";

const view = {
  w: 960, h: 600, scale: 1, ox: 0, oy: 0,
  right: [1, 0, 0] as const, down: [0, 1, 0] as const, front: [0, 0, 1] as const,
  perspective: { eye: [-156.6333, 1, 102.0583] as const, focal: 500, near: .05, far: 80 },
};

test("the three visitors stand on the carpet outside the chamber and clear of the aisle", async () => {
  const [{ foyerSpot, hallSpot }, parts] = await Promise.all([loadDoralScene(), doralParts()]);
  const foyer = { ...view, perspective: { ...view.perspective, eye: [-156.6333, 1, 96.292] as const } };
  const centre = foyerSpot(foyer)!;
  expect(hallSpot(foyer)).toBeUndefined();
  expect(foyerSpot(view)).toBeUndefined();
  const guests = parts.hall(foyer)!.figures;
  expect(guests).toHaveLength(3);
  for (const guest of guests) {
    expect(guest.act).toBe("stand");
    expect(guest.formal).toBeTruthy();
    expect(Math.abs(guest.x - centre[0]) / guest.unit).toBeGreaterThan(1.5);
    expect((guest.z - centre[2]) / guest.unit).toBeLessThan(-8);
  }
});
