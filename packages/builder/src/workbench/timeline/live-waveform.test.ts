import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { TimelineHistory } from "./timeline-history.ts";
import { buildWaveformData } from "./live-waveform.ts";

describe("buildWaveformData", () => {
  test("returns stable baseline bars when snapshot is absent", () => {
    const wave = buildWaveformData(undefined, 18);
    assert.equal(wave.bars.length, 18);
    assert.ok(wave.bars.every((height) => height >= 0.2 && height <= 1));
    assert.ok(wave.progress >= 0.08 && wave.progress <= 0.94);
  });

  test("scales waveform bars to snapshot buckets and current minute", () => {
    const history = new TimelineHistory();
    history.reset(480);
    const snap = history.snapshot();
    const wave = buildWaveformData(
      {
        ...snap,
        currentMinute: 720,
        startMinute: 480,
        horizonMinute: 720,
        buckets: [
          {
            minute: 540,
            tick: 10,
            fidelity: "full",
            people: { walk: 4, bike: 2, transit: 1, car: 0, unclassified: 0, total: 7, hasProfileSplit: true },
            vehicles: { transit: 2, cars: 1, total: 3 },
          },
          {
            minute: 700,
            tick: 30,
            fidelity: "full",
            people: { walk: 12, bike: 4, transit: 6, car: 2, unclassified: 0, total: 24, hasProfileSplit: true },
            vehicles: { transit: 5, cars: 3, total: 8 },
          },
        ],
      },
      12,
    );
    assert.equal(wave.bars.length, 12);
    assert.equal(wave.progress, 0.5);
    assert.equal(Math.max(...wave.bars), 1);
  });
});
