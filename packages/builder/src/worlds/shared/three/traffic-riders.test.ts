import { expect, it, vi } from "vitest";
import { finishSteps, type LiveLooks } from "../../core/index.ts";
import { trafficInstanceSteps, trafficInstances, type TrafficPose } from "./traffic-models.ts";

it("yields while building cold passengers and keeps every seat and ride in order", () => {
  const bus: TrafficPose = { id: "bus", rideId: "line", mode: "bus", at: [3, 0, 7], passengers: ["A", "B", "C", "D"] };
  const poses: TrafficPose[] = [bus, { ...bus, id: "duplicate" }, { id: "car", mode: "drive", at: [5, 0, 1], driver: "E" }];
  const looks: LiveLooks = () => "person";
  let now = 0;
  const time = vi.spyOn(performance, "now").mockImplementation(() => ++now);
  try {
    const work = trafficInstanceSteps(1, poses, "modern", {}, undefined, looks);
    expect(work.next().done).toBe(false);
    const drawn = finishSteps(work), full = trafficInstances(poses, "modern", {}, undefined, looks);
    expect(drawn.map(item => item.riders?.map(rider => rider.id))).toEqual([["A", "B", "C", "D"], ["E"]]);
    for (const [i, item] of drawn.entries()) {
      expect(item.mesh).toBe(full[i]!.mesh);
      for (const [j, rider] of item.riders!.entries()) {
        const expected = full[i]!.riders![j]!;
        expect(rider.at).toEqual(expected.at);
        expect(rider.scale).toBe(expected.scale);
        expect(rider.fallbackMesh).toBe(expected.fallbackMesh);
      }
    }
  } finally { time.mockRestore(); }
});
