import { describe, expect, it } from "vitest";
import { faceNow, mouthOpen, moodFace } from "./live-face.ts";

describe("faceNow", () => {
  it("shows the mood while quiet", () => {
    expect(moodFace("happy")).toBe("smiling");
    expect(moodFace("doubtful")).toBe("worried");
    expect(moodFace(undefined)).toBe("neutral");
    expect(faceNow("mara", "sad", false, 1234)).toBe("worried");
  });

  it("opens and closes the mouth while a line is up, and never while quiet", () => {
    const frames = Array.from({ length: 120 }, (_, i) => faceNow("mara", "love", true, i * 1000 / 30));
    const open = frames.filter((face) => face === "talking").length;
    expect(open).toBeGreaterThan(30);
    expect(open).toBeLessThan(90);
    expect(frames.filter((face) => face !== "talking").every((face) => face === "smiling")).toBe(true);
    expect(Array.from({ length: 60 }, (_, i) => faceNow("mara", undefined, false, i * 50)).every((face) => face === "neutral")).toBe(true);
  });

  it("gives each speaker their own rhythm", () => {
    const beats = (id: string): string => Array.from({ length: 40 }, (_, i) => mouthOpen(id, i * 40) ? "o" : "-").join("");
    expect(beats("mara")).not.toBe(beats("julian"));
  });
});
