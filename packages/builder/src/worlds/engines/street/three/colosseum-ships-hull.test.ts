// The galley of the arena: every corner hangs on its bone, and hands and oars meet.
import { expect, it } from "vitest";
import { skinPoint } from "../../../shared/layout/index.ts";
import { HULL } from "../layout/colosseum-ships-plan.ts";
import { aboard, alongOar, galley, galleyPose, markedCorners } from "./colosseum-ships-hull.ts";

const oars = Array.from({ length: HULL.oars * 2 }, () => ({ ahead: .3, dip: .3 }));

it("has the size of the ship found at Pisa and a bone for every corner", () => {
  const mesh = galley(), xs = mesh.faces.flatMap(({ points }) => points.filter(([, y = 0]) => y < 1.2 && y > .4).map(([x = 0]) => x));
  expect(markedCorners()).toBe(mesh.vertexCount);
  expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(HULL.long - 1.2);
  expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(HULL.long + .4);
  expect(mesh.vertexCount / 3).toBeLessThan(2600);
});

it("turns an oar about its port, and the ship with all of it", () => {
  const level = galleyPose(0, 0, 0, oars, 0), listed = galleyPose(.3, .5, 0, oars, 0);
  // Oar 0 on the right as drawn: level, square to the ship.
  const drawn = alongOar(0, 1, { ahead: 0, dip: 0 }, 2), posed = skinPoint(drawn, 2 + HULL.oars, 0, level), want = alongOar(0, 1, oars[HULL.oars]!, 2);
  posed.forEach((n, i) => { expect(n).toBeCloseTo(want[i]!, 5); });
  skinPoint(drawn, 2 + HULL.oars, 0, listed).forEach((n, i) => { expect(n).toBeCloseTo(aboard(want, .3, .5)[i]!, 5); });
});
