import assert from "node:assert/strict";
import { test } from "vitest";
import { preloadStreetKit } from "../../../shared/three/index.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { kerbBollards } from "./city-detail-kerb-bollards.ts";
import { railSpan, streetProp } from "./street-kit.ts";

test("street props share meshes within each city and keep kerb coordinates at both detail levels", async () => {
  await preloadStreetKit();
  const models = new Set<Float32Array>();
  for (const city of ["amsterdam", "berlin", "buenos-aires-almagro"]) {
    const sink = new BackdropSink(256, city);
    assert.ok(streetProp(sink, "lamp", 0, .1, 0));
    const lamp = sink.props[0]!;
    models.add(lamp.near);
    assert.ok(lamp.near.length > lamp.far.length);
    assert.ok(lamp.near.some((value, index) => index % 6 === 5 && value < 0));
    for (const name of ["bench", "bin", "bike-rack", "green-signal", "red-signal"] as const)
      assert.ok(streetProp(sink, name, 1, .1, 2));
    assert.equal(sink.floats, 0);
    const count = kerbBollards(sink, [0, 0], [4, 0], [2, 1], .2, [1, 0, 0], [1, 1, 1]);
    const placed = sink.props.slice(-count);
    assert.equal(count, 3);
    for (const [index, item] of placed.entries()) {
      assert.equal(item.near, placed[0]!.near);
      assert.equal(item.far, placed[0]!.far);
      assert.deepEqual(item.at, [4 * ((index + .5) / count), .2, .1]);
    }
    const start = sink.props.length;
    assert.ok(railSpan(sink, "railing", [0, 0], [4, 0], .2, .2, .4));
    const spans = sink.props.slice(start);
    assert.equal(spans.length, 7);
    assert.equal(spans[0]!.near, spans[6]!.near);
    assert.ok(Math.abs(spans.reduce((sum, item) => sum + item.scale * item.widthScale!, 0) - 4) < 1e-8);
    assert.ok(railSpan(sink, "railing", [0, 0], [4, 0], .2, .35, .4));
    assert.ok(sink.floats > 0 && sink.result().every(Number.isFinite));
  }
  assert.equal(models.size, 3);
  assert.equal(streetProp(new BackdropSink(256, "tokyo"), "lamp", 0, 0, 0), false);
});
