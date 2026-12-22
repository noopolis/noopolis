import { describe, expect, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { hauptbahnhofCrowdPoses } from "./berlin-hbf-crowd.ts";

describe("hauptbahnhofCrowdPoses", () => {
  it("populates 40+ hall commuters above ground and 15+ on the lower Tiefbahnhof platform", () => {
    const berlin = cityMap("berlin");
    const hall = hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1);
    const tief = hauptbahnhofCrowdPoses("berlin", berlin, "hauptbahnhof", 0, 120, 5, 1);
    expect(hall.length).toBeGreaterThanOrEqual(40);
    expect(tief.length).toBeGreaterThanOrEqual(15);
    expect(hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1)).toEqual(hall);
    expect(hauptbahnhofCrowdPoses("amsterdam", berlin, null, null, 120, 5, 1)).toEqual([]);
  });
});
