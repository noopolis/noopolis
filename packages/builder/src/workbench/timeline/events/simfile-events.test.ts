import { describe, expect, it } from "vitest";
import type { ScannedTick } from "../../../simulation/live/index.ts";
import { simfileRecord, simfileRows, simfileType } from "./simfile-events.ts";

const names = new Map([["ada", "Ada"], ["cafe", "Cafe"], ["r1", "Main Street"]]);
const name = (id: string): string => names.get(id) ?? id;
const tick = (over: Partial<ScannedTick>): ScannedTick => ({ tick: 4, simTime: 240, localMinute: 485, events: [], messages: [], actResults: [], ...over });

describe("Simfile events", () => {
  it("types every kind it knows and the rest as other world events", () => {
    expect(simfileType("presence.arrived")).toBe("arrival");
    expect(simfileType("presence.left")).toBe("departure");
    expect(simfileType("service.boarded")).toBe("transit");
    expect(simfileType("rule.fired")).toBe("rule");
    expect(simfileType("world.act")).toBe("act");
    expect(simfileType("world.dm")).toBe("message");
    expect(simfileType("navigation.closed")).toBe("road");
    expect(simfileType("goal.met")).toBe("sim");
  });

  it("names a scheduled bulletin's receipt with its id and words", () => {
    const rows = simfileRows(tick({ events: [{ kind: "transmission.received", actor: "ada", event_id: "transmission:tv-1840:received:ada",
      payload: { tick: 4, content: "Clap at 20:00", value: { id: "tv-1840", channel: "tv", scheduledMinute: 485, minute: 485, place: "cafe" } } }] }), name, false);
    expect(rows).toMatchObject([{ type: "message", kind: "transmission.received", agent: "ada", text: "Ada · received 08:05 · tv-1840 · Clap at 20:00" }]);
  });

  it("reads a tick's events, messages and act results with names and places", () => {
    const rows = simfileRows(tick({
      events: [
        { kind: "presence.arrived", actor: "ada", target: "cafe", payload: { tick: 4 } },
        { kind: "rule.fired", actor: "lunch_rush", target: "cafe", payload: {} },
        { kind: "navigation.closed", target: "r1", payload: {} },
        { kind: "service.boarded", actor: "ada", payload: { place: "cafe", service: "tram-2" } },
      ],
      messages: [{ from: "ada", text: "On my way", status: "delivered" }, { from: "ada", text: "x", status: "refused", reason: "no room" }],
      actResults: [{ accepted: false, act_id: "ada-go-1", code: "place_closed" }, { accepted: true, act_id: "ada-go-2", apply_tick: 5 }],
    }), name);
    expect(rows.map((row) => row.type)).toEqual(["tick", "arrival", "rule", "road", "transit", "message", "message", "refused", "act"]);
    expect(rows[0]?.text).toBe("Tick 5 · 08:05 · 4 events, 2 messages, 2 act results");
    expect(rows.slice(-2).map((row) => row.text)).toEqual(["Act refused · ada-go-1 · place_closed", "Act accepted · ada-go-2 · applies at tick 6"]);
    expect(rows[1]).toMatchObject({ agent: "ada", place: "cafe", text: "Ada arrived at Cafe", time: "08:05", ref: { source: "simfile", tick: 4, list: "events", index: 0 } });
    expect(rows[2]?.text).toBe("lunch rush · Cafe");
    expect(rows[3]?.text).toBe("Main Street closed");
    expect(rows[4]).toMatchObject({ agent: "ada", place: "cafe", text: "Ada boarded Cafe" });
    expect(rows[6]?.text).toBe("Ada · Message refused (no room)");
  });

  it("skips the set-down arrivals of the first tick and can leave the tick row out", () => {
    const rows = simfileRows(tick({ tick: 0, events: [{ kind: "presence.arrived", actor: "ada", target: "cafe", payload: {} }] }), name, false);
    expect(rows).toEqual([]);
  });

  it("hands back the record behind a row", () => {
    const recorded = tick({ events: [{ kind: "goal.met", payload: {} }] });
    expect(simfileRecord(recorded, "events", 0)).toEqual({ kind: "goal.met", payload: {} });
    expect(simfileRecord(recorded, "tick", 0)).toMatchObject({ tick: 4, events: 1 });
    expect(simfileRecord(recorded, "messages", 3)).toBeNull();
  });
});

it("lists individual recorded counter decisions and opens the same record on a second scan", async () => {
  const { scannedTick, recordingLine } = await import("../../../simulation/live/index.ts");
  const frame = {
    tick: 4, crowd: { at: { store: 1 }, travelling: 0, detail: {
      version: 1, places: ["home", "store"], walks: [], stays: { staff: "\x02" }, bindings: { staff: { home: "\x01", work: "\x02" } },
      clock: { seed: "morning", minute: 540, uses: { store: "market" }, roles: { staff: "cashiers" } },
    } },
  };
  const events = [
    { kind: "population.work", payload: { place: "store", value: { success: 5, failure: 1, sales: 3 } } },
    { kind: "population.decisions", payload: { value: { version: 1, seconds: 20 } } },
  ];
  const line = recordingLine({ ...tick({ events }), frame });
  const rows = simfileRows(scannedTick(line), name);
  expect(rows.find(row => row.kind === "population.work")?.text).toContain("3 sales");
  const actions = rows.filter(row => row.kind === "population.action");
  expect(actions).toHaveLength(4);
  const scan = actions.find(row => row.text.includes("scanning"))!;
  expect(scan).toMatchObject({ agent: "staff.0", place: "store", tick: 4, type: "action" });
  if (scan.ref.source !== "simfile") throw Error("not a recorded event");
  expect(simfileRecord(scannedTick(line), scan.ref.list, scan.ref.index)).toMatchObject({
    actor: "staff.0", payload: { value: { activity: "scanning", memory: { yesterday: expect.any(String) } } },
  });
});
