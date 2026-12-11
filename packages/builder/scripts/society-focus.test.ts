import { describe, expect, it } from "vitest";
import { placeSetup } from "@noopolis/model";
import { nowDoing, placeScene } from "./society-focus.ts";
import type { WorldPlace } from "./society-world.ts";

const places = [{ id: "home", name: "Brass flat", kind: "home" as const }, { id: "desk", name: "Editors' desk", kind: "work" as const }, { id: "org", name: "Clank & Slop", kind: "work" as const }];
const day = [{ at: 505, to: "desk" }, { at: 568, to: "org/common" }, { at: 598, to: "desk" }, { at: 1100, to: "home" }];

describe("what a person is busy with", () => {
  it("names where the day has them now and where it takes them next", () => {
    expect(nowDoing({ day }, { minute: 571, places })).toBe("Your schedule has you at Clank & Slop common room since 09:28. Next on your schedule, at 09:58: Editors' desk.");
    expect(nowDoing({ day }, { minute: 480, places })).toBe("Your planned day has not started yet. Next on your schedule, at 08:25: Editors' desk.");
    expect(nowDoing({ day }, { minute: 1200, places })).toBe("Your schedule has you at Brass flat since 18:20.");
    expect(nowDoing({ day }, { minute: 600, places }), "a stop hours away is not named").toBe("Your schedule has you at Editors' desk since 09:58.");
    expect(nowDoing({}, { minute: 600, places })).toBe("");
  });

  it("reads the place's rules, the signs in sight and what its things offer", () => {
    const setup = placeSetup([
      { bundle: "room-with-rules", params: { rules: "Every key claim links to a source.", signs: ["Board wall: pitches 12:00."], spots: ["counter"] } },
      { bundle: "counter-service", params: { staff: ["max"], menu: [{ item: "espresso", price: 3, use: "drink" }] } },
    ], { members: ["max"], packages: [] });
    const place: WorldPlace = { id: "cafe", name: "Café", kind: "shop", setup, label: "café" };
    const scene = placeScene(place, { outside: false });
    expect(scene).toContain("House rules: Every key claim links to a source.");
    expect(scene).toContain("You can see: Board wall: pitches 12:00.");
    expect(scene).toMatch(/Here: .*espresso/);
    expect(placeScene(place, { outside: true })).not.toContain("Board wall");
    expect(placeScene(undefined, {})).toBe("");
  });
});
