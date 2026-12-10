import { describe, expect, it } from "vitest";
import type { SessionTrafficCycleMeta, SessionTrafficSignalMeta } from "../../worlds/contract/index.ts";
import { cycleLinkRows, cycleStopRed } from "./live-cycle-links.ts";
import type { FlowSample } from "./live-types.ts";

const signal: SessionTrafficSignalMeta = { id: "s1", node: 9, at: [0, 0, 0], poleAt: [0, 0, 0], heading: 0, cycleTicks: 10, openTicks: 4, offsetTicks: 2 };
const meta: SessionTrafficCycleMeta = {
  links: "0,1,0,0.3,0;1,2,1,-0.4,1", stops: { 1: "s1" }, racks: {}, share: 0.33, source: { title: "test", url: "https://example.org", year: 2024 },
  profiles: ["bike", "ebike", ""],
};
const link = (from: number, to: number, byProfile: Record<string, number>) =>
  ({ link: `${from}>${to}`, corridor: "", from, to, load: 0, capacity: 1, byProfile });

describe("cycleStopRed", () => {
  it("shows red for the closed part of each cycle, shifted by the offset", () => {
    expect([0, 1, 2, 5, 6, 11, 12].map((tick) => cycleStopRed(signal, tick))).toEqual([true, true, false, false, true, true, false]);
  });
});

describe("cycleLinkRows", () => {
  const nodes = [0, 0, 10, 0, 10, 10];
  const flows: FlowSample = { byProfile: {}, byCorridor: {}, byLink: {
    a: link(0, 1, { bike: 3, walk: 9 }), b: link(1, 2, { bike: 2 }), c: link(2, 0, { bike: 4 }), d: link(1, 0, { walk: 5 }),
  } };
  it("rows the ridden cycle links with their offset, bridge and whether riders wait at a red end", () => {
    expect(cycleLinkRows(flows, nodes, 6, meta, [signal])).toEqual([0, 0, 10, 0, 3, 0.3, 1, 0, 0, 10, 0, 10, 10, 2, -0.4, 0, 1, 0]);
    expect(cycleLinkRows(flows, nodes, 2, meta, [signal])?.[6]).toBe(0);
  });
  it("rows each vehicle on a link apart, in its slot", () => {
    const mixed: FlowSample = { byProfile: {}, byCorridor: {}, byLink: { a: link(0, 1, { bike: 2, ebike: 1, walk: 4 }) } };
    expect(cycleLinkRows(mixed, nodes, 2, meta, [signal])).toEqual([0, 0, 10, 0, 2, 0.3, 0, 0, 0, 0, 0, 10, 0, 1, 0.3, 0, 0, 1]);
  });
  it("has nothing to row without flows, nodes or a cycle network", () => {
    expect(cycleLinkRows(undefined, nodes, 0, meta, [])).toBeUndefined();
    expect(cycleLinkRows(flows, nodes, 0, undefined, [])).toBeUndefined();
  });
});
