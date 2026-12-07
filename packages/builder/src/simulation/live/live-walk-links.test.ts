import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { walkLinkRows, walkNodePositions, withWalkLinks } from "./live-walk-links.ts";
import type { FlowSample, LiveFrame } from "./live-types.ts";

const link = (from: number, to: number, byProfile: Record<string, number>) =>
  ({ link: `${from}>${to}`, corridor: `${from}>${to}`, from, to, load: 0, capacity: 1, byProfile });

describe("walk links", () => {
  it("places each walked link at its nodes' ground positions and skips riders and unknown nodes", () => {
    const nodes = walkNodePositions([[0, 0.3, 0, 0], [10, 0.3, 0, 0], [10, 0.3, 5, 0]]);
    assert.deepEqual(nodes, [0, 0, 10, 0, 10, 5]);
    const flows: FlowSample = { byProfile: {}, byCorridor: {}, byLink: {
      "0>1": link(0, 1, { walk: 4 }), "1>2": link(1, 2, { car: 2 }), "2>9": link(2, 9, { walk: 1 }),
    } };
    assert.deepEqual(walkLinkRows(flows, nodes), [0, 0, 10, 0, 4]);
    const frame: LiveFrame = { tick: 1, loop: 0, agents: [], flows };
    assert.deepEqual(withWalkLinks(frame, nodes).walkLinks, [0, 0, 10, 0, 4]);
    assert.equal(withWalkLinks(frame, undefined), frame, "no node positions, frame unchanged");
  });
});
