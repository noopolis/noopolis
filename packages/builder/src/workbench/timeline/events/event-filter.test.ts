import { describe, expect, it } from "vitest";
import { DEFAULT_TYPES, type ConsoleEvent } from "./console-event.ts";
import { isFiltered, NO_FILTER, parseTickRange, rowTest, searchWords, toggled } from "./event-filter.ts";

const row = (over: Partial<ConsoleEvent>): ConsoleEvent => ({
  seq: 0, type: "action", kind: "verb", tick: 10, text: "Ada say text=hello → said", ref: { source: "world", at: 0, run: "r", list: "world" }, ...over,
});

describe("event filters", () => {
  it("passes everything but ticks by default", () => {
    const test = rowTest(NO_FILTER);
    expect(test(row({}))).toBe(true);
    expect(test(row({ type: "tick" }))).toBe(false);
    expect(isFiltered(NO_FILTER)).toBe(false);
  });

  it("keeps only the chosen types", () => {
    const test = rowTest({ ...NO_FILTER, types: new Set(["model", "memory"]) });
    expect(test(row({ type: "model" }))).toBe(true);
    expect(test(row({ type: "memory" }))).toBe(true);
    expect(test(row({ type: "action" }))).toBe(false);
  });

  it("keeps rows by an agent or involving one", () => {
    const test = rowTest({ ...NO_FILTER, agents: new Set(["ada"]) });
    expect(test(row({ agent: "ada" }))).toBe(true);
    expect(test(row({ agent: "bo", others: ["ada"] }))).toBe(true);
    expect(test(row({ agent: "bo" }))).toBe(false);
    expect(test(row({}))).toBe(false);
  });

  it("keeps rows at one place, a tick range and every search word, all at once", () => {
    const filter = { ...NO_FILTER, agents: new Set(["ada"]), place: "cafe", from: 5, to: 20, text: "HELLO said" };
    const test = rowTest(filter);
    expect(test(row({ agent: "ada", place: "cafe" }))).toBe(true);
    expect(test(row({ agent: "ada", place: "bank" }))).toBe(false);
    expect(test(row({ agent: "ada", place: "cafe", tick: 21 }))).toBe(false);
    expect(test(row({ agent: "ada", place: "cafe", tick: 4 }))).toBe(false);
    expect(test(row({ agent: "ada", place: "cafe", text: "Ada waits" }))).toBe(false);
    expect(test(row({ agent: "ada", place: "cafe", text: "hello", kind: "said" }))).toBe(true);
    expect(isFiltered(filter)).toBe(true);
  });

  it("reads tick ranges as the clock counts them, from 1", () => {
    expect(parseTickRange("")).toEqual({});
    expect(parseTickRange("120")).toEqual({ from: 119, to: 119 });
    expect(parseTickRange("120-300")).toEqual({ from: 119, to: 299 });
    expect(parseTickRange("-300")).toEqual({ to: 299 });
    expect(parseTickRange("120-")).toEqual({ from: 119 });
    expect(parseTickRange("300-120")).toBeNull();
    expect(parseTickRange("abc")).toBeNull();
  });

  it("toggles set members and splits search words", () => {
    expect([...toggled(new Set(["a"]), "b")]).toEqual(["a", "b"]);
    expect([...toggled(new Set(["a"]), "a")]).toEqual([]);
    expect(searchWords("  Ada   SAYS ")).toEqual(["ada", "says"]);
    expect(isFiltered({ ...NO_FILTER, types: new Set([...DEFAULT_TYPES, "tick"]) })).toBe(true);
  });
});
