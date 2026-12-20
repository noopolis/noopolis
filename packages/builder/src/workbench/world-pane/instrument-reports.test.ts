import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { PlaceReadingStore, type ReadingAgent } from "./instrument-readings.ts";
import { scopeReadings } from "./instrument-scopes.ts";
import { stressOf, stressProxy } from "./instrument-reports.ts";
import type { ReadingVitals } from "./instrument-vitals.ts";

const v = (energy: number, hunger: number, mood = 60): ReadingVitals => ({ mood, energy, hunger });
const at = (place: string, ...ids: string[]): ReadingAgent[] => ids.map((id) => ({ id, place, moving: false }));
// 10 minute ticks from 18:00: tick 12 is 20:00.
const time = (tick: number): string => { const m = (18 * 60 + tick * 10) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const frame = (tick: number, agents: ReadingAgent[], vitals?: Record<string, ReadingVitals>) => ({ tick, time: time(tick), agents, ...(vitals && { vitals }), tickMinutes: 10 });
const stress = (s: PlaceReadingStore, place: string) => stressOf(s.of(place)?.stress);

describe("simulated daily stress report", () => {
  test("the proxy is fixed by hunger and the energy deficit, and a missing input is no report, never a zero", () => {
    assert.equal(stressProxy(v(100, 0)), 0);
    assert.equal(stressProxy(v(0, 100)), 10);
    assert.equal(stressProxy(v(50, 30)), 4);
    assert.equal(stressProxy({ mood: 50, energy: 50 }), undefined);
    assert.equal(stressProxy(undefined), undefined);
    assert.equal(stressProxy(v(120, 10)), undefined);
  });

  test("each resident files once per local day, from 20:00, and a group of two is needed to show it", () => {
    const s = new PlaceReadingStore();
    const vit = { a: v(50, 30), b: v(30, 50), c: v(80, 10) };
    for (let t = 0; t < 12; t++) s.ingest(frame(t, at("home", "a", "b"), vit));
    assert.deepEqual([stress(s, "home").read, stress(s, "home").hidden], [null, false], "before 20:00 nobody has filed");
    s.ingest(frame(12, at("home", "a", "b"), vit));
    s.ingest(frame(13, at("home", "a", "b"), vit));
    assert.deepEqual(stress(s, "home").read, { day: 0, value: 5, reports: 2 }, "two reports, repeated evening frames add none");
    s.ingest(frame(12 + 144, at("home", "a", "b"), vit));
    assert.equal(stress(s, "home").read?.day, 1, "the next day files again");
    const lone = new PlaceReadingStore();
    lone.ingest(frame(12, at("home", "c"), vit));
    assert.deepEqual([stress(lone, "home").read, stress(lone, "home").hidden], [null, true], "one report is hidden");
  });

  test("a resident without vitals files nothing; a jump lands on its own day; a reset starts over; a corrected tick files only its final group", () => {
    const s = new PlaceReadingStore();
    s.ingest(frame(0, at("home", "a", "b", "c"), { a: v(50, 30), b: v(50, 30) }));
    s.ingest(frame(12, at("home", "a", "b", "c"), { a: v(50, 30), b: v(50, 30) }));
    assert.equal(stress(s, "home").read?.reports, 2, "c has no vitals, so no report and no zero");
    s.ingest(frame(12 + 144 * 3, at("home", "a", "b"), { a: v(50, 30), b: v(50, 30) }));
    assert.equal(stress(s, "home").read?.day, 3, "a jump of three days files on day 3");
    s.ingest(frame(12 + 144 * 3, at("home", "a", "b"), { a: v(0, 100), b: v(0, 100) }));
    assert.equal(stress(s, "home").read?.value, 10, "the corrected tick replaces the report, not adds");
    s.ingest(frame(0, at("home", "a", "b"), { a: v(50, 30), b: v(50, 30) }));
    assert.equal(s.of("home")?.stress.length, 0, "a reset forgets every report");
  });

  test("a district adds its places' reports", () => {
    const s = new PlaceReadingStore();
    const vit = { a: v(50, 30), b: v(50, 30), c: v(20, 20), d: v(20, 20) };
    s.ingest(frame(12, [...at("x", "a", "b"), ...at("y", "c", "d")], vit));
    const both = scopeReadings(s, { value: "s", label: "s", ids: ["x", "y"], kind: "district" });
    assert.deepEqual(stressOf(both?.stress).read, { day: 0, value: 4.5, reports: 4 });
  });
});

describe("per-arm summaries", () => {
  test("an arm without readings is flagged, and a gap in one arm is named, never zero", async () => {
    const { summarizeArms } = await import("./instrument-summary.ts");
    const full = new PlaceReadingStore();
    const vit = { a: v(50, 30), b: v(50, 30) };
    full.ingest(frame(12, at("x", "a", "b"), vit));
    const thin = new PlaceReadingStore();
    thin.ingest(frame(12, at("x", "a"), { a: v(50, 30) }));
    const [a, b, c] = summarizeArms([{ id: "A", store: full }, { id: "B", store: thin }, { id: "C", store: undefined }], { value: "x", label: "x", ids: ["x"], kind: "place" });
    assert.equal(a?.coverage, "full", "a covered pair gives every measure");
    assert.equal(b?.coverage === "none" ? "" : b?.missing.includes("mood"), true, "one person gives no mood");
    assert.deepEqual(c, { id: "C", coverage: "none", reason: "no readings for this arm" });
  });
});

describe("reports across replay and reopening", () => {
  const vit = { a: v(50, 30), b: v(50, 30) };
  const run = (ticks: number[]) => { const s = new PlaceReadingStore(); for (const t of ticks) s.ingest(frame(t, at("home", "a", "b"), vit)); return s; };

  test("a replay cursor shows only the reports filed up to it", () => {
    const s = run([10, 11, 12, 13]);
    const list = s.of("home")!.stress;
    assert.equal(stressOf(list, 11).read, null, "tick 11 is 19:50 plus 10 minutes, before 20:00");
    assert.equal(stressOf(list, 11).hidden, false, "and nothing is hidden, there simply are none yet");
    assert.equal(stressOf(list, 12).read?.reports, 2);
    assert.equal(stressOf(list).read?.reports, 2, "no cursor shows the whole run");
  });

  test("reopening mid-run keeps the reports filed before the saved moment, drops later ones and files nobody twice", async () => {
    const { reportsAt } = await import("./use-instrument-readings.ts");
    const first = run([12, 13, 14]);
    const saved = first.exportReports()!;
    const back = reportsAt(saved, 13)!;
    const reopened = new PlaceReadingStore();
    reopened.importReports(back);
    reopened.ingest(frame(13, at("home", "a", "b"), vit));
    reopened.ingest(frame(14, at("home", "a", "b"), vit));
    assert.deepEqual(stressOf(reopened.of("home")!.stress).read, { day: 0, value: 4, reports: 2 }, "two reports, not four");
    assert.equal(reportsAt(saved, 5), undefined, "a moment before any report has none to restore");
  });

  test("reports of another run are never restored: a reset forgets them and a store that has read a frame refuses them", () => {
    const s = run([12, 13]);
    const saved = s.exportReports()!;
    const other = new PlaceReadingStore();
    other.ingest(frame(12, at("home", "a", "b"), {}));
    other.importReports(saved);
    assert.equal(other.of("home")?.stress.length ?? 0, 0);
  });
});
