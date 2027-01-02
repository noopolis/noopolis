import { describe, expect, it } from "vitest";
import { encodeYards, type RawYardInput } from "./city-map-yards.ts";
import { joinOpeningDetails, splitOpeningDetails } from "./city-opening-details.ts";

describe("opening city detail", () => {
  it("rejoins every original record in survey order after out-of-order replies", () => {
    const roofs = {
      attribution: "roof survey", buildings: [0, 3, 5],
      data: [0, 1, 1, 0, 1, 0, 0, 0, 1, 1, 0, 2, 0, 0, 0, 1, 1, 0, 3, 0, 0],
    };
    const yards = encodeYards({
      attribution: "yard survey",
      patches: [0, 4, 8].map((x, i) => ({ surface: "lawn", color: i, angleDeg: 0, role: 0,
        rings: [[[x, 0], [x + 1, 0], [x, 1]]] })),
      dividers: [4, 0].map((x) => ({ kind: "brick-wall", heightDm: 20, color: 2, points: [[x, 0], [x, 2]] })),
      sheds: [8, 4].map((x) => ({ heightDm: 25, roof: "flat", roofColor: 1, wallColor: 2, ring: [[x, 0], [x + 1, 1], [x, 1]] })),
      trees: [{ at: [3, 0], kind: "maple", heightM: 8, widthTenths: 2 }, { at: [0, -3], kind: "birch", heightM: 10, widthTenths: 6 }],
      shrubs: [{ at: [5, 0], radiusDm: 10, heightDm: 20, evergreen: true, color: 12 }],
      props: [{ at: [0, 1], kind: "table", yawDeg: 30 }],
    } satisfies RawYardInput);
    const part = (x: number) => x < 3 ? "opening" : x < 7 ? "right" : "outer";
    const split = splitOpeningDetails(roofs, yards, part, (_, points) => part(points[0]![0]));
    const opening = split.get("opening")!, right = split.get("right")!, outer = split.get("outer")!;
    expect(opening.roofs.buildings).toEqual([0]);
    expect(right.roofs.buildings).toEqual([3]);
    expect(outer.roofs.buildings).toEqual([8]);
    expect(opening.yards.patches.surface).toHaveLength(1);
    expect(opening.yards.dividers.kind).toHaveLength(1);
    expect(joinOpeningDetails(opening, [outer, right])).toEqual({ roofs, yards });
  });
});
