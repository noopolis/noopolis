import { describe, expect, it } from "vitest";
import { ROBOT_SEATED_FEET, robotSitting } from "./robot-sit.ts";

// A chair tucked under a desk to its +z, with the robot coming from its -x side, as in a converted office.
const seat: [number, number, number] = [0, -.01, -.52], stand: [number, number, number] = [-.33, .14, -.47], heading = Math.PI / 2;
const at = (settled: number, facing = 0) => robotSitting({ settled, stand, facing }, seat, heading, 1);
const feet = (u: number): [number, number] => {
  const { at: [x, , z], heading: h, bend } = at(u);
  return [x + Math.cos(h) * ROBOT_SEATED_FEET * bend, z + Math.sin(h) * ROBOT_SEATED_FEET * bend];
};

describe("robotSitting", () => {
  it("starts standing where the walk ended and ends seated as before", () => {
    expect(at(0)).toEqual({ at: stand, heading: 0, bend: 0 });
    const end = at(1);
    end.at.forEach((v, i) => expect(v).toBeCloseTo(seat[i]!, 9));
    expect(end.heading).toBeCloseTo(heading, 9);
    expect(end.bend).toBe(1);
  });

  it("keeps its feet where they stand while its legs bend", () => {
    const [x, z] = feet(.3);
    for (let u = .3; u <= .6; u += .01) {
      const [fx, fz] = feet(u);
      expect(Math.hypot(fx - x, fz - z)).toBeLessThan(1e-9);
    }
  });

  it("never stands over the seat: its hips pass its edge only with its legs mostly bent", () => {
    for (let u = 0; u <= 1; u += .005) {
      const { at: [x, , z], bend } = at(u);
      if (Math.hypot(x - seat[0], z - seat[2]) < .2) expect(bend).toBeGreaterThan(.5);
    }
  });

  it("moves and turns a little each frame at 60 fps and lands on one pose however it got there", () => {
    const frames = Math.round(1.8 * 60);
    let moved = 0, turned = 0;
    for (let i = 1; i <= frames; i++) {
      const a = at((i - 1) / frames), b = at(i / frames);
      moved = Math.max(moved, Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1], b.at[2] - a.at[2]));
      turned = Math.max(turned, Math.abs(Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading))));
    }
    expect(moved).toBeLessThan(.02);
    expect(turned * 180 / Math.PI).toBeLessThan(10);
    expect(at(.5)).toEqual((at(.9), at(.5)));
  });
});
