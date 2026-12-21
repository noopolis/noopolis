import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { PlaceReadingStore, stressOf, type ReadingAgent, type ReadingVitals } from "../shared/index.ts";
import { reportsAt } from "./use-instrument-readings.ts";

const vit: Record<string, ReadingVitals> = { a: { mood: 60, energy: 50, hunger: 30 }, b: { mood: 60, energy: 30, hunger: 50 } };
const at = (...ids: string[]): ReadingAgent[] => ids.map((id) => ({ id, place: "home", moving: false }));
// 10 minute ticks from 18:00: tick 12 is 20:00.
const time = (tick: number): string => { const m = (18 * 60 + tick * 10) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const frame = (tick: number) => ({ tick, time: time(tick), agents: at("a", "b"), vitals: vit, tickMinutes: 10 });
const run = (ticks: number[]): PlaceReadingStore => { const s = new PlaceReadingStore(); for (const t of ticks) s.ingest(frame(t)); return s; };

describe("saved stress reports", () => {
  test("reopening mid-run keeps the reports filed before the saved moment, drops later ones and files nobody twice", () => {
    const saved = run([12, 13, 14]).exportReports()!;
    const back = reportsAt(saved, 13)!;
    const reopened = new PlaceReadingStore();
    reopened.importReports(back);
    reopened.ingest(frame(13));
    reopened.ingest(frame(14));
    assert.deepEqual(stressOf(reopened.of("home")!.stress).read, { day: 0, value: 5, reports: 2 }, "two reports, not four");
    assert.equal(reportsAt(saved, 5), undefined, "a moment before any report has none to restore");
  });
});
