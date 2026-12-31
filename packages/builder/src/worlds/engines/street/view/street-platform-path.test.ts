import { expect, it } from "vitest";
import { platformRidePose, rideBox, riderOnFoot, timeRide, type PlatformRide } from "./street-platform-path.ts";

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

it("tells where a rider stands without building the body, on the stairs, in the queue and in the carriage", () => {
  for (const boarding of [true, false]) {
    const ride: PlatformRide = { id: "rider", door: { origin: [3, 1, -2], heading: .7, unit: .4, along: 6, sign: 1, wall: 1.5, floor: 1,
      platform: .768, edge: 1.5, depth: 6 }, along: 7.225, cross: -1.069, level: 1.46, facing: 0, boarding, start: 2, lane: 1.85, approach: 1.4, pace: 1.45, secondsScale: 1.3 };
    const { end } = timeRide(ride), [west, east, low, high, north, south] = rideBox(ride);
    let onFoot = 0;
    for (const access of [undefined, { points: [[0, 0, 0], [1, .5, 0], [2, .5, 3]] as [number, number, number][], length: 4.1, speed: .6, start: boarding ? -3 : 6 }]) {
      ride.access = access;
      for (let clock = -4; clock < end + 8; clock += .07) {
        const pose = platformRidePose(ride, clock, 1), at = riderOnFoot(ride, clock);
        expect(at).toEqual(pose?.posture === "seated" ? undefined : pose?.at);
        if (!at || access) continue;
        onFoot++;
        expect(at[0] >= west && at[0] <= east && at[1] >= low && at[1] <= high && at[2] >= north && at[2] <= south).toBe(true);
      }
    }
    expect(onFoot).toBeGreaterThan(40);
  }
});
