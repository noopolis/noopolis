import { describe, expect, it } from "vitest";
import { faceNow, mouthOpen, moodFace, speechAt } from "./live-face.ts";

it("eases into a held gesture and settles the mouth between lines", () => {
  const line = { agent: "mara", text: "¿Tomamos un café en el balcón?", since: 500, until: 4100 };
  const frames = Array.from({ length: 300 }, (_, i) => speechAt(line, i * 1000 / 60));
  let hold = 0, longest = 0;
  for (const [i, pose] of frames.entries()) {
    if (i <= 30 || i >= 246) expect(Math.abs(pose.jaw) + pose.attention + pose.gesture + Math.abs(pose.nod)).toBe(0);
    hold = pose.gesture > .99 ? hold + 1 : 0;
    longest = Math.max(hold, longest);
    if (i) expect(Math.abs(pose.gesture - frames[i - 1]!.gesture)).toBeLessThan(.065);
  }
  expect(longest).toBeGreaterThan(20);
});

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
