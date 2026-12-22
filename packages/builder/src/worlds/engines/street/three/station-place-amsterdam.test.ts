import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { RAILWAY_PLATFORM_Y } from "../layout/city-map-levels.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import {
  amsterdamCentraalArchHeightM, amsterdamCentraalFrameForTest,
  drawAmsterdamCentraalPlatform, insideAmsterdamCentraalHall, isAmsterdamCentraalPlatform,
} from "./station-place-amsterdam.ts";
import { stationPlaceGlbDraws } from "./station-place-glb.ts";
import { stationPlaceCrowdPoses } from "../view/station-place-crowd.ts";
import { mergeStationPlatformWalkers } from "../view/street-platform-waiters.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";

describe("Amsterdam Centraal station architecture", () => {
  it("loads zero GLBs in Default and Pixel looks and activates Cycles Noordkap hall only in Detailed look", () => {
    const map = cityMap("amsterdam");
    const frame = amsterdamCentraalFrameForTest(map);
    assert.ok(frame, "Amsterdam map must resolve Noordkap hall frame");

    for (const nonDetailed of ["current", "pixel"] as const) {
      pinLook(nonDetailed);
      assert.equal(stationPlaceGlbDraws(map, { center: [frame.cx, frame.platY, frame.cz], w: 1280 }).length, 0, `${nonDetailed} look must load 0 station GLBs`);
      assert.equal(insideAmsterdamCentraalHall(map, frame.cx, frame.cz), false);
      assert.equal(stationPlaceCrowdPoses("amsterdam", map, 10, 5, 1).length, 0);
    }

    pinLook("detailed");
    try {
      const shedPlats = map.cover.filter((c) => isAmsterdamCentraalPlatform(map, c));
      assert.ok(shedPlats.length >= 6, `expected >= 6 Centraal shed platforms, got ${shedPlats.length}`);
      assert.equal(insideAmsterdamCentraalHall(map, frame.cx, frame.cz), true);
      const archH = amsterdamCentraalArchHeightM(map, frame.cx, frame.cz);
      assert.ok(archH !== undefined && archH >= 15.0 && archH <= 17.0, `expected ~16.4 m Noordkap crown, got ${archH}`);

      const nearDraws = stationPlaceGlbDraws(map, { center: [frame.cx, frame.platY, frame.cz], w: 1280 });
      assert.equal(nearDraws.length, 1);
      assert.equal(nearDraws[0]!.id, "amsterdam-centraal-near");
      assert.equal(existsSync(new URL("../../../shared/three/landmarks/amsterdam-centraal-near.glb", import.meta.url)), true);
      assert.equal(stationPlaceGlbDraws(map, { center: [0, 0, 0], w: 1280 }).length, 0);

      const crowd = stationPlaceCrowdPoses("amsterdam", map, 10, 5, 1);
      assert.ok(crowd.length >= 8, `expected >= 8 Amsterdam Centraal commuters, got ${crowd.length}`);
      for (let i = 0; i < crowd.length; i++) {
        const a = crowd[i]!, ax = a.at?.[0] ?? 0, az = a.at?.[2] ?? 0;
        const tM = ((ax - frame.cx) * frame.vx + (az - frame.cz) * frame.vz) * CITY_UNIT;
        assert.ok(tM <= -1.2 && tM >= -12.0, `commuter ${a.id} at t=${tM.toFixed(2)}m must stay on left platform clear of track edge`);
        for (let j = i + 1; j < crowd.length; j++) {
          const b = crowd[j]!, bx = b.at?.[0] ?? 0, bz = b.at?.[2] ?? 0;
          const dM = Math.hypot(ax - bx, az - bz) * CITY_UNIT;
          assert.ok(dM >= 0.85, `commuters ${a.id} and ${b.id} overlap (${dM.toFixed(2)}m)`);
        }
      }

      const hoardingWalker = {
        id: "stray-hoarding", mode: "walk" as const, surface: "platform" as const,
        at: [frame.cx + frame.vx * (8.45 / CITY_UNIT), frame.platY, frame.cz + frame.vz * (8.45 / CITY_UNIT)] as [number, number, number],
        heading: 0, scale: 1, moving: false, stride: 0, stage: "waiting" as const, activity: "checking",
      };
      const merged = mergeStationPlatformWalkers("amsterdam", map, undefined, undefined, [], [hoardingWalker], 10, 5, 1);
      assert.equal(merged.some((w) => w.id === "stray-hoarding"), false, "stray walker inside hoarding must be filtered out");

      const sink = new BackdropSink();
      drawAmsterdamCentraalPlatform(sink, map, shedPlats[0]!, RAILWAY_PLATFORM_Y);
      assert.ok(sink.floats > 0);
    } finally {
      pinLook(null);
    }
  });
});
