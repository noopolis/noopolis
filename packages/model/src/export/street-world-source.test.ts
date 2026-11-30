import assert from "node:assert/strict";
import { test } from "vitest";
import type { SimGate, SimRoute, SimWorld } from "../project/simfile.ts";
import { shareMirroredWalks } from "./street-world-source.ts";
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
