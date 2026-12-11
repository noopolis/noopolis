import { describe, expect, it } from "vitest";
import { bodyTilt, crankAngle, cycleLean, packRig, RigKind, wheelAngle } from "./vehicle-rig.ts";

const motion = { travel: 0, speed: 8, sprung: 0, turnRate: 0, braking: false, signal: 0 };

describe("vehicle rig", () => {
  it("marks a rig above every body's idle signal, as the shader tests", () => {
    for (const kind of Object.values(RigKind)) expect(packRig([0, 0, kind, 0, 0]).deformation[2]).toBeGreaterThan(3.5);
    expect(packRig([.01, .02, RigKind.wheel, 1.2, .3])).toEqual({ deformation: [.01, .02, 5], gait: [1.2, .3] });
  });

  it("dives the nose under braking, squats pulling away and stays within a few degrees", () => {
    expect(bodyTilt({ ...motion, sprung: -3 })[0]).toBeLessThan(-.015);
    expect(bodyTilt({ ...motion, sprung: 2 })[0]).toBeGreaterThan(.01);
    expect(Math.abs(bodyTilt({ ...motion, sprung: -40 })[0])).toBeLessThanOrEqual(.05);
    // Rolls out of a right turn.
    expect(bodyTilt({ ...motion, turnRate: .3 })[1]).toBeLessThan(0);
  });

  it("leans a cyclist into a bend by the balancing angle", () => {
    expect(cycleLean({ speed: 5, turnRate: .4 }, 0)).toBeCloseTo(Math.atan(5 * .4 / 9.81), 6);
    expect(cycleLean({ speed: 5, turnRate: -.4 }, 0)).toBeLessThan(0);
  });

  it("pedals a town bike at a real cadence", () => {
    // Turns per minute at 15 to 20 km/h.
    for (const kmh of [15, 20]) {
      const metresPerMinute = kmh * 1000 / 60, perTurn = 2 * Math.PI / (crankAngle(1) - crankAngle(0));
      expect(metresPerMinute / perTurn).toBeGreaterThan(50);
      expect(metresPerMinute / perTurn).toBeLessThan(80);
    }
  });

  it("turns a wheel one revolution per circumference rolled", () => {
    expect(wheelAngle(Math.PI * .4 * .25, .2)).toBeCloseTo(Math.PI / 2, 9);
  });
});
