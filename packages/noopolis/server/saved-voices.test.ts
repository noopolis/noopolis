import { expect, test } from "vitest";
import { voicesIn } from "./saved-voices.ts";

test("voice sheets are read as one sheet, a list or a saved file, and one person never has two", () => {
  const alma = { form: "voice-1", person: "alma", subjects: [], moves: {} };
  expect(voicesIn(JSON.stringify(alma))).toEqual([alma]);
  expect(voicesIn(JSON.stringify([alma]))).toEqual([alma]);
  expect(voicesIn(JSON.stringify({ form: "voice-1", voices: [alma] }))).toEqual([alma]);
  expect(() => voicesIn(JSON.stringify([alma, alma]))).toThrow("two sheets of one person");
  expect(() => voicesIn(JSON.stringify(["alma"]))).toThrow("voices.json holds a list");
});
