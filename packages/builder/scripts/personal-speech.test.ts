import { expect, test } from "vitest";
import { express, topicOf, wordings } from "./personal-speech.ts";
import type { Speech } from "./personal-choice.ts";
const request: Speech = { act: "answer", listener: "a", topic: "time", fact: "12:30" };
const signal = new AbortController().signal;
test("rejects invented names, times, happenings and promises before speaking", async () => {
  for (const reply of ["At 1.", "12:30 with Sam", "The shipment arrived.", "I'll go shopping.", "At 12:30. See you there."]) {
    const result = await express(request, 23, async () => reply, signal);
    expect(result).toMatchObject({ route: "fallback", attempts: 2 });
    expect(wordings(request)).toContain(result.line);
  }
});
test("retry can recover once, and no known time gives no time", async () => {
  let n = 0;
  expect(await express(request, 9, async () => ++n === 1 ? "At 4." : "At 12:30.", signal))
    .toEqual({ route: "words", attempts: 2, line: "At 12:30." });
  expect((await express({ act: "answer", topic: "time", listener: "a" }, 1, undefined, signal)).line).not.toMatch(/\d/);
  expect(topicOf("Can you pass me the book?")).toBe("request");
});
