import { describe, expect, it } from "vitest";
import { momentUrl, readMoment } from "../shared/index.ts";
import { decisionEvidence } from "./decision-evidence.ts";
import type { PovEntry } from "./pov-history.ts";

const entry = (id: string, tick: number, time: string, kind: PovEntry["kind"], label: string, text: string): PovEntry =>
  ({ id, tick, time, kind, label, text });

// Newest first, as the live view keeps them.
const feed: PovEntry[] = [
  entry("pov-7", 40, "11:09", "perception", "Heard", "Pieter: “I left a spare by the door.”"),
  entry("pov-6", 40, "11:09", "thought", "Thought", "Heading over now."),
  entry("pov-5", 30, "10:40", "feeling", "Felt", "Getting hungry (70% hunger)."),
  entry("pov-4", 21, "09:21", "speech", "Said", "I’ll bring it after work."),
  entry("pov-3", 18, "09:18", "perception", "Heard", "Sem: “I lost my key. Can you bring one?”"),
  entry("pov-2", 10, "08:30", "action", "Did", "Left Prinsengracht 12."),
  entry("init-desire", 0, "08:00", "feeling", "Wants", "Finish the report"),
];

describe("decision evidence", () => {
  it("lists only recorded facts, oldest first, and names a missing reason", () => {
    const e = decisionEvidence({ name: "Anneke de Vries", feed, deeds: [], view: "observer", time: "11:10", tick: 41 });
    expect(e.facts.map((f) => f.id)).toEqual(["pov-2", "pov-3", "pov-4", "pov-7"]);
    expect(e.verdict).toBe("Plan change unknown");
    expect(e.through).toBe(41);
    expect(e.facts[0]?.title).toBe("Left Prinsengracht 12");
    expect(e.note).toBe("Through 11:10 · No reason on record");
    expect(e.gaps).toEqual([{ title: "Reason for the next step", body: "No mind decision recorded" }]);
    expect(e.facts.find((f) => f.id === "pov-7")).toMatchObject({ title: "Heard Pieter", speaker: "Pieter", text: "I left a spare by the door." });
  });

  it("keeps the person's view to what reached them and what they said", () => {
    const e = decisionEvidence({ name: "Anneke de Vries", feed, deeds: [], view: "own", time: "11:10", tick: 41 });
    expect(e.facts.map((f) => f.id)).toEqual(["pov-3", "pov-4", "pov-7"]);
    expect(e.verdict).toBe("Known at 11:10");
    expect(e.footnote).toBe("Only what Anneke could see or hear by this moment.");
  });

  it("cuts the record at a saved tick and shows a logged mind decision to the observer only", () => {
    const deeds = [{ id: 1, tick: 22, agent: "anneke", deed: "went" as const, text: "Sem's flat", time: "09:30" }];
    const observer = decisionEvidence({ name: "Anneke", feed, deeds, view: "observer", time: "09:30", tick: 41, cutoff: 22 });
    expect(observer.facts.map((f) => f.id)).toEqual(["pov-2", "pov-3", "pov-4", "deed-1"]);
    expect(observer.verdict).toBe("Decision on record");
    expect(observer.through).toBe(22);
    expect(observer.gaps).toEqual([]);
    const own = decisionEvidence({ name: "Anneke", feed, deeds, view: "own", time: "09:30", tick: 41, cutoff: 22 });
    expect(own.facts.some((f) => f.mind)).toBe(false);
  });

  it("round-trips a saved moment through the address and rejects a broken one", () => {
    const href = momentUrl({ person: "anneke", view: "own", tick: 40 }, "https://x.test/canvas/?project=p#world");
    expect(readMoment(href)).toEqual({ person: "anneke", view: "own", tick: 40 });
    expect(new URL(href).hash).toBe("#world");
    expect(readMoment("https://x.test/?moment=anneke~other~4")).toBeNull();
    expect(readMoment("https://x.test/?moment=anneke~own~-1")).toBeNull();
  });
});

describe("a saved moment past the live view's latest 60 records", () => {
  it("keeps its own records from everything the browser keeps", async () => {
    const { getAgentPov, povRecords, recordLiveFrame, resetAgentPov } = await import("./agent-pov.ts");
    const kit = { id: "kit", name: "Kit Vos", role: "Reporter", story: "", goal: "", instructions: "", teamIds: [], tools: [] };
    const society = { id: "press", name: "Press", description: "", teams: [], people: [kit], relations: [] };
    resetAgentPov();
    for (let tick = 1; tick <= 100; tick++) {
      recordLiveFrame({
        type: "frame", simTime: tick, localMinute: 480 + tick,
        frame: { tick, loop: 0, agents: [{ id: "kit", place: "desk" }] },
        events: [], messages: [{ from: "kit", text: "Line " + tick, status: "delivered" }], actResults: [], done: false, warnings: [],
      }, society, { places: { desk: { label: "Newsroom" } }, settings: { roadLabels: {} } });
    }
    expect(getAgentPov(society, kit).feed.some((e) => e.text === "Line 5")).toBe(false);
    const feed = povRecords(society, "kit");
    const saved = decisionEvidence({ name: kit.name, feed, deeds: [], view: "own", time: "08:05", tick: 100, cutoff: 5 });
    expect(saved.facts.at(-1)?.text).toBe("Line 5");
    expect(saved.facts.every((f) => f.tick <= 5)).toBe(true);
    resetAgentPov();
  });
});
