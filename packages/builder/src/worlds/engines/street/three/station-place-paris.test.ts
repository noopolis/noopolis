import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import {
  drawParisBirHakeimStation, isParisBirHakeimPlatform, isParisBirHakeimViaductBlocker, parisBirHakeimFrameForTest,
} from "./station-place-paris.ts";
import { stationPlaceGlbDraws } from "./station-place-glb.ts";
import { stationPlaceCrowdPoses } from "../view/station-place-crowd.ts";

describe("Paris Bir-Hakeim station architecture", () => {
  it("resolves Bir-Hakeim frame, clears far viaduct blockers, activates Cycles-baked GLB and spawns commuters", () => {
    const map = cityMap("paris");
    const frame = parisBirHakeimFrameForTest(map);
    assert.ok(frame, "Paris map must resolve Bir-Hakeim station frame");
    assert.equal(frame.covers.length, 2, "Bir-Hakeim must match both mapped elevated side platforms");
    assert.ok(frame.halfLenM >= 35 && frame.halfLenM <= 42, `expected ~40 m half-length, got ${frame.halfLenM.toFixed(1)}`);
    assert.ok(frame.outerHalfM >= 7.5 && frame.outerHalfM <= 9.0, `expected ~8.2 m outer half-span, got ${frame.outerHalfM.toFixed(1)}`);

    for (const c of frame.covers) {
      assert.equal(isParisBirHakeimPlatform(map, c), true);
    }

    // Far-end viaduct blockers sitting directly on the Line 6 track past the yellow glass gable must be cleared.
    const blockers = map.buildings.filter((b) => isParisBirHakeimViaductBlocker(map, b));
    assert.ok(blockers.length >= 2, `expected >= 2 far-end viaduct blockers cleared, got ${blockers.length}`);

    // Static fallback emits only the submerged viaduct soffit so zero flat paint overlaps the Cycles-baked GLB.
    const sink = new BackdropSink();
    drawParisBirHakeimStation(sink, map, frame.covers[0]!);
    assert.equal(sink.floats / 6, 6);
    const sink2 = new BackdropSink();
    drawParisBirHakeimStation(sink2, map, frame.covers[1]!);
    assert.equal(sink2.floats, 0);

    // Landmark GLB activates near the station and ships on disk.
    const nearDraws = stationPlaceGlbDraws(map, { center: [frame.cx, frame.platY, frame.cz], w: 1280 });
    assert.equal(nearDraws.length, 1);
    assert.equal(nearDraws[0]!.id, "paris-bir-hakeim-near");
    assert.equal(existsSync(new URL("../../../shared/three/landmarks/paris-bir-hakeim-near.glb", import.meta.url)), true);
    const farDraws = stationPlaceGlbDraws(map, { center: [frame.cx + 500, frame.platY, frame.cz + 500], w: 1280 });
    assert.equal(farDraws.length, 0);

    // Living commuters populate both Bir-Hakeim platforms.
    const crowd = stationPlaceCrowdPoses("paris", map, 10, 5, 1);
    assert.ok(crowd.length >= 10, `expected >= 10 Bir-Hakeim commuters, got ${crowd.length}`);
  });
});
