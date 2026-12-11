import { describe, expect, it } from "vitest";
import { bubblesShown, createSpeechQueue, showTalk, FADE_MS, nearEnough, readMs } from "./city-speech-lines.ts";

const texts = (lines: readonly { text: string }[]): string[] => lines.map((line) => line.text);

describe("speech lines", () => {
  it("keeps a line up as long as its length takes to read, within bounds", () => {
    expect(readMs("Hi.")).toBe(3500);
    expect(readMs("x".repeat(100))).toBe(1600 + 6500);
    expect(readMs("x".repeat(1000))).toBe(12000);
  });

  it("puts lines said in a burst up one after another, in the order they were said", () => {
    const queue = createSpeechQueue();
    queue.say("max", "Morning.", 0);
    queue.say("gus", "Black coffee.", 0);
    queue.say("dev", "Oat milk, please.", 0);
    expect(texts(queue.shown(0))).toEqual(["Morning."]);
    expect(texts(queue.shown(500))).toEqual(["Morning."]);
    expect(texts(queue.shown(800))).toEqual(["Morning.", "Black coffee."]);
    expect(texts(queue.shown(1600))).toEqual(["Morning.", "Black coffee.", "Oat milk, please."]);
  });

  it("holds a speaker's next line until the last one is read", () => {
    const queue = createSpeechQueue();
    queue.say("max", "First.", 0);
    queue.shown(0);
    queue.say("max", "Second.", 100);
    queue.say("gus", "After.", 100);
    // The first line stays its whole reading time; the second waits and holds the rest behind it, in order.
    expect(texts(queue.shown(3400))).toEqual(["First."]);
    const [first, second] = queue.shown(3500);
    expect(first).toMatchObject({ text: "First.", leaving: true });
    expect(second).toMatchObject({ text: "Second.", leaving: false });
    expect(texts(queue.shown(3500 + FADE_MS))).toEqual(["Second."]);
    expect(texts(queue.shown(4300))).toEqual(["Second.", "After."]);
  });

  it("cuts a speaker's line short behind a backlog so the queue catches up", () => {
    const queue = createSpeechQueue();
    queue.say("max", "First.", 0);
    queue.shown(0);
    for (const line of ["Two.", "Three.", "Four.", "Five.", "Six."]) queue.say("max", line, 100);
    expect(texts(queue.shown(2399))).toEqual(["First."]);
    const [first, second] = queue.shown(2400);
    expect(first).toMatchObject({ text: "First.", leaving: true });
    expect(second).toMatchObject({ text: "Two.", leaving: false });
  });

  it("fades a line once read and then drops it", () => {
    const queue = createSpeechQueue();
    queue.say("max", "Hi.", 0);
    expect(queue.shown(0)[0]?.leaving).toBe(false);
    expect(queue.shown(3500)[0]?.leaving).toBe(true);
    expect(queue.shown(3500 + FADE_MS)).toEqual([]);
    expect(queue.busy()).toBe(false);
  });

  it("shows replayed lines at once, drops stale ones and clears on demand", () => {
    const queue = createSpeechQueue();
    queue.say("max", "Now.", 0, true);
    queue.say("gus", "Now too.", 0, true);
    expect(texts(queue.shown(0))).toEqual(["Now.", "Now too."]);
    queue.clear();
    expect(queue.busy()).toBe(false);
    queue.say("dev", "Too late.", 0);
    queue.say("dev", "   ", 0);
    expect(queue.shown(30000)).toEqual([]);
  });

  it("shows a bubble only for a speaker near enough to read, with some give so it does not flicker", () => {
    // Far out, a speaker drawn a few pixels tall gets no bubble at all: talk lives only in the chat.
    expect(nearEnough(4, false)).toBe(false);
    expect(nearEnough(11, false)).toBe(false);
    expect(nearEnough(12, false)).toBe(true);
    expect(nearEnough(40, false)).toBe(true);
    // A bubble already up stays a little longer as the camera pulls away, then goes.
    expect(nearEnough(10, true)).toBe(true);
    expect(nearEnough(8, true)).toBe(false);
  });
});

describe("where talk shows", () => {
  it("hides the bubbles only when talk shows in the chat alone", () => {
    expect(bubblesShown()).toBe(true);
    showTalk("chat");
    expect(bubblesShown()).toBe(false);
    showTalk("nonsense");
    expect(bubblesShown()).toBe(false);
    showTalk("both");
    expect(bubblesShown()).toBe(true);
    showTalk("chat");
    showTalk("bubbles");
    expect(bubblesShown()).toBe(true);
  });
});
