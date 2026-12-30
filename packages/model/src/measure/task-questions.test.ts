import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const draw = { kind: "used", tick: 0, agent: "b", place: "flat", action: "draw", thing: "pencils", taskId: "d", durationSec: 90 };
const end = { ...draw, tick: 90, kind: "task_end", status: "completed" };
const eat = { ...draw, tick: 90, durationSec: 600, action: "eat", thing: "table", taskId: "e" };
const prompt = { kind: "wake", agent: "a", tick: 360, text: "Visible work", visibleTasks: ["e"] };
const ask = { kind: "say", tick: 360, agent: "a", to: "b", text: "What are you drawing?" };
const build = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 420, worldEvents });
const links = (...xs: Record<string, unknown>[]) => auditBehavior(build(...xs)).review.taskQuestions;

it("keeps a just-finished task separate from another task in the actual observer prompt", () => {
  const rows = [draw, end, eat, prompt, ask];
  expect(links(...rows)).toMatchObject([{ activity: "draw", status: "completed", sinceEndSec: 270, current: [{ label: "eat table", shown: true }] }]);
  expect(observerTimeline(build(...rows)).pairs.some(p => p.label.includes("270s") && p.label.includes("eat table"))).toBe(true);
  expect(links(draw, { ...end, status: "interrupted" }, eat, { ...prompt, tick: 359 }, ask))
    .toMatchObject([{ status: "interrupted", current: [{ shown: null }] }]);
  expect(links(draw, end, eat, { ...prompt, visibleTasks: [] }, ask)).toMatchObject([{ current: [{ shown: false }] }]);
});

it("respects the addressee, order within a second, restarts and an unobserved history", () => {
  const q = { ...ask, tick: 90 };
  expect(links(draw, q, end, q, { ...draw, tick: 90, taskId: "more" }, q)).toMatchObject([
    { status: "active" }, { status: "completed", sinceEndSec: 0 }, { status: "active", sinceEndSec: null }]);
  expect(links(draw, { ...ask, to: "c" }, { ...ask, to: "" })).toMatchObject([{ status: "unknown", sinceEndSec: null }]);
  expect(links(end, ask)).toMatchObject([{ status: "unknown" }]);
  for (const text of ["Are you cooking later?", "Are you coming?", "Are you eating when I get home?", "What were you drawing?", "You are reading."])
    expect(links(draw, { ...ask, text })).toHaveLength(0);
});
