import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { findHauptbahnhof, hauptbahnhofFrame, hauptbahnhofInTrackDeck } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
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

describe("Berlin Hauptbahnhof authored GLB selection and track deck", () => {
  it("loads only near Berlin Hauptbahnhof, picks phone tier on narrow viewports, and toggles cutaway groups", () => {
    const nearCam = mockCamera(hbf.centre[0], 5, hbf.centre[1] + 20, 1280);
    const phoneCam = mockCamera(hbf.centre[0], 5, hbf.centre[1] + 20, 390);
    const farCam = mockCamera(hbf.centre[0] + 400, 20, hbf.centre[1], 1280);

    const near = berlinHbfGlbDraws(map, nearCam, null, null, "high");
    assert.equal(near.length, 1);
    assert.equal(near[0]!.id, "berlin-hbf-near");
    assert.deepEqual(near[0]!.hideGroups, ["Hbf_Tiefbahnhof"]);

    const phone = berlinHbfGlbDraws(map, phoneCam, null, null, "high");
    assert.equal(phone[0]!.id, "berlin-hbf-phone");
    assert.equal(berlinHbfGlbDraws(map, nearCam, null, null, "low")[0]!.id, "berlin-hbf-phone");

    assert.deepEqual(berlinHbfGlbDraws(map, farCam, null, null, "high"), []);
    assert.deepEqual(berlinHbfGlbDraws(cityMap("amsterdam"), nearCam, null, null, "high"), []);

    const tief = berlinHbfGlbDraws(map, nearCam, "hauptbahnhof", 0, "high");
    assert.deepEqual(tief[0]!.hideGroups, ["Hbf_Exterior", "Hbf_UpperStadtbahn", "Hbf_MainHall"]);

    const hall = berlinHbfGlbDraws(map, nearCam, "hauptbahnhof", 1, "high");
    assert.deepEqual(hall[0]!.hideGroups, ["Hbf_UpperStadtbahn", "Hbf_Tiefbahnhof"]);
  });

  it("covers all six elevated tracks in hauptbahnhofInTrackDeck so brick viaducts never bleed inside", () => {
    const frame = hauptbahnhofFrame(hbf);
    for (const tM of [-39.3, -21.1, -17.5, 1.4, 4.7, 25.0]) {
      const [wx, wz] = frame.toWorld(0, tM / 2.4);
      assert.equal(hauptbahnhofInTrackDeck(map, wx, wz, hbf), true, "covers elevated track at t=" + tM + "m");
    }
  });
});
