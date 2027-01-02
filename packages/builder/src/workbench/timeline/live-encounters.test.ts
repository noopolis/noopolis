import { describe, expect, it } from "vitest";
import { livePassingEncounters } from "./live-encounters.ts";

describe("live 3D passing encounters", () => {
  it("detects neighbors crossing paths on shared stairs and ignores agents separated by floor height", () => {
    const sameBlock = (a?: string, b?: string) => Boolean(a?.startsWith("home-") && b?.startsWith("home-"));
    const near = livePassingEncounters([
      { id: "lucia", from: "home-vega", to: "dia-market", progress: 0.12, at: [10, 3.2, 5, 0] },
      { id: "rosa", from: "home-rosa", to: "dia-market", progress: 0.14, at: [11.5, 3.8, 5.4, 0] },
      { id: "tomas", from: "home-ines-tomas", to: "dia-market", progress: 0.14, at: [10.2, 9.5, 5.1, 0] },
    ], new Set(), sameBlock);
    expect(near.get("lucia")).toEqual([{ id: "rosa", where: "stairs", relation: "ahead", distanceM: 1.7 }]);
    expect(near.get("rosa")).toEqual([{ id: "lucia", where: "stairs", relation: "behind", distanceM: 1.7 }]);
    expect(near.get("tomas")).toBeUndefined();
  });
});
