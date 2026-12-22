import { describe, expect, it } from "vitest";
import { personOf } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { hauptbahnhofCrowdPoses } from "./berlin-hbf-crowd.ts";

describe("hauptbahnhofCrowdPoses", () => {
  it("populates 40+ hall commuters above ground and 15+ on the lower Tiefbahnhof platform in dark/muted winter clothes", () => {
    const berlin = cityMap("berlin");
    const hall = hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1);
    const tief = hauptbahnhofCrowdPoses("berlin", berlin, "hauptbahnhof", 0, 120, 5, 1);
    expect(hall.length).toBeGreaterThanOrEqual(40);
    expect(tief.length).toBeGreaterThanOrEqual(15);
    expect(hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1)).toEqual(hall);
    expect(hauptbahnhofCrowdPoses("amsterdam", berlin, null, null, 120, 5, 1)).toEqual([]);
    for (const pose of [...hall, ...tief]) {
      const coat = personOf(pose.id, false).palette[3] ?? 0;
      const r = (coat >> 16) & 255, g = (coat >> 8) & 255, b = coat & 255;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      expect(luma).toBeLessThan(155);
      expect(sat).toBeLessThan(100);
    }
  });
});
