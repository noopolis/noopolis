import { describe, expect, it } from "vitest";
import { personOf } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { hauptbahnhofCrowdPoses } from "./berlin-hbf-crowd.ts";

describe("hauptbahnhofCrowdPoses", () => {
  it("stays empty in Default and Pixel looks and populates muted winter commuters in Detailed look", () => {
    const berlin = cityMap("berlin");
    expect(hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1, "current")).toEqual([]);
    expect(hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1, "pixel")).toEqual([]);

    const hall = hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1, "detailed");
    const tief = hauptbahnhofCrowdPoses("berlin", berlin, "hauptbahnhof", 0, 120, 5, 1, "detailed");
    expect(hall.length).toBeGreaterThanOrEqual(40);
    expect(tief.length).toBeGreaterThanOrEqual(15);
    expect(hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1, "detailed")).toEqual(hall);
    expect(hauptbahnhofCrowdPoses("amsterdam", berlin, null, null, 120, 5, 1, "detailed")).toEqual([]);
    for (const pose of [...hall, ...tief]) {
      const coat = personOf(pose.id, false).palette[3] ?? 0;
      const r = (coat >> 16) & 255, g = (coat >> 8) & 255, b = coat & 255;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      expect(luma).toBeLessThan(155);
      expect(sat).toBeLessThan(100);
    }
  });

  it("lights people by the hall lamps indoors and by the sky on the plaza", () => {
    const berlin = cityMap("berlin");
    const hall = hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1, "detailed");
    const tief = hauptbahnhofCrowdPoses("berlin", berlin, "hauptbahnhof", 0, 120, 5, 1, "detailed");
    expect(tief.every((pose) => pose.windowLit)).toBe(true);
    const lit = hall.filter((pose) => pose.windowLit).length;
    expect(lit).toBeGreaterThan(40);
    expect(hall.length - lit).toBeGreaterThanOrEqual(8);
  });
});
