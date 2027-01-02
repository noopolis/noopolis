import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import { textClips, textVotes } from "./text-review.ts";

const answer = { tick: 0, kind: "phone", agent: "vic", to: "bo", text: "No spare boxes.", messageId: "xy" };
const seen = { tick: 1, kind: "phone-presented", agent: "bo", from: "vic", text: answer.text, messageId: "xy", via: "read" };
const said = { tick: 305, kind: "say", agent: "bo", text: "Asking about spare boxes." };
const prompt = { tick: 315, kind: "wake", agent: "bo", text: "PRIVATE" };
const sample = (...worldEvents: Record<string, unknown>[]) => {
  const trace = buildBehaviorTrace({ worldEvents: worldEvents.flatMap(e => e.kind !== "phone-presented" ? [e] : [
    { ...e, sender: "Vic" }, { tick: e.tick, kind: "verb", agent: e.agent, verb: "read", params: { from: "phone" }, ok: true,
      result: "To your phone, on Moltnet:\n- Vic: “" + String(e.text) + "”", readStatus: "content" },
  ]), simSecondsPerTick: 1, durationSec: 600 });
  return textClips(trace, auditBehavior(trace), "internal", () => 0);
};

it("includes later verified texts up to the next decision and hides the order, prompt and source", () => {
  const later = { ...answer, tick: 300, text: "Found two.", messageId: "yz" };
  const read = { ...seen, tick: 303, text: later.text, messageId: "yz" };
  const { matched, other } = sample(answer, seen, later, read, said, { ...said, text: "Sunny today." }, prompt);
  expect(matched).toHaveLength(1);
  expect(matched[0]?.event).toMatchObject({ source: "internal", later: 1, wordsInPrompt: false });
  expect(matched[0]?.text).toContain(later.text);
  expect(other.map(r => r.text).join(" ")).toContain("Sunny today.");
  for (const clip of [...matched, ...other]) expect(clip.text).not.toMatch(/PRIVATE|internal|detected|wordsInPrompt/);
  expect(sample(answer, seen, said, prompt, { ...later, tick: 316 }, { ...read, tick: 317 }).matched[0]?.text)
    .not.toContain(later.text);
});

it("excludes unsighted, unverified, wrong-reader and right-censored pairs", () => {
  for (const rows of [[answer, said, prompt], [answer, seen, said], [answer, { ...seen, text: "No." }, said, prompt],
    [answer, seen, { ...said, agent: "pat" }, prompt]]) expect(sample(...rows)).toEqual({ matched: [], other: [] });
});

it("scores ascending IDs independently of file order and refuses missing votes or keys", () => {
  const key = [0, 1, 0, 2].map((later, i) => ({ id: i + 1, detected: i < 3, later }));
  expect(textVotes(key, "H M B B", "hmhb").groups).toMatchObject({
    latest: { helpful: [1], mixed: [3] }, older: { misleading: [2] }, other: { background: [4] },
  });
  expect(() => textVotes(key, "H", "MHBM")).toThrow();
  expect(() => textVotes(key, "MHBU", "MHBM")).toThrow();
  expect(() => textVotes(key.slice(1), "HHH", "MBH")).toThrow();
});
