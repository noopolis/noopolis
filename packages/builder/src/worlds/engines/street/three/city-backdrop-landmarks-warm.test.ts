// Opening a landmark's cutaway builds the backdrop tile that holds it in the frame it opens, so the landmark's model
// must already be built: the map warms every landmark ahead, one a step, and drawing one afterwards runs no builder.
import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { mapLandmark } from "../layout/city-map-landmarks.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { drawLandmark, warmLandmarks } from "./city-backdrop-landmarks.ts";

test("warmLandmarks builds each Berlin landmark once, a step each, and drawLandmark then runs no landmark builder", () => {
  const map = cityMap("berlin");
  const wholes = map.buildings.filter((b) => b.partOf === undefined && mapLandmark(map, b));
  assert.ok(wholes.length >= 10, `Berlin's landmarks (${wholes.length})`);
  const builders = new Set(wholes.map((b) => mapLandmark(map, b)!));
  const drawn: string[] = [], originals = new Map([...builders].map((landmark) => [landmark, landmark.draw]));
  for (const landmark of builders) landmark.draw = (m, at, b) => { drawn.push(b.name ?? "?"); return originals.get(landmark)!(m, at, b); };
  try {
    const step = warmLandmarks(map);
    let steps = 0;
    while (!step()) {
      steps++;
      assert.equal(drawn.length, steps, "one landmark is built a step");
    }
    assert.equal(drawn.length, wholes.length, "every landmark is built once");
    const dom = wholes.find((b) => b.name === "Berliner Dom")!;
    assert.ok(drawn.includes("Berliner Dom"));
    const before = drawn.length;
    const sink = new BackdropSink(1 << 14);
    drawLandmark(sink, map, dom);
    assert.ok(sink.result().length > 0, "the Dom's triangles are drawn");
    assert.equal(drawn.length, before, "drawing a warmed landmark runs no builder");
    assert.equal(step(), true, "nothing is left to warm");
  } finally {
    for (const [landmark, draw] of originals) landmark.draw = draw;
  }
});
