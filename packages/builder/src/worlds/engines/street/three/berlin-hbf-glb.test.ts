import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { findHauptbahnhof } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { berlinHbfGlbDraws } from "./berlin-hbf-glb.ts";

const map = cityMap("berlin");
const hbf = findHauptbahnhof(map)!;

function mockCamera(x: number, y: number, z: number, w = 1280): Pick<SceneCamera, "center" | "w" | "perspective"> {
  return {
    center: [x, y, z],
    w,
    perspective: { eye: [x, y, z], focal: 600, near: 0.1, far: 400 },
  };
}

describe("Berlin Hauptbahnhof authored GLB selection", () => {
  it("loads only in Detailed look near Berlin Hauptbahnhof, picks phone tier on narrow viewports, and toggles cutaway groups", () => {
    const nearCam = mockCamera(hbf.centre[0], 5, hbf.centre[1] + 20, 1280);
    const phoneCam = mockCamera(hbf.centre[0], 5, hbf.centre[1] + 20, 390);
    const farCam = mockCamera(hbf.centre[0] + 400, 20, hbf.centre[1], 1280);

    // Default ("current") and Pixel ("pixel") looks must never load the station GLB (0 bytes, 0 pixels).
    assert.deepEqual(berlinHbfGlbDraws(map, nearCam, null, null, "high", "current"), []);
    assert.deepEqual(berlinHbfGlbDraws(map, nearCam, null, null, "high", "pixel"), []);

    const near = berlinHbfGlbDraws(map, nearCam, null, null, "high", "detailed");
    assert.equal(near.length, 1);
    assert.equal(near[0]!.id, "berlin-hbf-near");
    assert.deepEqual(near[0]!.hideGroups, ["Hbf_Tiefbahnhof"]);

    const phone = berlinHbfGlbDraws(map, phoneCam, null, null, "high", "detailed");
    assert.equal(phone[0]!.id, "berlin-hbf-phone");
    assert.equal(berlinHbfGlbDraws(map, nearCam, null, null, "low", "detailed")[0]!.id, "berlin-hbf-phone");

    assert.deepEqual(berlinHbfGlbDraws(map, farCam, null, null, "high", "detailed"), []);
    assert.deepEqual(berlinHbfGlbDraws(cityMap("amsterdam"), nearCam, null, null, "high", "detailed"), []);

    const tief = berlinHbfGlbDraws(map, nearCam, "hauptbahnhof", 0, "high", "detailed");
    assert.deepEqual(tief[0]!.hideGroups, ["Hbf_Exterior", "Hbf_UpperStadtbahn", "Hbf_MainHall"]);

    const hall = berlinHbfGlbDraws(map, nearCam, "hauptbahnhof", 1, "high", "detailed");
    assert.deepEqual(hall[0]!.hideGroups, ["Hbf_UpperStadtbahn", "Hbf_Tiefbahnhof"]);
  });
});
