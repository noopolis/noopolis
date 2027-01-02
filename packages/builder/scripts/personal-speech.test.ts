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
test("openers create a cue and replies never restart the exchange", () => {
  const cases: Speech[] = [{ act: "greet", topic: "hello", listener: "a" }, { act: "part", topic: "leaving", listener: "a" },
    { act: "ask", topic: "stock", fact: "milk", listener: "a" }, { act: "ask", topic: "food", listener: "a" },
    { act: "ask", topic: "wellbeing", listener: "a" }];
  cases.push({ act: "ask", topic: "request", fact: "scissors", listener: "a" });
  for (const s of cases) for (const line of wordings(s)) expect(topicOf(line), line).toBe(s.topic);
  for (const topic of ["hello","time","food","payment","work","thanks","request","wellbeing","leaving","stock"] as const)
    for (const line of wordings({ act: "answer", listener: "a", topic })) expect(topicOf(line), line).toBeUndefined();
  expect(topicOf("On the other hand, no.")).toBeUndefined();
  expect(topicOf("Give me a second.")).toBeUndefined();
  expect(topicOf("Mate, where are my keys?")).toBe("work");
});
test("the number of an offered object agrees with the wording", () => {
  for (const fact of ["scissors", "colored pencils"]) {
    for (const line of wordings({ act: "offer", topic: "request", listener: "peer", fact })) {
      expect(line).toContain(fact);
      expect(line).not.toMatch(/here's| is /i);
    }
  }
});
