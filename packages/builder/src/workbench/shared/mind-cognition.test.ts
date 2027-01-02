import { afterEach, describe, expect, it, vi } from "vitest";
import { clearCognition, cognitionOf, isCognition, isHomeAction, noteAside, noteCognition, onCognition } from "./mind-cognition.ts";
import { setReplayTick } from "./replay-tick.ts";

afterEach(() => { clearCognition(); setReplayTick("flat", undefined); });

describe("mind cognition", () => {
  it("keeps the last 40 entries newest first, and the latest task, plan and body note past them", () => {
    noteCognition("flat", "mara", "08:00", 1, { kind: "task", title: "sink", text: "wash hands (30s)" });
    noteCognition("flat", "mara", "08:01", 2, { kind: "plan", title: "Class at nine", text: "Open the laptop" });
    noteCognition("flat", "mara", "08:02", 3, { kind: "body", title: "Body", text: "Hungry" });
    for (let i = 0; i < 45; i++) noteCognition("flat", "mara", "08:10", 10 + i, { kind: "s2", title: "Thought", text: "thought " + i });
    const mind = cognitionOf("flat", "mara");
    expect(mind.entries).toHaveLength(40);
    expect(mind.entries[0]).toMatchObject({ text: "thought 44", tick: 54, time: "08:10" });
    expect(mind.activeTask).toMatchObject({ title: "sink", text: "wash hands (30s)", time: "08:00" });
    expect(mind.activePlan?.title).toBe("Class at nine");
    expect(mind.bodyState?.text).toBe("Hungry");
  });

  it("shows the mind as it stood at a moment of the timeline", () => {
    noteCognition("flat", "mara", "08:00", 1, { kind: "task", title: "sink", text: "wash hands" });
    noteCognition("flat", "mara", "08:05", 5, { kind: "surprise", title: "Surprise", text: "No water", score: 0.8 });
    noteCognition("flat", "mara", "08:09", 9, { kind: "task", title: "kettle", text: "boil water" });
    setReplayTick("flat", 5);
    expect(cognitionOf("flat", "mara").entries.map((entry) => entry.tick)).toEqual([5, 1]);
    expect(cognitionOf("flat", "mara").activeTask?.title).toBe("sink");
    setReplayTick("flat", 0);
    expect(cognitionOf("flat", "mara")).toEqual({ entries: [] });
    setReplayTick("flat", undefined);
    expect(cognitionOf("flat", "mara").activeTask?.title).toBe("kettle");
  });

  it("keeps people and projects apart, clears one project, and tells its listeners", () => {
    const heard = vi.fn(), stop = onCognition(heard);
    noteCognition("flat", "mara", "08:00", 1, { kind: "s2", title: "Thought", text: "one" });
    noteCognition("flat-2", "mara", "08:00", 1, { kind: "s2", title: "Thought", text: "two" });
    expect(cognitionOf("flat", "julian").entries).toEqual([]);
    clearCognition("flat");
    expect(heard).toHaveBeenCalledTimes(3);
    stop();
    expect(cognitionOf("flat", "mara").entries).toEqual([]);
    expect(cognitionOf("flat-2", "mara").entries).toHaveLength(1);
    clearCognition();
    expect(cognitionOf("flat-2", "mara").entries).toEqual([]);
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it("takes only whole worker messages", () => {
    const entry = { kind: "s2", title: "Thought", text: "Why so quiet?", lens: "Shadow" };
    expect(isCognition({ kind: "cognition", agent: "mara", time: "08:00", tick: 4, entry })).toBe(true);
    for (const bad of [{ ...entry, kind: "other" }, { ...entry, text: 3 }, { ...entry, score: "high" }, null]) expect(isCognition({ agent: "mara", time: "08:00", tick: 4, entry: bad })).toBe(false);
    expect(isCognition({ agent: "mara", time: "08:00", entry })).toBe(false);
    const act = { agent: "mara", place: "flat", room: "bathroom", prop: "sink", action: "wash hands", durationSec: 30 };
    expect(isHomeAction(act)).toBe(true);
    expect(isHomeAction({ ...act, durationSec: undefined })).toBe(true);
    expect(isHomeAction({ ...act, prop: undefined })).toBe(false);
  });
});

it.each(["completed", "interrupted"] as const)("clears a %s task without erasing it in replay", taskStatus => {
  noteCognition("flat", "mara", "08:00", 1, { kind: "task", title: "kettle", text: "make tea" });
  noteCognition("flat", "mara", "08:01", 2, { kind: "task", title: "kettle", text: "end", taskStatus });
  expect(cognitionOf("flat", "mara").activeTask).toBeUndefined();
  setReplayTick("flat", 1);
  expect(cognitionOf("flat", "mara").activeTask?.text).toBe("make tea");
  setReplayTick("flat", 2);
  expect(cognitionOf("flat", "mara").activeTask).toBeUndefined();
});

it("the last small act stands beside the act it belongs to, and goes with it", () => {
  const entry = (title: string) => ({ kind: "task" as const, title, text: title });
  noteCognition("small", "ana", "09:00", 10, entry("read"));
  noteAside("small", "ana", { text: "turn a page", time: "09:01", tick: 70 });
  expect(cognitionOf("small", "ana").aside?.text).toBe("turn a page");
  expect(cognitionOf("small", "ana").entries.length).toBe(1);
  noteCognition("small", "ana", "09:05", 300, entry("cook"));
  expect(cognitionOf("small", "ana").aside).toBe(undefined);
});
