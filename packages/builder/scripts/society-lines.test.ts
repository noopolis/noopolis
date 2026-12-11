import { describe, expect, it } from "vitest";
import type { Council } from "./society-council.ts";
import { lineRecords } from "./society-lines.ts";
import type { LineTrace } from "./society-talk.ts";

const council = (beat: number): Council => ({ agent: "mara", place: "flat", time: "10:00", beat, heard: [], pushes: [], winner: "Self", said: "Line " + beat });
const trace = (beat: number, said: string): LineTrace => ({ agent: "mara", place: "flat", time: "10:00", beat, said, asks: [], pushes: [], winner: "", turnedDown: [] });

describe("a run's talk records", () => {
  it("keeps every council of a whole day, not only the latest twenty", () => {
    const records = lineRecords();
    for (let beat = 0; beat < 150; beat += 1) records.council(council(beat));
    expect(records.councils("mara").map((entry) => entry.beat)).toEqual(Array.from({ length: 150 }, (_, beat) => beat));
    expect(records.councils("julian")).toEqual([]);
  });

  it("finds what was behind a line by its speaker, beat and words", () => {
    const records = lineRecords();
    for (let beat = 0; beat < 50; beat += 1) records.trace(trace(beat, "Line " + beat));
    records.trace(trace(7, "Narrated at seven"));
    expect(records.line("mara", 3)?.said).toBe("Line 3");
    expect(records.line("mara", 7, "Line 7")?.said).toBe("Line 7");
    expect(records.line("mara", 7, "Narrated at seven")?.said).toBe("Narrated at seven");
    expect(records.line("mara", 99)).toBeNull();
  });
});
