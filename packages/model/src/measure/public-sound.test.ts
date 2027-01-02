import { expect, it } from "vitest";
import { APPLAUSE_CUE, auditBehavior, buildBehaviorTrace, renderScreenplay } from "./index.ts";

const at = (tick: number, kind: string, extra: Record<string, unknown>) =>
  ({ tick, kind, place: "flat", agent: "p", room: "living room", ...extra });
const key = "0/neighborhood";
const heard = [
  at(5, "street-sound", { phase: "started", eventKey: key, agent: "" }),
  at(6, "street-sound", { phase: "within-range", eventKey: key }),
];
const prompt = at(9, "wake", { heardApplause: key, text: APPLAUSE_CUE });
const words = at(10, "say", { text: "I'll clap too!", line: "line-1" });
const work = { action: "applaud", prop: "window", taskId: "task-1", durationSec: 60 };
const act = at(15, "home-action", work), done = at(75, "task_end", { ...work, status: "completed" });
const stop = at(95, "street-sound", { phase: "ended", eventKey: key, agent: "" });
const examine = (...events: Record<string, unknown>[]) => auditBehavior(buildBehaviorTrace({
  worldEvents: [at(0, "arrive", {}), ...events], simSecondsPerTick: 1, durationSec: 120,
})).review.publicSound;

it("separates street sound, a matching prompt, an announcement, and actual activity", () => {
  expect(examine(words)).toMatchObject({ events: [], mentions: [{ agent: "p" }], actions: [] });
  expect(examine(...heard, prompt, words, stop).events[0]?.notices).toMatchObject([{ promptedAfterSec: 3, action: null }]);
  const result = examine(...heard, prompt, words, act, done, stop);
  expect(result.actions).toMatchObject([{ agent: "p", status: "completed", depictedSec: 0 }]);
  expect(result.events[0]).toMatchObject({ observedSec: 90, ended: true, notices: [{ afterPrompt: true, action: "00:00:15" }] });
  expect(examine(...heard, { ...act, tick: 8 }, prompt, { ...done, tick: 68 }).events[0]?.notices[0]?.afterPrompt).toBe(false);
});

it("does not count quoted, mismatched or expired clapping as a live cue", () => {
  for (const other of [{ ...prompt, heardApplause: "" }, { ...prompt, text: "Quiet." }, { ...prompt, heardApplause: "1/neighborhood" }]) {
    expect(examine(...heard, other, act, done, stop).events[0]?.notices[0]?.prompt).toBeNull();
  }
  expect(examine(...heard, stop, { ...prompt, tick: 99 }).events[0]?.notices[0]?.prompt).toBeNull();
  expect(examine(...heard, prompt).events[0]).toMatchObject({ ended: false });
});

it("shows the public sound without implying anyone noticed or joined it", () => {
  const trace = buildBehaviorTrace({ worldEvents: [at(0, "arrive", {}), ...heard, prompt, stop], simSecondsPerTick: 1, durationSec: 120 });
  const text = renderScreenplay(trace, { observableOnly: true });
  expect(text).toContain("00:00:05 [street] *clapping starts*");
  expect(text).toContain("00:01:35 [street] *clapping ends*");
  expect(text).not.toContain(APPLAUSE_CUE);
  expect(text).not.toMatch(/neighborhood|within-range|joins in/);
  expect(renderScreenplay(trace, { observableOnly: true, places: ["flat"] })).not.toContain("clapping");
});
