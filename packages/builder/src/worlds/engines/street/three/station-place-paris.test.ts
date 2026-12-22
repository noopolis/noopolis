import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import {
  drawParisBirHakeimStation, isParisBirHakeimPlatform, isParisBirHakeimViaductBlocker, parisBirHakeimFrameForTest,
} from "./station-place-paris.ts";
import { stationPlaceGlbDraws } from "./station-place-glb.ts";
import { stationPlaceCrowdPoses } from "../view/station-place-crowd.ts";

describe("Paris Bir-Hakeim station architecture", () => {
  it("loads zero GLBs in Default and Pixel looks and activates Cycles hall only in Detailed look", () => {
    const map = cityMap("paris");
    const frame = parisBirHakeimFrameForTest(map);
    assert.ok(frame, "Paris map must resolve Bir-Hakeim station frame");
    assert.equal(frame.covers.length, 2, "Bir-Hakeim must match both mapped elevated side platforms");
    assert.ok(frame.halfLenM >= 35 && frame.halfLenM <= 42, `expected ~40 m half-length, got ${frame.halfLenM.toFixed(1)}`);
    assert.ok(frame.outerHalfM >= 7.5 && frame.outerHalfM <= 9.0, `expected ~8.2 m outer half-span, got ${frame.outerHalfM.toFixed(1)}`);

    // Default ("current") and Pixel looks must load zero GLB bytes and leave platform/crowd unchanged.
    for (const nonDetailed of ["current", "pixel"] as const) {
      pinLook(nonDetailed);
      assert.equal(stationPlaceGlbDraws(map, { center: [frame.cx, frame.platY, frame.cz], w: 1280 }).length, 0, `${nonDetailed} look must load 0 station GLBs`);
      assert.equal(isParisBirHakeimPlatform(map, frame.covers[0]!), false);
      assert.equal(stationPlaceCrowdPoses("paris", map, 10, 5, 1).length, 0);
    }

    pinLook("detailed");
    try {
      for (const c of frame.covers) assert.equal(isParisBirHakeimPlatform(map, c), true);

      const blockers = map.buildings.filter((b) => isParisBirHakeimViaductBlocker(map, b));
      assert.ok(blockers.length >= 2, `expected >= 2 far-end viaduct blockers cleared, got ${blockers.length}`);

      const sink = new BackdropSink();
      drawParisBirHakeimStation(sink, map, frame.covers[0]!);
      assert.equal(sink.floats / 6, 6);
      const sink2 = new BackdropSink();
      drawParisBirHakeimStation(sink2, map, frame.covers[1]!);
      assert.equal(sink2.floats, 0);

      const nearDraws = stationPlaceGlbDraws(map, { center: [frame.cx, frame.platY, frame.cz], w: 1280 });
      assert.equal(nearDraws.length, 1);
      assert.equal(nearDraws[0]!.id, "paris-bir-hakeim-near");
      assert.equal(existsSync(new URL("../../../shared/three/landmarks/paris-bir-hakeim-near.glb", import.meta.url)), true);
      assert.equal(stationPlaceGlbDraws(map, { center: [frame.cx + 500, frame.platY, frame.cz + 500], w: 1280 }).length, 0);

      const crowd = stationPlaceCrowdPoses("paris", map, 10, 5, 1);
      assert.ok(crowd.length >= 10, `expected >= 10 Bir-Hakeim commuters, got ${crowd.length}`);
      for (let i = 0; i < crowd.length; i++) {
        const ax = crowd[i]!.at?.[0] ?? 0, az = crowd[i]!.at?.[2] ?? 0;
        for (let j = i + 1; j < crowd.length; j++) {
          const dM = Math.hypot(ax - (crowd[j]!.at?.[0] ?? 0), az - (crowd[j]!.at?.[2] ?? 0)) * 2.4;
          assert.ok(dM >= 0.85, `Paris commuters ${crowd[i]!.id} and ${crowd[j]!.id} overlap (${dM.toFixed(2)}m)`);
        }
      }
      for (const other of ["berlin", "florence", "rome", "tokyo", "new-york", "buenos-aires-almagro"] as const) {
        assert.equal(stationPlaceGlbDraws(cityMap(other), { center: [0, 0, 0], w: 1280 }).length, 0, `${other} must load zero station GLBs`);
      }
    } finally {
      pinLook(null);
    }
  });
});
