import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import {
  drawParisBirHakeimStation, isParisBirHakeimPlatform, parisBirHakeimFrameForTest,
} from "./station-place-paris.ts";

describe("Paris Bir-Hakeim station architecture", () => {
  it("resolves both elevated Bir-Hakeim side platforms and stays within lean tile vertex budget", () => {
    const map = cityMap("paris");
    const frame = parisBirHakeimFrameForTest(map);
    assert.ok(frame, "Paris map must resolve Bir-Hakeim station frame");
    assert.equal(frame.covers.length, 2, "Bir-Hakeim must match both mapped elevated side platforms");
    assert.ok(frame.halfLenM >= 35 && frame.halfLenM <= 42, `expected ~40 m half-length, got ${frame.halfLenM.toFixed(1)}`);
    assert.ok(frame.outerHalfM >= 7.5 && frame.outerHalfM <= 9.0, `expected ~8.2 m outer half-span, got ${frame.outerHalfM.toFixed(1)}`);

    for (const c of frame.covers) {
      assert.equal(isParisBirHakeimPlatform(map, c), true);
    }

    const sink = new BackdropSink();
    drawParisBirHakeimStation(sink, map, frame.covers[0]!);
    const verts = sink.floats / 6;
    assert.ok(verts >= 2000 && verts <= 32000, `Bir-Hakeim vertex count ${verts} must be detailed yet lean`);

    // Second platform must not duplicate the full canopy geometry.
    const sink2 = new BackdropSink();
    drawParisBirHakeimStation(sink2, map, frame.covers[1]!);
    assert.equal(sink2.floats, 0);

    // Every emitted vertex coordinate must be finite.
    const data = sink.result();
    for (let i = 0; i < data.length; i++) {
      assert.ok(Number.isFinite(data[i]), `non-finite float at index ${i}`);
    }
  });
});
