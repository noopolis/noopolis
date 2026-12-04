import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import type { SimGate, SimRoute, SimWorld } from "../project/simfile.ts";
import { MAX_WORLD_UTF8_BYTES, shareMirroredWalks, streetWorldSource, utf8ByteLength } from "./street-world-source.ts";
test("a return walk that mirrors its outbound walk shares one bidirectional route, and rules follow it", () => {
  const walk = (via: { from: string; to: string; gates: SimGate[] }): SimRoute =>
    ({ from: via.from, to: via.to, direction: "one_way", travel_ticks: 2, mode: "walk", walk: { via: via.gates } });
  const back = walk({ from: "cafe", to: "home", gates: [[0, 3], [0.75, 2], [1, 1]] });
  const world: SimWorld = {
    clock: {},
    routes: {
      out: walk({ from: "home", to: "cafe", gates: [[0, 1], [0.25, 2], [1, 3]] }),
      back,
      other: walk({ from: "cafe", to: "park", gates: [[0, 3], [1, 4]] }),
    },
    rules: {
      a: { fire: "once", do: [{ action: "move", agent: "x", to: "cafe", route: "out" }] },
      b: { fire: "once", do: [{ action: "move", agent: "x", to: "home", route: "back" }] },
    },
  };
  const shared = shareMirroredWalks(world);
  assert.deepEqual(Object.keys(shared.routes ?? {}), ["out", "other"]);
  assert.equal(shared.routes?.out?.direction, "bidirectional");
  assert.equal(shared.routes?.other?.direction, "one_way");
  assert.equal(shared.rules?.b?.do?.[0]?.route, "out");
  back.walk?.via.splice(1, 1, [0.7, 2]);
  assert.equal(shareMirroredWalks(world), world, "a return walk along another line keeps its own route");
});

test("streetWorldSource enforces the 1,048,576-byte UTF-8 cap with multi-byte scripts", () => {
  // Multi-byte Dutch, German, Japanese, and emoji characters (2, 3, and 4 UTF-8 bytes each).
  // Including ": " ensures YAML quoting cannot beat compact JSON at the exact byte boundary.
  const sample = "Grachtengordel: café Straße 東京 🚲🌷 ";
  const sampleBytes = utf8ByteLength(sample);
  assert.ok(sampleBytes > sample.length, "fixture includes multi-byte UTF-8 characters");

  const makeWorld = (label: string): SimWorld => ({
    clock: {},
    places: { gracht: { label } },
    navigation: { nodes: [[1, 2, 3, 4], [5, 6, 7, 8]], links: [[0, 1, "walk/alley/a/b"]] },
  });
  const seedPayload = sample.repeat(Math.floor((MAX_WORLD_UTF8_BYTES - 512) / sampleBytes));
  let lo = 0, hi = 1024;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    try {
      streetWorldSource(makeWorld(seedPayload + "a".repeat(mid)));
      lo = mid;
    } catch {
      hi = mid - 1;
    }
  }
  const exactLabel = seedPayload + "a".repeat(lo);
  const worldAtLimit = makeWorld(exactLabel);
  const atLimit = streetWorldSource(worldAtLimit);
  assert.equal(utf8ByteLength(atLimit), MAX_WORLD_UTF8_BYTES);
  assert.ok(atLimit.length < MAX_WORLD_UTF8_BYTES, "UTF-16 code units stay strictly below UTF-8 byte cap");
  assert.deepEqual(parse(atLimit), worldAtLimit, "compact flow YAML round-trips losslessly");

  assert.throws(
    () => streetWorldSource(makeWorld(exactLabel + "a")),
    /1048576-byte UTF-8 cap/,
  );
});
