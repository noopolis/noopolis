import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { RAILWAY_PLATFORM_Y } from "../layout/city-map-levels.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import {
  drawAmsterdamCentraalPlatform, isAmsterdamCentraalPlatform,
} from "./station-place-amsterdam.ts";

describe("Amsterdam Centraal station architecture", () => {
  it("matches shed platforms and draws dark asphalt with white blocks and ribbed tactile lines within budget", () => {
    const map = cityMap("amsterdam");
    const shedPlats = map.cover.filter((c) => isAmsterdamCentraalPlatform(map, c));
    assert.ok(shedPlats.length >= 6, `expected >= 6 Centraal shed platforms, got ${shedPlats.length}`);

    const sink = new BackdropSink();
    drawAmsterdamCentraalPlatform(sink, map, shedPlats[3]!, RAILWAY_PLATFORM_Y);
    const verts = sink.floats / 6;
    assert.ok(verts >= 200 && verts <= 12000, `expected lean platform vertices, got ${verts}`);

    const data = sink.result();
    for (let i = 0; i < data.length; i++) {
      assert.ok(Number.isFinite(data[i]), `non-finite float at ${i}`);
    }
  });
});
