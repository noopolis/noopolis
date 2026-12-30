import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const text = "Thanks, Alex. How's it going, Zoe?";
const line = { tick: 1, kind: "say", agent: "pat", to: "alex", line: "L", text, place: "flat" };
const notice = { tick: 3, kind: "heard", as: "Pat", line: "L", agent: "zoe", band: "clear", called: false };
const shown = { tick: 201, kind: "wake", agent: "zoe", heardLines: ["L"], text: "PRIVATE. Pat said: “" + text + "”" };
const make = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: 300 });
const screen = (...events: Record<string, unknown>[]) => auditBehavior(make(...events)).review.namedListeners;

it("traces both addressees without assuming the named person was prompted", () => {
  const target = { ...notice, agent: "alex", called: true };
  const sample = [line, notice, target, shown];
  expect(screen(...sample)).toMatchObject({ clear: 2, rows: [
    { role: "additional", called: false, listener: "zoe", afterSec: 200 }, { role: "primary", called: true, afterSec: null }] });
  const pairs = observerTimeline(make(...sample)).pairs;
  expect(pairs.some(p => p.label.includes("named zoe") && p.label.includes("200s"))).toBe(true);
  expect(JSON.stringify(pairs)).not.toContain("PRIVATE");
  expect(screen(line, notice, { ...shown, text: "" }).rows[0]?.shownAt).toBeNull();
  expect(screen({ ...line, to: "" }, notice).rows[0]?.role).toBe("undirected");
});

it("excludes third-person mentions, ambiguous names and partial or missing speech", () => {
  expect(screen({ ...line, text: "How is Zoe? Tell Zoe, please." }, notice).rows).toEqual([]);
  expect(screen(line, { ...notice, band: "partial", text: "Thanks ..." }).rows).toEqual([]);
  const prior = { ...line, agent: "x1", line: "X", tick: 0, text: "Hi." };
  const heard = { ...notice, agent: "pat", line: "X", tick: 0, as: "Zoë Walk" };
  expect(screen(prior, heard, line, notice).rows).toEqual([]);
  expect(screen(prior, heard, line, { ...notice, agent: "x1" }).rows).toMatchObject([{ listener: "x1" }]);
});
