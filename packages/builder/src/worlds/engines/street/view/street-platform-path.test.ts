import { expect, it } from "vitest";
import { platformRidePose, timeRide, type PlatformRide } from "./street-platform-path.ts";

for (const sign of [-1, 1]) for (const boarding of [true, false]) {
  it(`finishes the stride facing the seat and keeps seat dimensions through the ${boarding ? "sit" : "rise"} on side ${sign}`, () => {
    const ride: PlatformRide = { id: "rider", door: { origin: [0, 0, 0], heading: 0, unit: 1, along: 6, sign, wall: 1.5, floor: 1,
      platform: .768, edge: 1.5, depth: 6 }, along: 7.225, cross: -1.069 * sign, level: 1.46, facing: 0, boarding, start: 0, lane: 1.85, approach: 1.4, pace: 1.45 };
    const { end } = timeRide(ride);
    const pose = (t: number) => platformRidePose(ride, boarding ? end - t : t, 1);
    let lo = 0, hi = 2;
    for (let i = 0; i < 32; i++) {
      const middle = (lo + hi) / 2;
      if (pose(middle)?.sit) lo = middle;
      else hi = middle;
    }
    const stand = pose(hi + .00001)!, bend = pose(lo - .00001)!;
    expect(Math.hypot(Number(stand.step), Number(stand.passing))).toBeLessThan(.001);
    expect(Math.cos(stand.heading! - ride.facing)).toBeCloseTo(1, 6);
    expect(bend.sit!.stand[0]).toBeCloseTo(stand.at![0]!, 4);
    expect(bend.sit!.stand[2]).toBeCloseTo(stand.at![2]!, 4);
    expect(bend.rest).toMatchObject({ kind: "transit", front: .21, back: .15, armrest: -sign });
    expect(hi).toBeGreaterThan(1);
    expect(bend["surface"]).toBe("carriage");
    expect(stand["surface"]).toBe("carriage");
    expect(pose(.01)?.["surface"]).toBe("carriage");
    expect(pose(end - .01)?.["surface"]).toBeUndefined();
  });
}
