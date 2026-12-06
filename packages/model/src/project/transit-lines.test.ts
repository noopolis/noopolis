import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import { readPublicTransport } from "./public-transport.ts";
import { migratePublicTransport, personModePreferences, transitLineSpecSchema } from "./transit-lines.ts";
import { serviceKinds } from "../skins/transport-kinds.ts";

describe("transit lines schema and migration", () => {
  it("validates a rich transit line declaration", () => {
    const parsed = transitLineSpecSchema.parse({
      id: "s5",
      name: "S5 Stadtbahn",
      ref: "S5",
      mode: "train",
      colour: "#F25721",
      operator: "S-Bahn Berlin",
      stops: [
        { id: "hauptbahnhof", name: "Hauptbahnhof", at: [-81, -30], dwellSeconds: 30 },
        { id: "friedrichstrasse", name: "Friedrichstraße", at: [-31, -7] },
      ],
      headway: { peak: 10, offPeak: 10, night: 20 },
      hours: { from: "04:30", to: "01:30" },
      vehicleModel: "sbahn-br481",
      capacity: 400,
    });
    expect(parsed.id).toBe("s5");
    expect(parsed.capacity).toBe(400);
  });

  it("migrates legacy buses and rail settings while keeping old projects valid", () => {
    const legacy = readPublicTransport({ liveSession: { publicTransport: { buses: { count: 3 }, rail: { mode: "tram" } } } });
    assert.ok(legacy);
    expect(legacy.buses).toEqual({ count: 3 });
    expect(legacy.rail).toEqual({ mode: "tram" });
    const lines = migratePublicTransport(legacy);
    expect(lines.map((l) => l.mode)).toEqual(["bus", "tram"]);
    expect(lines[0]?.fleet).toBe(3);
    expect(lines[1]?.capacity).toBe(160);
  });

  it("reads explicit line lists through readPublicTransport and serviceKinds", () => {
    const pt = readPublicTransport({
      liveSession: {
        publicTransport: {
          lines: [
            { id: "s5", name: "S5", mode: "train", headway: { peak: 10, offPeak: 10 }, capacity: 400 },
            { id: "u6", name: "U6", mode: "subway", headway: { peak: 4, offPeak: 5 }, capacity: 320 },
            { id: "m1", name: "M1", mode: "tram", headway: { peak: 5, offPeak: 10 }, capacity: 180 },
          ],
        },
      },
    });
    assert.ok(pt?.lines);
    expect(pt.lines.length).toBe(3);
    expect(serviceKinds(pt)).toEqual(["train", "subway", "tram"]);
    expect(migratePublicTransport(pt).map((l) => l.id)).toEqual(["s5", "u6", "m1"]);
  });

  it("derives mode preferences from resident traits and explicit overrides", () => {
    const commuter = personModePreferences({ traits: ["Transit commuter", "Never drives"] }, ["walk", "train", "subway", "tram", "bus"]);
    expect(commuter.train).toBeGreaterThan(commuter.walk!);
    expect(commuter.subway).toBeGreaterThan(commuter.walk!);

    const cyclist = personModePreferences({ traits: ["Bike lover", "Never drives"] }, ["walk", "bicycle", "car", "tram"]);
    expect(cyclist.bicycle).toBeGreaterThan(cyclist.walk!);
    expect(cyclist.car).toBe(0);

    const custom = personModePreferences({ traits: [], travelPreferences: { tram: 3.0, bus: 0 } }, ["walk", "tram", "bus"]);
    expect(custom.tram).toBe(3);
    expect(custom.bus).toBe(0);
  });
});
