import { expect, it } from "vitest";
import { buildBehaviorTrace } from "@noopolis/model";
import { replyAccess } from "./reply-access.ts";

const line = (tick: number, id: string, prompt: string, answer: string, early = false) => {
  const heard = { tick: tick + 4, kind: "heard", line: id, band: "clear", agent: "b", as: "Anna" };
  const wake = { tick: tick + 4, kind: "wake", agent: "b", text: "Anna said: “" + prompt + "”", heardLines: [id] };
  const speak = { tick: tick + (early ? 1 : 4), agent: "b", kind: "say", line: id + "-reply", to: "a", text: answer };
  return [
    { tick, agent: "a", kind: "say", line: id, text: prompt, estimatedSpeechSec: 4 },
    { tick, kind: "listening", agent: "b", line: id },
    ...(early ? [speak, heard, wake] : [heard, wake, speak]),
  ];
};
const read = (events: Record<string, unknown>[]) => replyAccess(buildBehaviorTrace({
  simSecondsPerTick: 1, durationSec: 60, worldEvents: events.map(e => ({ ...e, place: "home", room: "kitchen" })),
}));

it("requires a verified prompt for both alternatives even if both questions were clear eventually", () => {
  const second = line(41, "2", "Milk or sugar?", "Sugar.");
  const fail = read([...line(1, "1", "Tea or coffee?", "Coffee.", true), ...second]);
  expect(fail.audible).toBe(2);
  expect(fail.sample).toEqual({ eligible: 1, pairs: [] });
  const ok = read([...line(1, "1", "Tea or coffee?", "Coffee."), ...second]);
  expect(ok.sample.pairs).toHaveLength(1);
  const mismatch = line(1, "1", "Tea or coffee?", "Coffee.").map(e => e.kind === "wake" ? { ...e, text: "Where is it?" } : e);
  expect(read([...mismatch, ...second]).sample).toEqual({ eligible: 1, pairs: [] });
});

it("does not give judges the content of a line only shown after the alternative was spoken", () => {
  const old = { tick: 0, kind: "say", agent: "c", line: "old", text: "No tea." };
  const heard = { tick: 0, kind: "heard", agent: "b", line: "old", as: "Cam", band: "clear" };
  const wake = { tick: 10, kind: "wake", agent: "b", heardLines: ["old"], text: "Cam said: “No tea.”" };
  const version = (early: boolean) => {
    const events = [...line(1, "1", "Tea or coffee?", "Coffee."), wake, ...line(41, "2", "Milk or sugar?", "Sugar.")];
    const result = read([old, heard, ...events]);
    const source = result.lines[0], reply = result.lines[early ? 2 : 4];
    if (!source || !reply) throw Error("Missing line");
    return result.known(source, reply);
  };
  expect(version(true)).toBe(false);
  expect(version(false)).toBe(true);
});
